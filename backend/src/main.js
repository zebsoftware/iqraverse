import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { StudentReviewAppModule } from './student-review-app.module.js';
import { studentConfig, studentRoute, requestTransport } from './auth/student-release-policy.mjs';
import { PrismaService } from './prisma/prisma.service.js';
import { randomUUID } from 'node:crypto';
import { ingressHealthProof } from './security/ingress-health-proof.mjs';
import { expireDueMocks } from './attempts/mock-persistence.mjs';
import { localPort, errorBody } from './security/security-core.mjs';
import { ApiErrorFilter, installLocalSecurity, installJsonParser } from './security/local-security.js';

// Explicit opt-in for infrastructure checks only. Never expose local auth/admin
// or student endpoints until the production transport and release gates pass.
function railwayPort(env) {
  if (!['0','1'].includes(env.RAILWAY_HEALTH_ONLY) || env.NODE_ENV !== 'production' ||
      env.AUTH_LOCAL_HTTP === '1' || env.AUTH_LOCAL_NATIVE === '1') {
    throw new Error('Production deployment is restricted to health-only mode');
  }
  if (!/^[0-9]+$/.test(env.PORT || '')) throw new Error('Invalid PORT');
  const port = Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const url = new URL(env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Invalid DATABASE_URL');
  if (!/^[a-f0-9]{64}$/i.test(env.JWT_ACCESS_SECRET || '')) throw new Error('Invalid JWT_ACCESS_SECRET');
  return port;
}

async function bootstrap() {
  const production = process.env.NODE_ENV === 'production';
  const port = production ? railwayPort(process.env) : localPort();
  // A separate, explicit review-only deployment mode; health-only remains default operational choice.
  const config = production && process.env.RAILWAY_HEALTH_ONLY==='0' ? studentConfig() : null;
  const app = await NestFactory.create(config ? StudentReviewAppModule : AppModule, { bodyParser: false, abortOnError: false,
    ...(production ? { logger: false } : {}) });
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  if (production) {
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.disable('x-powered-by');
    // Railway terminates public TLS. Do not trust client-supplied forwarding
    // headers or use them for authentication, IP limits or authorization.
    expressApp.set('trust proxy', false);
    const prisma = app.get(PrismaService);
    app.use(async (req, res, next) => {
      res.setHeader('X-Request-Id', randomUUID());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Cache-Control', 'no-store');
      // The only unauthenticated non-TLS exception is the health probe. The review
      // boundary assumes the public edge has been verified and private access isolated.
      if (req.method !== 'GET' || req.path !== '/api/v1/health') {
        const route=config&&studentRoute(req.method,req.path,req.headers,config);
        if(!route)return res.status(403).json(errorBody(403));
        if(route==='unavailable')return res.status(503).json({code:'SERVICE_UNAVAILABLE',message:'This service is not released'});
        if (['POST','PUT','PATCH'].includes(req.method) && req.path!=='/api/v1/health' && (Number(req.headers['content-length']||0)>0||req.headers['transfer-encoding']!==undefined) && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) return res.status(415).json(errorBody(415));
        req.studentTransport = requestTransport(req.method,req.headers,config);
        res.setHeader('Strict-Transport-Security','max-age=31536000');
        return next();
      }
      try {
        await prisma.$queryRaw`SELECT 1`;
        const proof=ingressHealthProof(process.env,req.headers);
        return res.status(200).json(proof?{status:'ok',ingress:proof}:{status:'ok'});
      } catch {
        return res.status(503).json({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
      }
    });
    if (config) {
      installJsonParser(app);
      app.useGlobalFilters(new ApiErrorFilter());
      // Fail before listening if required schema or seeded role is absent.
      await prisma.$queryRaw`SELECT transport FROM auth_session_families LIMIT 0`;
      await prisma.$queryRaw`SELECT attempts FROM auth_rate_windows LIMIT 0`;
      await prisma.$queryRaw`SELECT otp_version,failed_attempts FROM verification_tokens LIMIT 0`;
      if(config.googleEnabled){await prisma.$queryRaw`SELECT google_subject,password_enabled FROM users LIMIT 0`;await prisma.$queryRaw`SELECT token_hash FROM google_token_uses LIMIT 0`;}
      if (!(await prisma.role.findUnique({where:{name:'student'}}))) throw Error('Student role missing');
      if(config.catalog&&!await prisma.syllabusVersion.findFirst({where:{status:'published',variant:{isActive:true,exam:{isActive:true,code:'NSCT'}}},select:{id:true}}))throw Error('Published syllabus required');
      if(config.learning)await prisma.$queryRaw`SELECT id FROM curriculum_lessons LIMIT 0`;
      if(config.assessments){
        await prisma.$queryRaw`SELECT id FROM blueprints LIMIT 0`;
        await prisma.$queryRaw`SELECT blueprint_id FROM blueprint_sections LIMIT 0`;
        await prisma.$queryRaw`SELECT event_id FROM attempt_integrity_events LIMIT 0`;
        await prisma.$queryRaw`SELECT id FROM curriculum_lessons LIMIT 0`;
        if(!await prisma.blueprint.findFirst({where:{status:'published',variant:{isActive:true,exam:{isActive:true,code:'NSCT'}},syllabus:{status:'published'}},select:{id:true}}))throw Error('Approved published blueprint required');
      }
    }
  } else {
    installLocalSecurity(app);
    installJsonParser(app);
    app.useGlobalFilters(new ApiErrorFilter());
    const config = new DocumentBuilder()
      .setTitle('IqraVerse API')
      .setDescription('IqraVerse Backend API Documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  }

  await app.listen(port, production ? '0.0.0.0' : '127.0.0.1');
  if(config){
    const db=app.get(PrismaService);let running=false;
    const tick=async()=>{if(running)return;running=true;try{const r=await expireDueMocks(db);if(r.failed)console.warn(JSON.stringify({event:'mock_expiry_failure',count:r.failed}));}catch{console.warn(JSON.stringify({event:'mock_expiry_worker_unavailable'}));}finally{running=false;}};
    const timer=setInterval(tick,15000);timer.unref();
    app.getHttpServer().once('close',()=>clearInterval(timer));
    void tick();
  }
  console.log(production ? (config?'Student review server started':'Railway health-only server started') : `Backend: http://localhost:${port}/api/v1`);
  if (!production) console.log(`Swagger: http://localhost:${port}/docs`);
}

bootstrap().catch(() => {
  console.error('Backend startup failed. Check configuration, database and port.');
  process.exit(1);
});
