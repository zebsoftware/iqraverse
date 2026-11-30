import {Module} from '@nestjs/common';
import {JwtModule} from '@nestjs/jwt';
import {PrismaModule} from '../prisma/prisma.module.js';
import {AuthService} from './auth.service.js';
import {VerificationService} from './verification.service.js';
@Module({imports:[PrismaModule,JwtModule.register({})],providers:[AuthService,VerificationService],exports:[AuthService,VerificationService]})
export class AuthCoreModule {}
