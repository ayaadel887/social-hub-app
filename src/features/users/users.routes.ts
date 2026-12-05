import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../shared/middleware/auth.js';
import { Follow } from './models/Follow.js';
import { User, type UserDocument } from './models/User.js';

export const usersRouter = Router();
usersRouter.use(requireAuth);

function publicUser(user: Pick<UserDocument, 'username' | 'name' | 'bio' | 'avatarUrl' | 'isPrivate' | 'createdAt'> & { _id: Types.ObjectId }) {
  return {
    id: user._id.toString(),
    username: user.username,
    name: user.name,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    isPrivate: user.isPrivate,
    createdAt: user.createdAt
  };
}

usersRouter.get('/me', async (req: AuthenticatedRequest, res) => {
  const user = await User.findById(req.userId);
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  res.json(publicUser(user));
});

usersRouter.patch('/me', async (req: AuthenticatedRequest, res) => {
  const input = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_.]+$/).transform((value) => value.toLowerCase()).optional(),
    bio: z.string().max(500).optional(),
    avatarUrl: z.string().url().max(2048).or(z.literal('')).optional(),
    isPrivate: z.boolean().optional()
  }).strict().parse(req.body);
  if (!Object.keys(input).length) {
    res.status(400).json({ message: 'Provide at least one profile field to update' });
    return;
  }
  const user = await User.findByIdAndUpdate(req.userId, { $set: input }, { new: true, runValidators: true });
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  res.json(publicUser(user));
});

usersRouter.get('/search', async (req: AuthenticatedRequest, res) => {
  const { q, page, limit } = z.object({
    q: z.string().trim().min(1).max(50),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20)
  }).parse(req.query);
  const users = await User.find({
    _id: { $ne: req.userId },
    $or: [
      { username: { $regex: escapeRegex(q), $options: 'i' } },
      { name: { $regex: escapeRegex(q), $options: 'i' } }
    ]
  }).sort({ username: 1 }).skip((page - 1) * limit).limit(limit);
  res.json({ users: users.map(publicUser), page, limit });
});

usersRouter.get('/suggestions', async (req: AuthenticatedRequest, res) => {
  const limit = z.coerce.number().int().min(1).max(50).default(10).parse(req.query.limit);
  const following = await Follow.find({ follower: req.userId }).distinct('following');
  const excluded = [req.userId, ...following];
  const mutuals = await Follow.aggregate<{ _id: Types.ObjectId; mutualCount: number }>([
    { $match: { follower: { $in: following }, status: 'accepted' } },
    { $group: { _id: '$following', mutualCount: { $sum: 1 } } },
    { $match: { _id: { $nin: excluded } } },
    { $sort: { mutualCount: -1 } },
    { $limit: limit }
  ]);
  const suggestedIds = mutuals.map((entry) => entry._id);
  let users = suggestedIds.length ? await User.find({ _id: { $in: suggestedIds } }) : [];
  if (users.length < limit) {
    const fallback = await User.find({ _id: { $nin: [...excluded, ...suggestedIds] } })
      .sort({ createdAt: -1 }).limit(limit - users.length);
    users = [...users, ...fallback];
  }
  res.json({ users: users.map(publicUser) });
});

usersRouter.get('/follow-requests', async (req: AuthenticatedRequest, res) => {
  const requests = await Follow.find({ following: req.userId, status: 'pending' }).populate('follower', 'username name avatarUrl');
  res.json({ requests });
});

usersRouter.get('/:userId', async (req: AuthenticatedRequest, res) => {
  const targetId = parseUserId(req.params.userId, res);
  if (!targetId) return;
  const user = await User.findById(targetId);
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  const isOwner = user._id.equals(req.userId);
  const relationship = isOwner ? null : await Follow.findOne({ follower: req.userId, following: user._id });
  if (user.isPrivate && !isOwner && relationship?.status !== 'accepted') {
    res.status(403).json({ message: 'This profile is private' });
    return;
  }
  const [followersCount, followingCount] = await Promise.all([
    Follow.countDocuments({ following: user._id, status: 'accepted' }),
    Follow.countDocuments({ follower: user._id, status: 'accepted' })
  ]);
  res.json({
    ...publicUser(user),
    followersCount,
    followingCount,
    relationship: isOwner ? 'self' : relationship?.status ?? 'not_following'
  });
});

usersRouter.post('/:userId/follow', async (req: AuthenticatedRequest, res) => {
  const targetId = parseUserId(req.params.userId, res);
  if (!targetId) return;
  if (targetId.equals(req.userId)) {
    res.status(400).json({ message: 'You cannot follow yourself' });
    return;
  }
  const target = await User.findById(targetId);
  if (!target) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  const status = target.isPrivate ? 'pending' : 'accepted';
  const existing = await Follow.findOne({ follower: req.userId, following: target._id });
  if (existing?.status === 'accepted') {
    res.json({ relationship: existing.status });
    return;
  }
  const relationship = await Follow.findOneAndUpdate(
    { follower: req.userId, following: target._id },
    { $set: { status } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(relationship.status === 'pending' ? 202 : 200).json({ relationship: relationship.status });
});

usersRouter.delete('/:userId/follow', async (req: AuthenticatedRequest, res) => {
  const targetId = parseUserId(req.params.userId, res);
  if (!targetId) return;
  await Follow.deleteOne({ follower: req.userId, following: targetId });
  res.status(204).end();
});

usersRouter.post('/follow-requests/:followerId/accept', async (req: AuthenticatedRequest, res) => {
  const followerId = parseUserId(req.params.followerId, res);
  if (!followerId) return;
  const relationship = await Follow.findOneAndUpdate(
    { follower: followerId, following: req.userId, status: 'pending' },
    { $set: { status: 'accepted' } },
    { new: true }
  );
  if (!relationship) {
    res.status(404).json({ message: 'Follow request not found' });
    return;
  }
  res.json({ relationship: relationship.status });
});

usersRouter.delete('/follow-requests/:followerId', async (req: AuthenticatedRequest, res) => {
  const followerId = parseUserId(req.params.followerId, res);
  if (!followerId) return;
  await Follow.deleteOne({ follower: followerId, following: req.userId, status: 'pending' });
  res.status(204).end();
});

function parseUserId(value: string | string[], res: import('express').Response): Types.ObjectId | undefined {
  if (typeof value !== 'string' || !Types.ObjectId.isValid(value)) {
    res.status(400).json({ message: 'Invalid user ID' });
    return undefined;
  }
  return new Types.ObjectId(value);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
