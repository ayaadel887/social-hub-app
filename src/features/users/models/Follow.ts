import { Schema, model, Types } from 'mongoose';

export interface FollowDocument {
  follower: Types.ObjectId;
  following: Types.ObjectId;
  status: 'pending' | 'accepted';
  createdAt: Date;
}

const followSchema = new Schema<FollowDocument>(
  {
    follower: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    following: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted'], required: true }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

followSchema.index({ follower: 1, following: 1 }, { unique: true });
followSchema.index({ following: 1, status: 1 });

export const Follow = model<FollowDocument>('Follow', followSchema);
