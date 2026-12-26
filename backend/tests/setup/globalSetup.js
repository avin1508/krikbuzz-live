// Runs once before all tests: starts a throwaway MongoDB in memory,
// so tests never touch the real Atlas database.
import { MongoMemoryServer } from 'mongodb-memory-server';

export default async function globalSetup() {
  const mongo = await MongoMemoryServer.create();
  globalThis.__MONGO__ = mongo; // globalTeardown stops it

  // Set before the app code loads. dotenv never overrides values that already exist,
  // so these win over anything in the real .env file.
  process.env.MONGODB_URI = mongo.getUri();
  process.env.DB_NAME = 'krikbuzz-test';
  process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
  process.env.ADMIN_EMAIL = 'admin@test.dev';
  process.env.ADMIN_PASSWORD = 'admin-pass-123';
  process.env.ADMIN_NAME = 'Test Admin';
  process.env.DEMO_FAN_EMAIL = 'fan@test.dev';
  process.env.DEMO_FAN_PASSWORD = 'fan-pass-123';
  // Tests never call a real LLM (fakes are passed in instead).
  process.env.GROQ_API_KEY = '';
  process.env.GEMINI_API_KEY = '';
}
