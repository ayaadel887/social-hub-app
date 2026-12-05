import { createHmac, randomBytes, randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../../../shared/config/env.js';
import { RefreshSession } from '../models/RefreshSession.js';

export function hashSecret(value: string): string {
  return createHmac('sha256', env.JWT_ACCESS_SECRET).update(value).digest('hex');
}

export function createCode(): string {
  return randomInt(100000, 1000000).toString();
}

export function issueAccessToken(userId: Types.ObjectId): string {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: userId.toString(),
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn']
  });
}

export async function issueSession(userId: Types.ObjectId) {
  const refreshToken = randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
  await RefreshSession.create({ user: userId, tokenHash: hashSecret(refreshToken), expiresAt });
  return { accessToken: issueAccessToken(userId), refreshToken, expiresAt };
}
