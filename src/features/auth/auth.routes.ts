import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { env } from '../../shared/config/env.js';
import { requireAuth, type AuthenticatedRequest } from '../../shared/middleware/auth.js';
import { User } from '../users/models/User.js';
import { RefreshSession } from './models/RefreshSession.js';
import { sendCode } from './services/email.js';
import { createCode, hashSecret, issueSession } from './services/tokens.js';

export const authRouter = Router();
const emailSchema = z.string().email().max(254).transform((value) => value.toLowerCase());
const codeSchema = z.string().regex(/^\d{6}$/);
const passwordSchema = z.string().min(8).max(128);
const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : undefined;

authRouter.post('/register', async (req, res) => {
  const input = z.object({
    email: emailSchema,
    username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_.]+$/).transform((value) => value.toLowerCase()),
    name: z.string().trim().min(1).max(80),
    password: passwordSchema
  }).parse(req.body);

  const code = createCode();
  const user = await User.create({
    email: input.email,
    username: input.username,
    name: input.name,
    passwordHash: await bcrypt.hash(input.password, 12),
    verificationCodeHash: hashSecret(code),
    verificationExpiresAt: new Date(Date.now() + env.OTP_TTL_MINUTES * 60 * 1000)
  });
  await sendCode(user.email, 'Verify your Social App email', code);
  res.status(201).json({ message: 'Account created. Check your email for the verification code.' });
});

authRouter.post('/verify-email', async (req, res) => {
  const input = z.object({ email: emailSchema, code: codeSchema }).parse(req.body);
  const user = await User.findOne({ email: input.email })
    .select('+verificationCodeHash +verificationExpiresAt');
  if (!user || user.emailVerified || !user.verificationExpiresAt || user.verificationExpiresAt <= new Date()
    || user.verificationCodeHash !== hashSecret(input.code)) {
    res.status(400).json({ message: 'Invalid or expired verification code' });
    return;
  }

  user.emailVerified = true;
  user.verificationCodeHash = undefined;
  user.verificationExpiresAt = undefined;
  await user.save();
  res.json({ message: 'Email verified' });
});

authRouter.post('/resend-verification', async (req, res) => {
  const input = z.object({ email: emailSchema }).parse(req.body);
  const user = await User.findOne({ email: input.email });
  if (!user || user.emailVerified) {
    res.json({ message: 'If the account needs verification, a code has been sent.' });
    return;
  }

  const code = createCode();
  user.verificationCodeHash = hashSecret(code);
  user.verificationExpiresAt = new Date(Date.now() + env.OTP_TTL_MINUTES * 60 * 1000);
  await user.save();
  await sendCode(user.email, 'Verify your Social App email', code);
  res.json({ message: 'If the account needs verification, a code has been sent.' });
});

authRouter.post('/login', async (req, res) => {
  const input = z.object({ email: emailSchema, password: passwordSchema }).parse(req.body);
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    res.status(401).json({ message: 'Invalid email or password' });
    return;
  }
  if (!user.emailVerified) {
    res.status(403).json({ message: 'Verify your email before signing in' });
    return;
  }
  res.json({ ...(await issueSession(user._id)), user: { id: user.id, username: user.username, name: user.name } });
});

authRouter.post('/google', async (req, res) => {
  if (!googleClient) {
    res.status(503).json({ message: 'Google sign-in is not configured' });
    return;
  }
  const { idToken } = z.object({ idToken: z.string().min(1) }).parse(req.body);
  const ticket = await googleClient.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || !payload.email_verified) {
    res.status(401).json({ message: 'Google account email must be verified' });
    return;
  }

  let user = await User.findOne({ $or: [{ googleId: payload.sub }, { email: payload.email.toLowerCase() }] });
  if (user) {
    user.googleId = payload.sub;
    user.emailVerified = true;
    await user.save();
  } else {
    const baseUsername = (payload.email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 24) || 'user';
    let username = baseUsername;
    while (await User.exists({ username })) {
      username = `${baseUsername.slice(0, 20)}${Math.floor(Math.random() * 10000)}`;
    }
    user = await User.create({
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      username,
      name: payload.name?.slice(0, 80) || username,
      avatarUrl: payload.picture || '',
      emailVerified: true
    });
  }
  res.json({ ...(await issueSession(user._id)), user: { id: user.id, username: user.username, name: user.name } });
});

authRouter.post('/refresh', async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
  const session = await RefreshSession.findOneAndDelete({ tokenHash: hashSecret(refreshToken) });
  if (!session || session.expiresAt <= new Date()) {
    res.status(401).json({ message: 'Invalid or expired refresh token' });
    return;
  }
  res.json(await issueSession(session.user));
});

authRouter.post('/logout', async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(1) }).parse(req.body);
  await RefreshSession.deleteOne({ tokenHash: hashSecret(refreshToken) });
  res.status(204).end();
});

authRouter.post('/logout-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  await RefreshSession.deleteMany({ user: req.userId });
  res.status(204).end();
});

authRouter.post('/forgot-password', async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body);
  const user = await User.findOne({ email, passwordHash: { $exists: true } }).select('+passwordResetCodeHash +passwordResetExpiresAt');
  if (user) {
    const code = createCode();
    user.passwordResetCodeHash = hashSecret(code);
    user.passwordResetExpiresAt = new Date(Date.now() + env.OTP_TTL_MINUTES * 60 * 1000);
    await user.save();
    await sendCode(user.email, 'Reset your Social App password', code);
  }
  res.json({ message: 'If an eligible account exists, password reset instructions have been sent.' });
});

authRouter.post('/reset-password', async (req, res) => {
  const input = z.object({ email: emailSchema, code: codeSchema, newPassword: passwordSchema }).parse(req.body);
  const user = await User.findOne({ email: input.email }).select('+passwordResetCodeHash +passwordResetExpiresAt');
  if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt <= new Date()
    || user.passwordResetCodeHash !== hashSecret(input.code)) {
    res.status(400).json({ message: 'Invalid or expired password reset code' });
    return;
  }

  user.passwordHash = await bcrypt.hash(input.newPassword, 12);
  user.passwordResetCodeHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  await RefreshSession.deleteMany({ user: user._id });
  res.json({ message: 'Password updated. Please sign in again.' });
});
