// Chat API. Dummy for now; later:
//   GET  /api/matches/:id/chat
//   POST /api/matches/:id/chat {text}  -> 429 when too fast, 422 when blocked by moderation
import { fakeGetChat, fakePostChat } from './fakeLive.js';

export function fetchChat() {
  return fakeGetChat();
}

export function postChat(matchId, user, text) {
  return fakePostChat(user, { text });
}
