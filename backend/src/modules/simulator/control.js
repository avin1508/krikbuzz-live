// Carries admin commands (from POST /api/matches/:id/simulate) to the simulator.
// The request can land on any instance, but only the leader runs the simulator,
// so commands go through Redis: every instance hears them, and only the one
// whose simulator is running acts (see Simulator.handleCommand).
import { EventEmitter } from 'node:events';

const CHANNEL = 'sim:control';

// Without Redis (tests, or a single process) commands stay inside this process.
const local = new EventEmitter();
let transport = {
  send: async (command) => {
    local.emit('command', command);
  },
  listen: (onCommand) => local.on('command', onCommand),
};

// server.js calls this at startup so commands reach every instance.
export function useRedisForCommands(publisher, subscriber) {
  transport = {
    send: (command) => publisher.publish(CHANNEL, JSON.stringify(command)),
    listen(onCommand) {
      subscriber.subscribe(CHANNEL).catch((err) => {
        console.error('Redis subscribe failed:', err.message);
      });
      subscriber.on('message', (channel, data) => {
        if (channel !== CHANNEL) return;
        try {
          onCommand(JSON.parse(data));
        } catch (err) {
          console.error('Bad simulator command:', err.message);
        }
      });
    },
  };
}

// command is e.g. { matchId: 'demo', action: 'speed', intervalMs: 1500 } or { matchId: 'demo', action: 'next' }
export function sendCommand(command) {
  return transport.send(command);
}

export function onCommand(handler) {
  transport.listen(handler);
}
