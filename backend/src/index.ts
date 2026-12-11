import { env, paymentsMocked, preLaunchMode, testLoginPhones } from './config/env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { expireUnpaidOrders } from './modules/orders/orders.service';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info(`🐟 Meat Marine API running on http://${env.HOST}:${env.PORT}  (env: ${env.NODE_ENV})`);
  if (preLaunchMode) logger.warn('🧪 PRE-LAUNCH TEST MODE – OTPs are only written to this log, customers cannot log in yet');
  if (paymentsMocked) logger.warn('💳 Razorpay keys not set – payments run in MOCK mode');
  if (env.OTP_PROVIDER === 'console') logger.warn('📱 OTP_PROVIDER=console – OTPs are printed in this log');
  if (testLoginPhones.size) logger.warn(`🧪 ${testLoginPhones.size} test login number(s) active – they use TEST_LOGIN_OTP and get no SMS`);
});

// Release stock held by unpaid online orders
const job = setInterval(() => {
  expireUnpaidOrders().catch((err) => logger.error({ err }, 'expireUnpaidOrders failed'));
}, 60_000);

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down…`);
  clearInterval(job);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
