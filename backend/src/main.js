import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { randomUUID } from 'node:crypto';
import { assertDemo } from './security/demo-mode.mjs';
import { localPort, errorBody } from './security/security-core.mjs';
import { ApiErrorFilter, installLocalSecurity, installJsonParser } from './security/local-security.js';

// Explicit opt-in for infrastructure checks only. Never expose local auth/admin
// or student endpoints until the production transport and release gates pass.
function railwayPort(env) {
  if (env.RAILWAY_HEALTH_ONLY !== '1' || env.NODE_ENV !== 'production' ||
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
  // This temporary branch must not run in production or against another database.
  assertDemo();
  const production = false;
  const port = production ? railwayPort(process.env) : localPort();
  const app = await NestFactory.create(AppModule, { bodyParser: false, abortOnError: false,
    ...(production ? { logger: false } : {}) });
  const demoDb = await app.get(PrismaService).$queryRaw`SELECT current_database() AS name`;
  if(demoDb[0]?.name!=='iqraverse_demo')throw Error('Wrong database');
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  if (production) {
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.disable('x-powered-by');
    // Railway terminates public TLS. Do not trust client-supplied forwarding
    // headers or use them for authentication, IP limits or authorization.
    expressApp.set('trust proxy', false);
    const prisma = app.get(PrismaService);
    app.use(async (req, res) => {
      res.setHeader('X-Request-Id', randomUUID());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Cache-Control', 'no-store');
      // This non-sensitive health probe also supports Railway's internal HTTP
      // healthcheck. No auth or other controller can be reached in this mode.
      if (req.method !== 'GET' || req.path !== '/api/v1/health') {
        return res.status(403).json(errorBody(403));
      }
      try {
        await prisma.$queryRaw`SELECT 1`;
        return res.status(200).json({ status: 'ok' });
      } catch {
        return res.status(503).json({ code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' });
      }
    });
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
  console.log(production ? 'Railway health-only server started' : `Backend: http://localhost:${port}/api/v1`);
  if (!production) console.log(`Swagger: http://localhost:${port}/docs`);
}

bootstrap().catch(() => {
  console.error('Backend startup failed. Check configuration, database and port.');
  process.exit(1);
});
