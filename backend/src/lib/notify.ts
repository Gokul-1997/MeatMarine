import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { logger } from './logger';

interface NotifyInput {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/** Saves an in-app notification and sends an Expo push notification if the user has a push token. */
export async function notifyUser(userId: string, input: NotifyInput) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { pushToken: true } });
    await prisma.notification.create({
      data: { userId, title: input.title, body: input.body, data: (input.data ?? {}) as Prisma.InputJsonValue },
    });
    if (!user?.pushToken) return;

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        to: user.pushToken,
        title: input.title,
        body: input.body,
        data: input.data ?? {},
        sound: 'default',
        channelId: 'orders',
      }),
    });
    if (!res.ok) logger.warn({ status: res.status }, 'Expo push failed');
  } catch (err) {
    // Notifications must never break the main flow
    logger.warn({ err }, 'notifyUser failed');
  }
}
