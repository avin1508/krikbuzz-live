// Loads settings from the root .env file once, and stops the server early
// if a required value is missing (better to crash now than fail later).
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env variable: ${name}`);
  return value;
}

// Builds the Atlas connection string from separate parts.
// encodeURIComponent keeps special characters in the password (like @ or /) from breaking the URI.
function buildMongoUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;

  const user = encodeURIComponent(required('DB_USERNAME'));
  const password = encodeURIComponent(required('DB_PASSWORD'));
  const host = required('DB_CLUSTER_URL').replace(/^mongodb(\+srv)?:\/\//, '');
  return `mongodb+srv://${user}:${password}@${host}/?retryWrites=true&w=majority`;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: buildMongoUri(),
  dbName: process.env.DB_NAME || 'krikbuzz',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6380',
  jwtSecret,
  jwtExpiresIn: '7d',
  // The brief asks for at least one ball every 3 seconds, so 3000 is the slowest allowed.
  // Default 2500 leaves room for database time that varies from ball to ball.
  ballIntervalMs: Math.min(Number(process.env.BALL_INTERVAL_MS) || 2500, 3000),
  // Optional: without a key the AI features fall back to simple rules, so the app still runs.
  groq: {
    apiKey: process.env.GROQ_API_KEY || '',
    model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
  },
  admin: {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    name: process.env.ADMIN_NAME || 'Match Admin',
  },
  demoFan: {
    email: process.env.DEMO_FAN_EMAIL,
    password: process.env.DEMO_FAN_PASSWORD,
    name: process.env.DEMO_FAN_NAME || 'Demo Fan',
  },
};
