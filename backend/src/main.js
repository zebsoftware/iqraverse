import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { localPort } from './security/security-core.mjs';
import { ApiErrorFilter, installLocalSecurity, installJsonParser } from './security/local-security.js';

async function bootstrap() {
  // Fail closed: the current auth implementation is for local development.
  const port = localPort();
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  installLocalSecurity(app);
  installJsonParser(app);
  app.useGlobalFilters(new ApiErrorFilter());

  // Web uses the existing same-origin Next.js proxy; no permissive CORS.
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('IqraVerse API')
      .setDescription('IqraVerse Backend API Documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
  }

  await app.listen(port, '127.0.0.1');
  console.log(`Backend: http://localhost:${port}/api/v1`);
  console.log(`Swagger: http://localhost:${port}/docs`);
}

bootstrap().catch(() => {
  // Avoid logging raw database connection errors or environment values.
  console.error('Backend startup failed. Check local configuration, database and port.');
  process.exit(1);
});
