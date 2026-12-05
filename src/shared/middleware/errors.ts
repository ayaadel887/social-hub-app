import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({ message: 'Invalid request', errors: error.flatten().fieldErrors });
    return;
  }
  if (error?.code === 11000) {
    res.status(409).json({ message: 'Email or username is already in use' });
    return;
  }
  console.error(error);
  res.status(500).json({ message: 'Internal server error' });
};
