// The WebSocket endpoint: /ws?matchId=<id>&since=<seq>
// Runs on the same http server (and port) as the REST API.
import { WebSocketServer } from 'ws';
import { Match } from '../match/match.model.js';
import { matchEvents } from '../match/match.events.js';
import { broadcastMessage, joinMatch, receiveBall, updateCommentary } from './hub.js';

const HEARTBEAT_MS = 30_000;
// Match id → promise of "does it exist?". Matches are never deleted, so one lookup
// per id is enough. We store the promise (not the answer), so 50 fans connecting at
// the same moment share ONE database query instead of making 50.
const matchLookups = new Map();

function matchExists(matchId) {
  if (!matchLookups.has(matchId)) {
    const lookup = Match.exists({ _id: matchId }).then((found) => {
      if (!found) matchLookups.delete(matchId); // don't remember "not found"; it may be created later
      return Boolean(found);
    });
    lookup.catch(() => matchLookups.delete(matchId)); // a failed lookup is retried next time
    matchLookups.set(matchId, lookup);
  }
  return matchLookups.get(matchId);
}

// Refuses the connection with a plain HTTP error before it becomes a WebSocket.
function refuse(socket, status, text) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

// Default source of live messages: the in-process event bus (one instance, and tests).
// server.js passes the Redis subscription instead, so all instances get every ball.
// 'live' carries the other messages (chat...), already in their final shape.
function subscribeLocal(onMessage) {
  const listener = ({ ball, scoreboard }) => onMessage({ type: 'ball', ball, scoreboard });
  matchEvents.on('ball', listener);
  matchEvents.on('live', onMessage);
  return () => {
    matchEvents.off('ball', listener);
    matchEvents.off('live', onMessage);
  };
}

export function attachWebSocket(server, subscribe = subscribeLocal) {
  // noServer: we check the URL ourselves in 'upgrade' and only then accept.
  // Fans only receive; a tiny maxPayload stops anyone from sending us big messages.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') return refuse(socket, 404, 'Not Found');

      const matchId = url.searchParams.get('matchId');
      const since = url.searchParams.get('since') ?? '0';
      if (!matchId || !/^\d+$/.test(since)) return refuse(socket, 400, 'Bad Request');
      if (!(await matchExists(matchId))) return refuse(socket, 404, 'Not Found');

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.isAlive = true;
        ws.on('pong', () => {
          ws.isAlive = true;
        });
        joinMatch(ws, matchId, Number(since));
      });
    } catch (err) {
      console.error('WebSocket upgrade failed:', err.message);
      refuse(socket, 500, 'Internal Server Error');
    }
  });

  // Heartbeat: ping everyone every 30 s. A phone that lost its network never sends
  // "close", so without this its dead connection would stay open forever.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  wss.on('close', () => clearInterval(heartbeat));

  // Every live message, from whichever instance runs the simulator.
  const unsubscribe = subscribe((message) => {
    if (message.type === 'ball') receiveBall(message.ball.matchId, message.ball, message.scoreboard);
    else if (message.matchId) {
      if (message.type === 'commentary') updateCommentary(message.matchId, message.seq, message.text);
      broadcastMessage(message.matchId, message); // over_scored, leaderboard, chat, commentary, innings_summary
    }
  });
  wss.on('close', () => unsubscribe?.());

  return wss;
}
