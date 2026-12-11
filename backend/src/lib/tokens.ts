import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from './prisma';
import { randomToken, sha256 } from './crypto';
import { unauthorized } from './errors';

export interface AccessPayload {
  sub: string;
  role: Role;
}

export function signAccessToken(payload: AccessPayload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
    return { sub: String(decoded.sub), role: decoded.role as Role };
  } catch {
    throw unauthorized('Session expired, please login again');
  }
}

export async function issueTokens(user: { id: string; role: Role }) {
  const refreshToken = randomToken();
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000),
    },
  });
  return { accessToken: signAccessToken({ sub: user.id, role: user.role }), refreshToken };
}

/** Rotates a refresh token: the old one is revoked and a new pair is returned. */
export async function rotateRefreshToken(token: string) {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!record || record.revokedAt || record.expiresAt < new Date()) throw unauthorized('Session expired');
  if (record.user.isBlocked) throw unauthorized('Your account is blocked. Please contact support.');
  await prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date() } });
  return { user: record.user, ...(await issueTokens(record.user)) };
}

export async function revokeRefreshToken(token: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
