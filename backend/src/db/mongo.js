import mongoose from 'mongoose';
import { env } from '../config/env.js';

export async function connectMongo() {
  // Give up after 10 s instead of hanging forever if Atlas can't be reached.
  await mongoose.connect(env.mongoUri, { dbName: env.dbName, serverSelectionTimeoutMS: 10000 });
  console.log(`MongoDB connected (db: ${env.dbName})`);
}
