import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { phoneSchema } from '../../lib/validators';
import { revokeRefreshToken, rotateRefreshToken } from '../../lib/tokens';
import { publicUser, sendOtp, verifyOtp } from './auth.service';

export const authRouter = Router();

authRouter.use(
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 50,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' } },
  }),
);

authRouter.post('/otp/send', async (req, res) => {
  const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
  res.json(await sendOtp(phone));
});

authRouter.post('/otp/verify', async (req, res) => {
  const body = z
    .object({
      phone: phoneSchema,
      code: z.string().regex(/^\d{6}$/, 'Enter the 6 digit OTP'),
      referralCode: z.string().max(20).optional(),
      name: z.string().max(80).optional(),
      staffOnly: z.boolean().optional(),
    })
    .parse(req.body);
  res.json(await verifyOtp(body));
});

authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
  const result = await rotateRefreshToken(refreshToken);
  res.json({ accessToken: result.accessToken, refreshToken: result.refreshToken, user: publicUser(result.user) });
});

authRouter.post('/logout', async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().optional() }).parse(req.body ?? {});
  if (refreshToken) await revokeRefreshToken(refreshToken);
  res.json({ ok: true });
});
