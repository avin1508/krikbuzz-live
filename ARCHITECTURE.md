# Architecture

## Overview

Krikbuzz Live is a modular monolith: one Node.js process serves the REST API, the WebSocket hub and the built React app, and can also run the ball simulator. Several copies of the process can run side by side. Redis connects them (pub/sub for live messages, a lock that picks one simulator, shared rate limits), and MongoDB is the single source of truth.

The core idea is **event sourcing on balls**. Every ball is an immutable document with a global, ever-increasing `seq`. The scoreboard, the open prediction over, the Ask facts and the innings summaries are all computed from the stored balls, so a restart, a reconnect or a new instance always rebuilds the same state.

## System diagram

```
                Fans and admin (mobile-first React app in the browser)
                      │  HTTPS (REST)            │  WSS /ws?matchId&since
                      ▼                          ▼
        ┌──────────────────────── Node.js instance ─────────────────────────┐
        │  Express 5                                                         │
        │   /api/auth      signup, login, JWT, roles                         │
        │   /api/matches   matches, balls?since, predictions, leaderboard,   │
        │                  chat, ask, simulate (admin)                       │
        │   /*             built React app (frontend/dist)                   │
        │                                                                    │
        │  WebSocket hub   rooms per match, replay, latest scoreboard,       │
        │                  last 300 balls in memory, gap healing             │
        │                                                                    │
        │  Simulator       runs only on the instance holding the leader lock │
        │  AI chains       scoring, commentary, innings summary (off the     │
        │                  ball's path, never delay a ball)                  │
        └───────┬───────────────────────────┬────────────────────────┬───────┘
                │ (more instances: same     │                        │
                │  code, same Redis)        │                        │
                ▼                           ▼                        ▼
   ┌────────────────────────┐   ┌───────────────────────┐  ┌──────────────────────┐
   │ Redis                  │   │ MongoDB Atlas         │  │ LLMs (OpenAI-format) │
   │ match:<id>   pub/sub   │   │ users, matches, balls,│  │ Gemini 3.5 Flash-Lite│
   │ sim:leader:demo  lock  │   │ predictions, chat,    │  │ Groq gpt-oss 20b /   │
   │ sim:control  commands  │   │ innings summaries     │  │ 120b / safeguard     │
   │ rate:<key>   limits    │   └───────────────────────┘  └──────────────────────┘
   │ watchers:<id>  TTL key │
   └────────────────────────┘
```

**Live deploy:** Render free web service (1 instance) + Render Key Value (Redis) + MongoDB Atlas, all in Singapore. The browser talks to one origin, so there is no CORS and `wss://` comes from Render's HTTPS.

## The life of one ball

1. The **simulator** (leader only) asks the engine for the next delivery, writes the commentary template line and inserts the ball with `seq = last + 1`. The unique index `(matchId, seq)` rejects any duplicate.
2. It emits a local event, and `server.js` publishes `{type: 'ball', ball, scoreboard}` to Redis channel `match:demo`.
3. **Every instance** (the leader included) receives it through `psubscribe match:*`, updates its in-memory `latest` scoreboard and recent-balls buffer, and sends the JSON once to each fan in the room. Live measurement: 50 clients, 29 ms worst spread.
4. Separately, on promise chains that never hold up the next ball:
   - if the ball ends an over, unscored predictions are scored, and `over_scored` plus `leaderboard` are published;
   - if a fan is watching, one AI call rewrites the commentary for the whole over, and a `commentary` message per ball is published;
   - if the ball ends an innings, the AI innings summary is saved and `innings_summary` is published.

## Components

- **Web client (`frontend/`):** React 19 + Redux Toolkit.
  - `useLiveMatch` opens the WebSocket with `since=<last seq seen>`, drops any ball with `seq <= lastSeq` and reconnects with exponential backoff.
  - Mobile-first: tabs on phones, columns on desktop.
  - Includes loading skeletons, empty and error states, an offline banner, and an `aria-live` announcer for wickets, fours and sixes.
  - Voice ask uses the Web Speech API.
- **REST API (`backend/src/modules/*`):** Express 5, so async errors reach the error handler without wrappers. Input is checked by small hand-written validators. `helmet` sets security headers. Bodies are limited to 10 kB.
- **Auth:**
  - bcrypt password hashes and a JWT (HS256) Bearer token.
  - Signup always creates a `fan`.
  - Login returns the same 401 for a wrong email or a wrong password, and runs a dummy bcrypt compare for unknown emails so timing does not reveal which emails exist.
  - `requireRole('admin')` guards `/simulate` on the server.
