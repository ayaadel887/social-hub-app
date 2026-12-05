import mongoose from 'mongoose';
import { app } from './app.js';
import { env } from './shared/config/env.js';

async function start(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI);
  app.listen(env.PORT, () => {
    console.log(`Social App API listening on port ${env.PORT}`);
  });
}

start().catch((error: unknown) => {
  console.error('Failed to start Social App API', error);
  process.exitCode = 1;
});
