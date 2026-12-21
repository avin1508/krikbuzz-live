# Krikbuzz Live

A real-time cricket match centre with AI: live scoreboard, ball-by-ball feed, over predictions, leaderboard, fan chat and "Ask the match".

> Status: work in progress.

## Live demo

- App: _TBD_
- Health check: _TBD_/api/health

## Test logins

| Role | Email | Password |
|------|-------|----------|
| Fan | _TBD_ | _TBD_ |
| Admin | _TBD_ | _TBD_ |

## Feature status

| ID | Feature | Status |
|----|---------|--------|
| M1 | Auth and roles (fan, admin) | Planned |
| M2 | Live feed with sequenced balls and scoreboard | Planned |
| M3 | Realtime WebSocket fan-out and reconnect replay | Planned |
| M4 | Predictions and live leaderboard | Planned |
| M5 | Fan chat with rate limit and AI moderation | Planned |
| M6 | AI commentary and "Ask the match" | Planned |
| M7 | Responsive, accessible UI with loading, empty and error states | Planned |
| G1 | WebSocket hub across 2 instances with Redis pub/sub | Planned |
| G2 | AI innings summary with 3 highlights | Planned |
| Bonus | PWA offline scorecard, wicket push notifications, voice ask | Planned |

## Tech stack

- **Frontend:** React, Vite, Tailwind CSS, Redux Toolkit, React Router
- **Backend:** Node.js, Express, `ws`
- **Database:** MongoDB
- **Cache / pub-sub:** Redis
- **LLM:** _TBD_

## Project structure

```
krikbuzz-live/
├── frontend/   React + Vite web client
├── backend/    Express API, WebSocket hub and ball simulator
├── deploy/     Deployment configuration
└── scripts/    Utility scripts (load testing)
```

## Getting started

_TBD_

## Environment variables

Copy `.env.example` to `.env` and fill in the values. See `.env.example` for the full list.

## Running tests

_TBD_

## API contract

| Method | Endpoint | Notes |
|--------|----------|-------|
| GET | `/api/health` | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | `{ email, password, name }` |
| POST | `/api/auth/login` | `{ email, password }` |
| GET | `/api/matches` | List of matches |
| GET | `/api/matches/:id/balls?since=<seq>` | Every ball after `seq` |
| WS | `/ws?matchId=<id>&since=<seq>` | Live balls (`"type": "ball"`) |
| POST | `/api/matches/:id/predictions` | `{ innings, over, bucket }` |
| GET | `/api/matches/:id/leaderboard` | Prediction leaderboard |
| POST | `/api/matches/:id/chat` | `{ text }` |
| POST | `/api/matches/:id/ask` | `{ question }` → `{ answer }` |
| POST | `/api/matches/:id/simulate` | Admin only |

## AI usage log

| Date | Tool | What it was used for |
|------|------|----------------------|
| _TBD_ | | |
