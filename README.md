# Krikbuzz Live

A real-time cricket match centre with AI. An always-live demo match (`demo`) is bowled ball by ball by a server-side simulator, and every ball reaches every connected fan over WebSocket. Fans get a live scoreboard and ball-by-ball feed, predict the runs in the next over, climb a live leaderboard, chat with other fans and ask questions about the match in text or by voice.

## Live demo

- **App:** https://krikbuzz-live-srhe.onrender.com
- **Match centre:** https://krikbuzz-live-srhe.onrender.com/match/demo
- **Health check:** https://krikbuzz-live-srhe.onrender.com/api/health

Hosted on Render's free plan. The demo match runs 24/7. An uptime monitor pings `/api/health` every 5 minutes so the instance does not go to sleep. If it ever does, the first request takes about 30 to 50 seconds while it wakes up, and the match resumes from the last stored ball.

## Test logins

| Role | Email | Password | What you can do |
|------|-------|----------|-----------------|
| Fan | `fan@krikbuzz.dev` | `fan12345` | Predict, chat, ask |
| Admin | `admin@krikbuzz.dev` | `admin12345` | Everything a fan can, plus the admin panel (`/simulate`) |

You can also sign up with any email. Signup always creates a `fan`, and the role sent in the request body is ignored. The admin account is seeded from environment variables on startup.

## Feature status

