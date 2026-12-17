import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env, paymentsMocked } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { errorHandler, notFoundHandler } from './middleware/error';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { storesRouter } from './modules/stores/stores.routes';
import { catalogRouter } from './modules/catalog/catalog.routes';
import { cartRouter } from './modules/cart/cart.routes';
import { ordersRouter } from './modules/orders/orders.routes';
import { paymentsRouter } from './modules/payments/payments.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { deliveryRouter } from './modules/delivery/delivery.routes';
import { expandMediaUrls, mediaRouter } from './modules/media/media.routes';
import { adminWebRouter } from './admin-web';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS === '*' ? true : env.CORS_ORIGINS.split(',').map((o) => o.trim()) }));
  app.use(
    express.json({
      limit: '1mb',
      // keep the exact bytes for webhook signature verification
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.startsWith('/api/v1/payments/webhook')) {
          (req as express.Request).rawBody = buf.toString('utf8');
        }
      },
    }),
  );
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));

  app.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, service: 'meat-marine-api', otp: env.OTP_PROVIDER, paymentsMocked, time: new Date().toISOString() });
  });

  const api = express.Router();
  api.use(expandMediaUrls());
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/stores', storesRouter);
  api.use('/catalog', catalogRouter);
  api.use('/cart', cartRouter);
  api.use('/orders', ordersRouter);
  api.use('/payments', paymentsRouter);
  api.use('/admin', adminRouter);
  api.use('/delivery', deliveryRouter);
  app.use('/api/v1', api);

  // photos uploaded in the admin panel
  app.use('/media', mediaRouter);

  // shop admin web panel (built from admin/)
  app.use('/admin', adminWebRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
