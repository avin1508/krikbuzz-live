// Fan chat (M5). Order of checks for a new message:
//   login (route) → valid text → match exists → rate limit (429) → moderation (422) → save → push live
// The rate limit comes before moderation, so a spammer can't make us call the LLM endlessly.
import { HttpError } from '../../common/errors.js';
import { Match } from '../match/match.model.js';
import { matchEvents } from '../match/match.events.js';
import { ChatMessage } from './chat.model.js';
import { CHAT_RULE, takeSlot } from './rateLimit.js';
import { moderate } from './moderation.js';

export const MAX_LENGTH = 280;
const HISTORY_SIZE = 50;

// The shape fans receive, over REST and WebSocket.
function toMessage(doc) {
  return { id: String(doc._id), userId: String(doc.userId), name: doc.userName, text: doc.text, createdAt: doc.createdAt };
}

async function ensureMatch(matchId) {
  if (!(await Match.exists({ _id: matchId }))) throw new HttpError(404, 'Match not found');
}

// POST /api/matches/:id/chat { text }
// moderateFn can be replaced in tests.
export async function postMessage(matchId, user, body, { moderateFn = moderate } = {}) {
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) throw new HttpError(400, 'Message cannot be empty');
  if (text.length > MAX_LENGTH) throw new HttpError(400, `Keep it under ${MAX_LENGTH} characters`);

  await ensureMatch(matchId);

  const waitMs = await takeSlot(`chat:${user.id}`, CHAT_RULE);
  if (waitMs > 0) {
    const retryAfter = Math.ceil(waitMs / 1000);
    throw new HttpError(429, `Slow down: 5 messages per 10 seconds. Try again in ${retryAfter}s`, { retryAfter });
  }

  const verdict = await moderateFn(text);
  if (verdict.blocked) throw new HttpError(422, 'Message blocked by moderation: please keep the chat friendly');

  const saved = await ChatMessage.create({ matchId, userId: user.id, userName: user.name, text });
  const message = toMessage(saved);

  // Every instance sends it to its own fans (server.js forwards 'live' events through Redis).
  matchEvents.emit('live', { type: 'chat', matchId, message });
  return message;
}

// GET /api/matches/:id/chat → the latest messages, oldest first (like the chat window).
export async function listMessages(matchId) {
  await ensureMatch(matchId);
  const docs = await ChatMessage.find({ matchId }).sort({ createdAt: -1 }).limit(HISTORY_SIZE).lean();
  return docs.reverse().map(toMessage);
}
