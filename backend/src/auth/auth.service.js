import {
  Injectable,
  Inject,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import {studentEmailAllowed} from './student-release-policy.mjs';

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(8).max(1024),
  displayName: z.string().trim().min(1).max(200),
});

const loginSchema = registerSchema.pick({
  email: true,
  password: true,
});

const ACCESS_TTL = 900;
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

const userRelations = {
  profile: true,
  roles: {
    where: { revokedAt: null },
    include: { role: true },
  },
};

@Injectable()
export class AuthService {
  constructor(prisma, jwtService) {
    this.prisma = prisma;
    this.jwtService = jwtService;
  }

  async onModuleInit() {
    this.secret = process.env.JWT_ACCESS_SECRET;

    if (!this.secret || !/^[a-f0-9]{64}$/i.test(this.secret)) {
      throw new Error('JWT_ACCESS_SECRET is missing or invalid');
    }

    this.dummyPasswordHash = await argon2.hash(
      randomBytes(32),
      { type: argon2.argon2id }
    );
  }

  hashToken(token) {
    return createHash('sha256')
      .update(token)
      .digest('hex');
  }

  safeUser(user) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.profile.displayName,
      roles: user.roles.map((item) => item.role.name),
    };
  }

  isActiveUser(user) {
    return Boolean(
      user &&
      user.status === 'active' &&
      user.emailVerifiedAt &&
      user.profile &&
      user.roles.length
    );
  }

  invalidSession() {
    return new UnauthorizedException({
      code: 'INVALID_SESSION',
      message: 'Invalid or expired session',
    });
  }

  // REGISTER

  async register(body) {
    const validation = registerSchema.safeParse(body);

    if (!validation.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid registration data',
      });
    }

    const { email, password, displayName } = validation.data;
    if(process.env.NODE_ENV==='production'&&!studentEmailAllowed(email))throw this.invalidSession();

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          profile: {
            create: { displayName },
          },
          roles: {
            create: {
              role: {
                connect: { name: 'student' },
              },
            },
          },
        },
        include: userRelations,
      });

      return this.safeUser(user);

    } catch (error) {
      if (error.code === 'P2002') {
        throw new ConflictException({
          code: 'ACCOUNT_CONFLICT',
          message: 'Account already exists',
        });
      }

      throw error;
    }
  }

  // VALIDATE LOGIN

  async validateCredentials(body, db = this.prisma) {
    const validation = loginSchema.safeParse(body);

    if (!validation.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid login data',
      });
    }

    const { email, password } = validation.data;

    const user = await db.user.findUnique({
      where: { email },
      include: userRelations,
    });

    const validPassword = await argon2.verify(
      user?.passwordHash ?? this.dummyPasswordHash,
      password
    );

    if (
      !user ||
      !validPassword ||
      user.status !== 'active' ||
      (process.env.NODE_ENV==='production'&&!studentEmailAllowed(user.email)) ||
      !user.profile ||
      !user.roles.length
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email first',
      });
    }

    return this.safeUser(user);
  }

  // CREATE ACCESS TOKEN

  async createAccessToken(userId, familyId) {
    return this.jwtService.signAsync(
      {
        sub: userId,
        sid: familyId,
      },
      {
        secret: this.secret,
        algorithm: 'HS256',
        expiresIn: ACCESS_TTL,
        issuer: 'iqraverse',
        audience: 'iqraverse-api',
      }
    );
  }

  // LOGIN AND CREATE SESSION

  // Production callers must use a reviewed transport policy and pass its result.
  // Legacy local callers remain unchanged and get unbound sessions.
  assertTransport(kind) {
    if (kind !== null && !['web', 'native'].includes(kind)) throw this.invalidSession();
    if (process.env.NODE_ENV === 'production' && kind === null) throw this.invalidSession();
  }

  async login(body, transport = null) {
    this.assertTransport(transport);
    const parsed=loginSchema.safeParse(body);
    if(!parsed.success)throw new BadRequestException({code:'VALIDATION_ERROR',message:'Invalid login data'});
    const passwordInput=parsed.data;
    // Keep credential verification and family issuance under the same owner lock as reset.
    return this.prisma.$transaction(async tx=>{
    const candidate=await tx.user.findUnique({where:{email:passwordInput.email},select:{id:true}});
    if(candidate)await tx.$queryRaw`SELECT id FROM users WHERE id=${candidate.id}::uuid FOR UPDATE`;
    const user = await this.validateCredentials(passwordInput,tx);
    if (process.env.NODE_ENV === 'production' && (!['web','native'].includes(transport) || user.roles.length !== 1 || user.roles[0] !== 'student')) throw this.invalidSession();

    const refreshToken = randomBytes(32).toString('hex');

    const expiresAt = new Date(
      Date.now() + SESSION_TTL
    );

    const family =
      await tx.authSessionFamily.create({
        data: {
          userId: user.id,
          transport,
          expiresAt,
          sessions: {
            create: {
              tokenHash: this.hashToken(refreshToken),
              expiresAt,
            },
          },
        },
      });

    return {
      accessToken: await this.createAccessToken(
        user.id,
        family.id
      ),
      refreshToken,
      transport: family.transport,
      familyExpiresAt: family.expiresAt,
      expiresIn: ACCESS_TTL,
      user,
    };
    },{timeout:15000});
  }

  // ROTATE REFRESH TOKEN

  async refresh(refreshToken, transport = null) {
    this.assertTransport(transport);
    if (
      typeof refreshToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(refreshToken)
    ) {
      throw this.invalidSession();
    }

    const tokenHash = this.hashToken(refreshToken);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.refreshSession.findUnique({
          where: { tokenHash }, include:{family:{select:{userId:true}}},
        });

        if (!existing) return null;
        await tx.$queryRaw`SELECT id FROM users WHERE id=${existing.family.userId}::uuid FOR UPDATE`;

        await tx.$queryRaw`
          SELECT id
          FROM auth_session_families
          WHERE id = ${existing.familyId}::uuid
          FOR UPDATE
        `;

        const record = await tx.refreshSession.findUnique({
          where: { tokenHash },
          include: {
            family: {
              include: {
                user: {
                  include: userRelations,
                },
              },
            },
          },
        });

        if (!record) return null;

        const now = new Date();
        const family = record.family;

        // Check the stored binding under the same family lock as rotation.
        // A mismatch must not rotate the token or disclose which transport owns it.
        if (family.transport !== transport) return null;
        if (family.revokedAt || family.expiresAt <= now) {
          return null;
        }

        // Reused token: revoke the session family.

        if (record.rotatedAt) {
          await tx.authSessionFamily.update({
            where: { id: family.id },
            data: { revokedAt: now },
          });

          return null;
        }

        if (
          record.revokedAt ||
          record.expiresAt <= now ||
          !this.isActiveUser(family.user) ||
          (process.env.NODE_ENV==='production'&&!studentEmailAllowed(family.user.email)) ||
          (process.env.NODE_ENV === 'production' && (!['web','native'].includes(family.transport) || family.user.roles.length !== 1 || family.user.roles[0].role.name !== 'student'))
        ) {
          return null;
        }

        const newToken = randomBytes(32).toString('hex');

        await tx.refreshSession.update({
          where: { id: record.id },
          data: { rotatedAt: now },
        });

        await tx.refreshSession.create({
          data: {
            familyId: family.id,
            parentId: record.id,
            tokenHash: this.hashToken(newToken),
            expiresAt: family.expiresAt,
          },
        });

        return {
          user: this.safeUser(family.user),
          familyId: family.id,
          refreshToken: newToken,
          transport: family.transport,
          familyExpiresAt: family.expiresAt,
        };
      }
    );

    if (!result) {
      throw this.invalidSession();
    }

    return {
      accessToken: await this.createAccessToken(
        result.user.id,
        result.familyId
      ),
      refreshToken: result.refreshToken,
      transport: result.transport,
      familyExpiresAt: result.familyExpiresAt,
      expiresIn: ACCESS_TTL,
      user: result.user,
    };
  }

  // VALIDATE ACCESS TOKEN AND SESSION

  async validateAccessToken(accessToken) {
    let payload;

    try {
      payload = await this.jwtService.verifyAsync(
        accessToken,
        {
          secret: this.secret,
          algorithms: ['HS256'],
          issuer: 'iqraverse',
          audience: 'iqraverse-api',
        }
      );
    } catch {
      throw this.invalidSession();
    }

    if (
      !z.uuid().safeParse(payload.sub).success ||
      !z.uuid().safeParse(payload.sid).success
    ) {
      throw this.invalidSession();
    }

    const family =
      await this.prisma.authSessionFamily.findFirst({
        where: {
          id: payload.sid,
          userId: payload.sub,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        include: {
          user: {
            include: userRelations,
          },
        },
      });

    if (!family || !this.isActiveUser(family.user) || (process.env.NODE_ENV==='production'&&!studentEmailAllowed(family.user.email)) ||
      (process.env.NODE_ENV === 'production' && (!['web','native'].includes(family.transport) || family.user.roles.length !== 1 || family.user.roles[0].role.name !== 'student'))) {
      throw this.invalidSession();
    }

    return {
      user: this.safeUser(family.user),
      familyId: family.id,
      transport: family.transport,
    };
  }

  // REVOKE SESSION

  async revokeSession(userId, familyId) {
    await this.prisma.authSessionFamily.updateMany({
      where: {
        id: familyId,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      message: 'Logged out successfully',
    };
  }
}

Inject(PrismaService)(AuthService, undefined, 0);
Inject(JwtService)(AuthService, undefined, 1);