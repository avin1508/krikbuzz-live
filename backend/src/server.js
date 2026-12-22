// Entry point: connect to the database, make sure the test accounts exist, then start listening.
import http from 'node:http';
import { env } from './config/env.js';
import { connectMongo } from './db/mongo.js';
import { seedUsers } from './modules/auth/seedUsers.js';
import { createApp } from './app.js';

async function start() {
  await connectMongo();
  await seedUsers();

  // A plain http server (not app.listen) so the WebSocket hub can attach to it later.
  const server = http.createServer(createApp());
  server.listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

start().catch((err) => {
  console.error('Server failed to start:', err.message);
  process.exit(1);
});
