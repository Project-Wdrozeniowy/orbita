import express from 'express';
import helmet from 'helmet';
import { corsMiddleware } from './middleware/cors';
import { csrfLimiter, loginLimiter, rateLimiter } from './middleware/rateLimiter';
import { accessLogger, errorLogger } from './middleware/logger';
import { boundedBody } from './middleware/boundedBody';
import { GIPHY_API_ORIGIN, createGifsRouter } from './routes/gifs';
import { proxyMiddleware } from './routes/proxy';
import { errorHandler, sendError } from './middleware/errorHandler';
import { wsProxyMiddleware } from './routes/wsProxy';
import { config } from './config';
import { spaMiddleware } from './routes/spa';

export function createApp(spaDirectory?: string): express.Express {
  const app = express();
  app.set('trust proxy', config.trustedProxies.length ? config.trustedProxies : false);

  // The experiment is served over local HTTP. Do not upgrade its assets to HTTPS.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          imgSrc: ["'self'", 'data:', 'https:', 'http:'],
          // The picker asks GIPHY from the page itself (its documentation does not allow a proxy).
          connectSrc: ["'self'", GIPHY_API_ORIGIN],
          upgradeInsecureRequests: config.production ? [] : null,
        },
      },
    })
  );
  app.use(corsMiddleware);
  app.use(accessLogger);
  app.use(errorLogger);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', rateLimiter);
  // Both check a password for a signed-out caller, so they share one budget of attempts.
  app.post(['/api/auth/login', '/api/auth/deletion-cancellation'], loginLimiter);
  app.get('/api/auth/csrf', csrfLimiter);
  app.use('/api', boundedBody);
  // Whether the GIF picker is on is answered here, before the proxy: the backend knows nothing of it.
  app.use('/api/gifs', createGifsRouter(config.gifs));
  app.use(proxyMiddleware);
  app.use('/api', (req, res) => {
    sendError(res, req, 404, 'Not found');
  });
  // Spring owns SESSION and CONNECT CSRF; bound SockJS POST bodies before forwarding.
  app.use('/ws', boundedBody);
  app.use(wsProxyMiddleware);
  if (spaDirectory) {
    app.use(...spaMiddleware(spaDirectory));
  }

  app.use((req, res) => {
    sendError(res, req, 404, 'Not found');
  });
  app.use(errorHandler);

  return app;
}

export const app = createApp(config.spa.enabled ? config.spa.directory : undefined);
