import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../config/env.js';

export interface AuthenticatedRequest extends Request {
  userId?: Types.ObjectId;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authorization = req.header('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      res.status(401).json({ message: 'Invalid access token' });
      return;
    }
    req.userId = new Types.ObjectId(payload.sub);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired access token' });
  }
}