| ID | Feature | Status | Notes |
|----|---------|--------|-------|
| M1 | Auth and roles | Done | bcrypt hashes, JWT Bearer tokens, `fan` / `admin` roles checked on the server (`requireAuth`, `requireRole`) |
| M2 | Live feed and scoreboard | Done | Every ball stored with an increasing `seq`. Overs count legal balls only, so wides and no-balls do not advance the over. Run rate and target are correct on every ball |
| M3 | Realtime and reconnect replay | Done | `ws` hub, one ball every 2.5 s. A client that reconnects with `since=<seq>` gets every missed ball in order, then live balls, with no gaps or duplicates |
| M4 | Predictions and leaderboard | Done | Buckets `0-5`, `6-10`, `11+`. Locked by the server as soon as the over's first ball is bowled. One prediction per fan per over (unique index, 409). Scored 10 / 3 / 0 when the over ends. Leaderboard pushed live |
| M5 | Fan chat | Done | Realtime per match. Limit of 5 messages per 10 s (sliding window in Redis, 429). Word list plus LLM moderation, abusive messages get 422 |
| M6 | AI commentary and "Ask the match" | Done | Commentary never blocks the feed. Ask answers only from stored match data, a number guard rejects any invented number, and the app refuses when the data isn't there |
| M7 | Product quality | Done | Mobile-first layout, loading, empty and error states, aria labels, focus handling, live region for key moments, offline banner |
| G1 | WebSocket hub across instances with Redis pub/sub | Done | Verified locally with 2 instances (see [Running two instances](#running-two-instances)). The free live deploy runs 1 instance with the same Redis code path |
| G2 | AI innings summary with 3 highlights | Done | Generated when an innings ends. Checked by the same number guard, with a template fallback. Survives a page reload |
| Bonus | Voice "Ask the match" | Done | Web Speech API (`en-IN`) in the Ask panel. Works in Chrome and Edge over HTTPS |
| Bonus | PWA offline scorecard | Not done | |
| Bonus | Wicket push notifications | Not done | |

## Tech stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, Redux Toolkit, React Router 7
- **Backend:** Node.js 22 (ES modules), Express 5, `ws` 8, Mongoose 9
- **Database:** MongoDB Atlas
- **Cache and pub/sub:** Redis (`ioredis`): pub/sub, simulator leader lock, rate limits, simulator commands
- **LLMs:** Google Gemini (`gemini-3.5-flash-lite`) and Groq (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `openai/gpt-oss-safeguard-20b`), both called through their OpenAI-compatible endpoints with `fetch`
- **Tests:** Jest, supertest, mongodb-memory-server
- **Hosting:** Render (web service and Key Value), MongoDB Atlas

## Project structure

```
krikbuzz-live/
├── frontend/                React app (mobile-first)
│   └── src/
│       ├── api/             fetch wrapper, REST calls, WebSocket client
│       ├── store/           Redux slices (auth, match, predictions, chat, ask)
│       ├── hooks/           useLiveMatch (socket + reconnect), useSpeechInput, ...
│       ├── components/      scoreboard, feed, predictions, chat, ask, admin, ui
│       └── pages/           matches list, match centre, login, signup
├── backend/
│   ├── src/
│   │   ├── server.js        wiring: HTTP + WS server, Redis, simulator, AI chains
│   │   ├── app.js           Express app (API + built frontend)
│   │   ├── config/          environment variables
│   │   ├── db/              MongoDB and Redis connections
│   │   ├── common/          errors
│   │   └── modules/
│   │       ├── auth/        signup, login, JWT, roles, seeded users
│   │       ├── match/       match and ball models, cricket engine, scoreboard
│   │       ├── simulator/   ball loop, Redis leader lock, /simulate commands
│   │       ├── realtime/    WebSocket hub, replay, Redis pub/sub bus
│   │       ├── predictions/ rules, locking, scoring, leaderboard
│   │       ├── chat/        chat, rate limit, moderation
│   │       ├── ai/          LLM client, commentary, number guard, innings summary
│   │       └── ask/         facts builder, rules answers, Ask service
│   ├── tests/               contract tests (API + WS) and unit tests
│   └── scripts/loadtest.js  50-client WebSocket load test
├── docker-compose.yml       local Redis
├── .env.example
├── README.md
└── ARCHITECTURE.md
```

## Getting started

**Requirements:** Node.js 22+, Docker (for local Redis) and a MongoDB Atlas cluster (free M0 is fine). A Gemini and/or Groq API key is optional, because without keys every AI feature falls back to its rules or template version.

```bash
git clone https://github.com/avin1508/krikbuzz-live.git
cd krikbuzz-live

# 1. Environment
cp .env.example .env          # then fill in the values (see below)

# 2. Redis (host port 6380)
docker compose up -d redis

# 3. Backend (http://localhost:4000)
cd backend
npm install
npm run dev

# 4. Frontend (http://localhost:5173), in a second terminal
cd frontend
npm install
npm run dev
```

The Vite dev server proxies `/api` and `/ws` to `localhost:4000`, so the browser talks to one origin and no CORS setup is needed. On first start the backend creates the `demo` match, seeds the admin and demo fan accounts and starts bowling.

Use a separate `DB_NAME` for local development (for example `krikbuzz-dev`). Each server has its own Redis, so two servers that share one database both become simulator leader and race each other on the same match.

### Production build

```bash
npm ci --include=dev --prefix frontend && npm run build --prefix frontend && npm ci --omit=dev --prefix backend
node backend/src/server.js
```

In production the backend serves `frontend/dist`, so the site, the API and the WebSocket share one address. These are the build and start commands used on Render.

### Running two instances

```bash
# terminal 1
cd backend && npm run dev                 # port 4000
# terminal 2 (PowerShell: $env:PORT=4001; npm run dev)
cd backend && PORT=4001 npm run dev       # port 4001
# terminal 3: 25 clients on each instance, 60 s
cd backend && npm run loadtest ws://localhost:4000,ws://localhost:4001 50 60
```

Only one instance wins the Redis leader lock and runs the simulator. Both deliver every ball to their own fans through Redis pub/sub. Stop the leader and the other instance takes over within about 10 s, with no gap in `seq`.

## Environment variables

Copy `.env.example` to `.env`. The file is gitignored and is never committed.

| Variable | Purpose |
|----------|---------|
| `PORT` | HTTP port (default 4000; Render sets its own) |
| `NODE_ENV` | `development` or `production` |
| `DB_USERNAME`, `DB_PASSWORD`, `DB_CLUSTER_URL`, `DB_NAME` | MongoDB Atlas connection, the URI is built in code (password is URL-encoded) |
| `MONGODB_URI` | Optional full connection string that overrides the `DB_*` values |
| `REDIS_URL` | Redis connection (`redis://localhost:6380` locally) |
| `JWT_SECRET` | Secret for signing tokens, at least 32 random characters |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Admin account created on startup |
| `DEMO_FAN_EMAIL`, `DEMO_FAN_PASSWORD`, `DEMO_FAN_NAME` | Demo fan account created on startup |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | LLM providers. Optional, because AI features fall back to rules or templates without them |
| `BALL_INTERVAL_MS` | Time between balls (default 2500, clamped to 1000–3000) |

## Running tests

```bash
cd backend
npm test                                                  # 224 tests, 14 suites
npm run loadtest wss://krikbuzz-live-srhe.onrender.com 50 30   # 50 clients against the live link
```

Tests never touch Atlas, Redis or a real LLM. Each run starts a throwaway in-memory MongoDB, uses in-process versions of the Redis transports and injects fake LLM replies.

- **Contract tests** (`tests/contract/`) call every required endpoint and the WebSocket over real HTTP and check the exact response shapes and status codes: auth, matches, `balls?since`, WS replay then live, predictions, leaderboard, chat, ask and simulate.
- **Unit tests** (`tests/unit/`) cover the cricket engine (legal balls, overs, extras, innings end, result), the leader lock, prediction rules, moderation, the rate limiter and the AI number guard.

**Latest live load test (27 Dec, against the live link):** 50/50 clients connected, joined in at most 856 ms. 8 balls in 30 s, 0 missed, 0 gaps, 0 duplicates or out-of-order balls. The worst spread between the first and last client was 29 ms. PASS.

## API contract

All bodies are JSON. Authenticated routes need `Authorization: Bearer <token>`. Errors are `{ "error": "message" }`.

| Method | Endpoint | Auth | Request | Response |
|--------|----------|------|---------|----------|
| GET | `/api/health` | | | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | | `{ email, password, name }` | `{ token, user }` |
| POST | `/api/auth/login` | | `{ email, password }` | `{ token, user }` |
| GET | `/api/auth/me` | fan | | `{ user }` (extra) |
| GET | `/api/matches` | | | `{ matches: [...] }` |
| GET | `/api/matches/:id` | | | match, scoreboard, recent balls, innings summaries (extra) |
| GET | `/api/matches/:id/balls?since=<seq>` | | | `{ balls: [...] }`, every ball with `seq > since`, in order |
| WS | `/ws?matchId=<id>&since=<seq>` | | | messages below |
| POST | `/api/matches/:id/predictions` | fan | `{ innings, over, bucket }` | 201 `{ prediction }`, 409 if locked or duplicate |
| GET | `/api/matches/:id/leaderboard` | | | `{ leaderboard: [{ rank, userId, name, points, predictions }] }` |
| GET | `/api/matches/:id/chat` | | | `{ messages: [...] }`, last 50 (extra) |
| POST | `/api/matches/:id/chat` | fan | `{ text }` | 201 `{ message }`, 429 rate limited, 422 blocked |
| POST | `/api/matches/:id/ask` | | `{ question }` | `{ answer, refused }` |
| POST | `/api/matches/:id/simulate` | admin | `{ action: "status" \| "speed" \| "next", intervalMs? }` | 200 status, 202 command accepted |

**WebSocket messages** (all have a `type`):

| Type | When |
|------|------|
| `hello` | On connect: `since`, `latestSeq`, `missed` |
| `ball` | Every ball, with an increasing `seq`, replayed or live. Live balls carry the new `scoreboard` |
| `scoreboard` | After the replay, the scoreboard at the latest `seq` |
| `commentary` | AI commentary for a ball (`seq`, `text`), sent after the over |
| `over_scored` | An over finished and predictions were scored |
| `leaderboard` | Updated leaderboard |
| `chat` | New chat message |
| `innings_summary` | AI innings summary with 3 highlights |

## AI usage log

**In the product** (runtime LLM use):

| Feature | Model (fallback) | How it stays safe |
|---------|------------------|-------------------|
| Ball commentary | `gemini-3.5-flash-lite` (`gpt-oss-20b`) | Every ball first gets an instant template line from its data. One AI call per finished over rewrites the 6 lines, and only when a fan is watching. Any line with a number not in that ball's data is dropped |
| Ask the match | `gpt-oss-120b` (`gemini-3.5-flash-lite`) | The model only sees facts computed by code. The number guard rejects invented numbers. The fallback is rules-based answers, and after that a refusal |
| Chat moderation | `gpt-oss-safeguard-20b` | Runs after a local word list. If the LLM fails it fails open (the word list still blocks) |
| Innings summary | `gpt-oss-20b` (`gemini-3.5-flash-lite`) | Same facts and number guard, with a template fallback |

**While building** (AI tools I used for development):

| Date | Tool | What it was used for |
|------|------|----------------------|
| 22 Dec | ChatGPT | First rough architecture diagram, which I then changed (leader lock, subscribe-then-replay, grounded Ask) |
| 22 Dec | Claude Code | Reading the brief, planning the API contract, data model and day-by-day plan. Scaffolding the React UI with dummy data |
| 22–23 Dec | Claude Code | Auth module, cricket engine and simulator, WebSocket hub with replay, Redis pub/sub and leader lock, load test script |
| 24–25 Dec | Claude Code | `/simulate`, predictions and scoring, chat rate limit and moderation, LLM client, commentary, Ask with the number guard, innings summary |
| 22–27 Dec | Claude Code | Writing contract and unit tests, mutation checks (removing a guard to confirm a test fails), live checks, deployment and these docs |

I designed each part before it was written, reviewed every change, ran the tests and checks myself and made every commit. I can explain every line.
