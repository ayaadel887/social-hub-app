import { Schema, model, Types } from 'mongoose';

export interface RefreshSessionDocument {
  user: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

const refreshSessionSchema = new Schema<RefreshSessionDocument>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const RefreshSession = model<RefreshSessionDocument>('RefreshSession', refreshSessionSchema);
