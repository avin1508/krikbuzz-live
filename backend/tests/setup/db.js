// Helpers each test file uses to connect, clean and disconnect the test database.
import mongoose from 'mongoose';
import { connectMongo } from '../../src/db/mongo.js';

export async function connectTestDb() {
  await connectMongo();
}

// Empty every collection so each test starts from a clean database.
export async function clearTestDb() {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function disconnectTestDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
