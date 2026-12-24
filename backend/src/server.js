// Entry point. Several copies of this can run at once (G1):
//   - every instance serves the API and WebSocket fans
//   - every instance hears every ball through Redis pub/sub
//   - only the instance holding the Redis lock runs the simulator
import http from 'node:http';
import os from 'node:os';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectMongo } from './db/mongo.js';
import { createRedis } from './db/redis.js';
import { seedUsers } from './modules/auth/seedUsers.js';
import { seedDemoMatch } from './modules/match/match.service.js';
import { matchEvents } from './modules/match/match.events.js';
import { Simulator } from './modules/simulator/simulator.js';
import { startLeaderElection } from './modules/simulator/leader.js';
import { onCommand, useRedisForCommands } from './modules/simulator/control.js';
import { messagesAfterBall } from './modules/predictions/prediction.service.js';
import { useRedisForRateLimit } from './modules/chat/rateLimit.js';
import { createMatchBus } from './modules/realtime/pubsub.js';
import { attachWebSocket } from './modules/realtime/wsServer.js';
import { createApp } from './app.js';

// Unique per running copy. In Docker the hostname is the container id.
const instanceId = `${os.hostname()}-${process.pid}`;

async function start() {
  await connectMongo();
  await seedUsers();
  await seedDemoMatch();

  const redis = createRedis('commands');
  const redisSubscriber = createRedis('subscriber');
  const bus = createMatchBus(redis, redisSubscriber);
  useRedisForCommands(redis, redisSubscriber);
  useRedisForRateLimit(redis); // chat limit shared by all instances

  // One http server for both the REST API and the WebSocket endpoint (/ws).
  // Listen first: if the port is taken, we stop here before the simulator writes anything.
  const server = http.createServer(createApp());
  const wss = attachWebSocket(server, bus.subscribe);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(env.port, resolve);
  });
  console.log(`API listening on http://localhost:${env.port} (${env.nodeEnv}, instance ${instanceId})`);

  // The simulator saves a ball, then we publish it so every instance's fans get it.
  matchEvents.on('ball', (payload) => {
    bus.publish(payload.ball.matchId, { type: 'ball', ...payload }).catch((err) => {
      console.error('Publishing ball failed:', err.message);
    });
  });

  // Other live messages (chat) start on whichever instance got the request:
  // publish them too, so fans on every instance see them.
  matchEvents.on('live', (message) => {
    bus.publish(message.matchId, message).catch((err) => {
      console.error('Publishing live message failed:', err.message);
    });
  });

  // Also on the simulator's instance only: when a ball ends an over, score the
  // predictions and publish "over_scored" + the new leaderboard to every instance.
  // One after another (a promise chain), so two overs are never scored at the same time.
  let scoring = Promise.resolve();
  matchEvents.on('ball', ({ ball }) => {
    scoring = scoring
      .then(() => messagesAfterBall(ball))
      .then((messages) => Promise.all(messages.map((m) => bus.publish(m.matchId, m))))
      .catch((err) => console.error('Scoring predictions failed:', err.message));
  });

  const simulator = new Simulator('demo');
  onCommand((command) => simulator.handleCommand(command));
  const leadership = startLeaderElection({
    redis,
    key: 'sim:leader:demo',
    instanceId,
    onElected: () => simulator.start(),
    onDemoted: () => simulator.stop(),
  });

  // Docker sends SIGTERM on stop/redeploy; Ctrl+C sends SIGINT. Finish cleanly:
  // hand the simulator lock over at once, then close everything.
  async function shutdown(signal) {
    console.log(`${signal} received, shutting down`);
    await leadership.stop();
    wss.close();
    server.close();
    redis.disconnect();
    redisSubscriber.disconnect();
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
