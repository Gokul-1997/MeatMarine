import type { Tx } from '../../lib/prisma';
import { badRequest } from '../../lib/errors';

export async function creditWallet(tx: Tx, userId: string, amount: number, reason: string, orderId?: string) {
  if (amount <= 0) return;
  const user = await tx.user.update({
    where: { id: userId },
    data: { walletBalance: { increment: amount } },
    select: { walletBalance: true },
  });
  await tx.walletTransaction.create({
    data: { userId, type: 'CREDIT', amount, balanceAfter: user.walletBalance, reason, orderId },
  });
}

export async function debitWallet(tx: Tx, userId: string, amount: number, reason: string, orderId?: string) {
  if (amount <= 0) return;
  // conditional update prevents the balance from ever going negative under concurrent orders
  const result = await tx.user.updateMany({
    where: { id: userId, walletBalance: { gte: amount } },
    data: { walletBalance: { decrement: amount } },
  });
  if (!result.count) throw badRequest('Insufficient wallet balance', undefined, 'WALLET_LOW');
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { walletBalance: true } });
  await tx.walletTransaction.create({
    data: { userId, type: 'DEBIT', amount, balanceAfter: user.walletBalance, reason, orderId },
  });
}
