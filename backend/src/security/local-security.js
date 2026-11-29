import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger } from '@nestjs/common';
import { authRateKey, createAuthLimiter, errorBody, isLoopback } from './security-core.mjs';

const logger = new Logger('LocalSecurity');

export function installLocalSecurity(app) {
  const allow = createAuthLimiter();
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  expressApp.set('trust proxy', false);

  app.use((req, res, next) => {
    // Generate our own identifier; do not accept a client-supplied log identifier.
    res.setHeader('X-Request-Id', randomUUID());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');

    if (!isLoopback(req.socket.remoteAddress)) {
      return res.status(403).json(errorBody(403));
    }

    // Limit costly auth requests before body parsing and Argon2 verification.
    const budget = allow(authRateKey(req.method, req.path));
    if (!budget.allowed) {
      res.setHeader('Retry-After', String(budget.retryAfter));
      return res.status(429).json(errorBody(429));
    }
    next();
  });
}

export function installJsonParser(app) {
  // The bootstrap disables Nest's default parsers; our API only needs JSON.
  app.useBodyParser('json', { limit: '64kb' });
  // Express parser failures happen before Nest controllers.
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.type === 'entity.too.large' ? 413 :
      error.type === 'entity.parse.failed' ? 400 : null;
    if (status === null) return next(error);
    return res.status(status).json(errorBody(status));
  });
}

// A single response shape for controller, guard and framework exceptions.
export class ApiErrorFilter {
  catch(exception, host) {
    const response = host.switchToHttp().getResponse();
    if (response.headersSent) return;
    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : 500;
    const payload = isHttp ? exception.getResponse() : null;
    if (status >= 500) {
      // No tokens, email addresses, request bodies, SQL or raw exception messages.
      logger.error(`HTTP ${status}; requestId=${response.getHeader('X-Request-Id') ?? 'unknown'}`);
    }
    response.status(status).json(errorBody(status, payload));
  }
}
Catch()(ApiErrorFilter);