- **WebSocket hub (`realtime/`):**
  - `ws` in `noServer` mode. The upgrade request is checked for path, `matchId` and `since` (400 or 404 otherwise).
  - One room per match.
  - A 30 s heartbeat removes dead sockets.
  - A client with more than 1 MB buffered is terminated so a slow phone cannot hold memory.
- **Ball simulator (`simulator/`):**
  - Engine: `createDelivery` makes a random delivery (rough T20 weights), `applyBall` applies the cricket rules, `toScoreboard` folds balls into a scoreboard.
  - Runs 20-over innings and two innings per match, with result and tie handling, and loops into the next match forever.
  - On start it rebuilds its state from the stored balls, so it resumes exactly where it stopped.
- **Admin `/simulate`:** `status` (read only), `speed` (`intervalMs` 1000–3000) and `next` (bowl a ball now). The request can land on any instance. Speed is saved in Mongo and the command goes to the leader through Redis channel `sim:control`. There is no pause on purpose: the admin login is public, and the demo must never stop.
- **AI (`ai/`, `ask/`):** one small `fetch` client for Gemini and Groq. Each task has its own model list with a fallback, and a model that returns 429 is skipped for 10 minutes. Details in [Keeping the AI grounded](#keeping-the-ai-grounded).

## Data model

MongoDB via Mongoose.

**users**: `email` (unique, lowercase), `passwordHash`, `name`, `role` (`fan` | `admin`), timestamps.

**matches**: one document per match id (`_id: "demo"`).
- Static data only: `title`, `status`, `teams` (code, name, 11 players), `oversPerInnings: 20`, `simSpeedMs`.
- No live state (score, innings, last seq) is stored here, because the balls are the only source of truth.

**balls**: the event log.

```
{ matchId, seq, matchNumber, innings, over (0-based),
  battingTeam, batter, nonStriker, bowler,
  runs, extras: { type: 'wide' | 'noball' | null, runs }, legal,
  wicket: { kind, playerOut } | null,
  score: { runs, wickets, legalBalls },     // innings score after this ball
  endOfInnings, result | null, commentary, createdAt }
```

- Unique index `(matchId, seq)`; index `(matchId, matchNumber, innings)`.
- The scoreboard of the current innings is the fold of its balls. Overs are `legalBalls / 6` and `legalBalls % 6`, so wides and no-balls do not advance the over but their runs count.
- Retention: when a new match starts, balls older than the last 10 matches are deleted (Atlas free tier is 512 MB). `seq` never resets, so replay is not affected.

**predictions**: `matchId, userId, userName, matchNumber, innings, over, bucket, points (null until scored)`.
- Unique index `(matchId, userId, matchNumber, innings, over)` makes a second prediction impossible even with concurrent requests (409).
- `userName` is copied in so the leaderboard needs no join.

**chatmessages**: `matchId, userId, userName, text (max 280)`, index `(matchId, createdAt)`. Blocked messages are never saved.

**inningssummaries**: unique `(matchId, matchNumber, innings)`, plus `teamCode, score, summary, highlights[3], source ('ai' | 'template')`.

**Redis keys** (none needs to survive a Redis restart):

| Key | Use |
|-----|-----|
| `match:<id>` | pub/sub channel for every live message |
| `sim:leader:demo` | leader lock (`SET NX PX 6000`, renewed every 2 s) |
| `sim:control` | channel for `/simulate` commands |
| `rate:chat:<userId>`, `rate:ask:<ip>` | sliding-window rate limits (sorted set + Lua) |
| `watchers:<matchId>` | "a fan is watching" flag, TTL 60 s, refreshed every 15 s |

## Realtime delivery and reconnect replay

A fan connects to `/ws?matchId=demo&since=40`. If the server read balls 41–50 from the database and only then joined the live stream, ball 51 could arrive during the read and be lost or sent out of order. The hub uses **subscribe → buffer → replay → flush**:

1. Add the socket to the room immediately, marked `replaying`. Live balls for it go into a buffer.
2. Send every ball with `seq > since` in order. These come from memory (the last 300 balls) when possible, otherwise from MongoDB.
3. Send the scoreboard at the last replayed `seq`.
4. Flush the buffer, sending only balls with `seq` above the last one sent, then switch to live.
5. The client also ignores any `seq` it has already seen, so the order is guaranteed twice.

Two more guards:
- **Gap healing:** pub/sub is fire-and-forget. If an instance sees seq 41 and then 44, it fetches 42–43 from MongoDB and sends them first.
- **Fast joins:** the latest scoreboard and the match ids are cached in memory. A fan who is up to date joins without a database query, and 50 simultaneous joins share one lookup.

## Keeping the AI grounded

The rule is that **code computes every number and the model only writes sentences.**

- **Ask the match:**
  1. `ask/facts.js` builds a facts object from the stored balls of the current match: batters with runs, balls, 4s and 6s; bowlers with overs, runs and wickets; fall of wickets; extras; top scorers (with ties); best bowlers; target, runs needed, balls left; who is at the crease. Values like "runs needed" are pre-computed so the model never does arithmetic.
  2. The model gets only those facts and must reply in JSON `{answerable, answer}`.
  3. **Number guard:** every number in the answer must appear in the facts or in the question. If one does not, the answer is rejected.
  4. A rejected answer, or an LLM that fails, falls back to rules-based answers for common questions. After that, the fixed refusal: "I can only answer from this match's recorded data, and that isn't in it."
  5. Questions about other matches, careers or the future are refused, and prompt-injection attempts are refused too. Ask is limited to 10 questions per minute per IP.
- **Commentary:**
  - Every ball is saved with a template line built from its own data, so the feed never waits for an LLM.
  - When an over ends and someone is watching, one call rewrites all six lines. That is 6x fewer requests, which matters on free quotas of about 100 requests per day per model.
  - Each line passes the number guard against that ball's data, or the template stays.
- **Innings summary:** same facts, same guard, template fallback.
- **Moderation:**
  - A word list (English and Hinglish, normalized for case, leet spelling and repeated letters) runs first and always.
  - Then an LLM classifier with temperature 0 and a 4 s timeout.
  - The rate limit runs before moderation, so a spammer cannot burn LLM calls.

## Scaling

- **Several instances:** fans can connect to any instance. Every live message goes through Redis `match:<id>`, so each instance delivers every ball to its own fans.
- **One simulator:** only the instance holding `sim:leader:demo` runs the simulator. If the leader crashes, the lock expires and another instance takes over and continues from the last stored `seq` (measured: about 9.8 s, no gap). On a clean shutdown the lock is released at once.
- **Shared state:** rate limits and the "is anyone watching" flag live in Redis, so they hold across instances.

**At 100,000 fans, what breaks first:**
1. **Fan-out on one process.** 100k `send()` calls per ball plus socket memory. The fix is more instances behind a load balancer: the message is already serialized once per ball and fan-out is already through pub/sub.
2. **Reconnect storms.** A network blip makes everyone replay at once. The in-memory buffer of 300 balls absorbs most of this. Beyond that: jittered backoff, and a shared Redis cache of recent balls.
3. **Database and Redis limits.** Atlas M0 and a single Redis need paid tiers or clustering.
4. **LLM quotas.** Commentary is per over, not per fan, so it scales. Ask and moderation are per user, so they need caching and paid quotas.

## Trade-offs

- **Free hosting runs one instance live.** G1 is verified locally with two instances and the load test across both. The live deploy uses the same Redis code path with a single instance. Render's free plan sleeps after 15 minutes without traffic, so an uptime monitor pings `/api/health` every 5 minutes.
- **Modular monolith over microservices:** one deployable that is easy to reason about. Modules are separated by folder and could be split later.
- **`ws` over Socket.IO:** the contract asks for plain JSON messages, and Socket.IO's own protocol would break plain WebSocket test clients. Pub/sub is a small Redis bus (`realtime/pubsub.js`) instead of an adapter.
- **In-process promise chains over a job queue (BullMQ):** simpler to explain. Work done by the AI chains is lost if the process dies mid-over, but every ball already has its template commentary.
- **Simplified cricket:** overs are 0-based in the data (shown as 1-based in the UI). Byes, leg-byes, run-outs and stumpings are not modelled (wickets are caught, bowled or LBW). Each bowler bowls one over in turn.
- **Prediction lock window:** the lock is decided by the latest stored ball, so there is a race of a few milliseconds between the check and the save. The window for over 0 of an innings is only the gap after the previous innings ends.
- **Cumulative leaderboard:** points add up per match id across demo loops, because the demo never ends.
- **Moderation fails open:** if the LLM is down, only the word list blocks. Chat stays available rather than blocking every message.
- **Free LLM quotas:** batching commentary per over and skipping AI when nobody is watching keeps the app within about 100 requests per day per model. When quotas run out, everything falls back to templates or rules.
- **No live state in the match document:** a little more computing on startup, in exchange for a single source of truth that cannot drift.
