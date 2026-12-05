import { Schema, model } from 'mongoose';

export interface UserDocument {
  email: string;
  username: string;
  name: string;
  passwordHash?: string;
  googleId?: string;
  emailVerified: boolean;
  verificationCodeHash?: string;
  verificationExpiresAt?: Date;
  passwordResetCodeHash?: string;
  passwordResetExpiresAt?: Date;
  bio: string;
  avatarUrl: string;
  isPrivate: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    passwordHash: { type: String, select: false },
    googleId: { type: String, unique: true, sparse: true, select: false },
    emailVerified: { type: Boolean, default: false },
    verificationCodeHash: { type: String, select: false },
    verificationExpiresAt: { type: Date, select: false },
    passwordResetCodeHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    bio: { type: String, default: '', maxlength: 500 },
    avatarUrl: { type: String, default: '' },
    isPrivate: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export const User = model<UserDocument>('User', userSchema);
