// Carries live messages between server instances through Redis pub/sub.
// Whichever instance runs the simulator publishes; EVERY instance (including itself)
// receives and sends the message to its own connected fans.
// Socket.IO comparison: this is what @socket.io/redis-adapter does for you.
const CHANNEL_PREFIX = 'match:'; // one channel per match, e.g. "match:demo"

export function createMatchBus(publisher, subscriber) {
  return {
    // message is e.g. { type: 'ball', ball, scoreboard }
    publish(matchId, message) {
      return publisher.publish(CHANNEL_PREFIX + matchId, JSON.stringify(message));
    },

    // Calls onMessage(message) for every message on any match channel.
    subscribe(onMessage) {
      subscriber.psubscribe(`${CHANNEL_PREFIX}*`).catch((err) => {
        console.error('Redis subscribe failed:', err.message);
      });
      subscriber.on('pmessage', (pattern, channel, data) => {
        try {
          onMessage(JSON.parse(data));
        } catch (err) {
          console.error('Bad message on', channel, err.message);
        }
      });
    },
  };
}
