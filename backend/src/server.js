// Entry point: connect to the database, seed data, start the simulator, then start listening.
import http from 'node:http';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectMongo } from './db/mongo.js';
import { seedUsers } from './modules/auth/seedUsers.js';
import { seedDemoMatch } from './modules/match/match.service.js';
import { Simulator } from './modules/simulator/simulator.js';
import { createApp } from './app.js';

async function start() {
  await connectMongo();
  await seedUsers();
  await seedDemoMatch();

  // A plain http server (not app.listen) so the WebSocket hub can attach to it later.
  // Listen first: if the port is taken, we stop here before the simulator writes anything.
  const server = http.createServer(createApp());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(env.port, resolve);
  });
  console.log(`API listening on http://localhost:${env.port} (${env.nodeEnv})`);

  // For now every instance runs the simulator. With 2 instances (G1),
  // a Redis leader lock will make sure only one of them does.
  const simulator = new Simulator('demo');
  await simulator.start();

  // Docker sends SIGTERM on stop/redeploy; Ctrl+C sends SIGINT. Finish cleanly.
  async function shutdown(signal) {
    console.log(`${signal} received, shutting down`);
    simulator.stop();
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('Server failed to start:', err.message);
  process.exit(1);
});
