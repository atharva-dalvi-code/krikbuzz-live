# Krikbuzz Live

A real-time cricket match centre built for phones. A built-in simulator plays an endless T20 match (id `demo`), one delivery every 2 seconds.

Live: https://krikbuzz-live-pixs.onrender.com

## Features
- Live score and ball-by-ball feed over WebSockets, with catch-up after a lost connection
- Over predictions with a leaderboard
- Fan chat with rate limiting and moderation
- AI commentary and "Ask the match", by text or voice where the browser supports it
- Email and password accounts with `fan` and `admin` roles

## Architecture
```mermaid
flowchart LR
  W[React web app] -->|REST| A[Express API]
  H[WebSocket hub] -->|balls, score, chat| W
  S[Simulator] --> E[Match engine]
  A --> E
  E --> H
  E --> P[(Postgres)]
  E --> C[Commentary batcher]
  C --> G[Gemini]
  A --> G
```

## Running locally
    docker compose up -d
    cd server
    cp .env.example .env      # DATABASE_URL, JWT_SECRET, admin login, GEMINI_API_KEY
    npm install
    npm run dev

    cd web                    # second terminal
    npm install
    npm run dev               # http://localhost:5173

## Tests
From `server`, with the database running:

    npm test                  # unit and contract tests
    npm run load              # 50 WebSocket clients against a running server
    npm run load -- https://krikbuzz-live-pixs.onrender.com

## Deployment
The app runs on Render with a Supabase Postgres database (session pooler).

- Root directory: repository root
- Build: `cd web && npm install && npm run build && cd ../server && npm install`
- Start: `cd server && npm start`
- Environment: `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GROQ_API_KEY`, optionally `GEMINI_MODEL` and `GROQ_MODEL`

## API
| Method | Path | Notes |
|---|---|---|
| GET | /api/health | |
| POST | /api/auth/signup, /api/auth/login | returns a bearer token |
| GET | /api/matches, /api/matches/:id | list, live scorecard |
| GET | /api/matches/:id/balls?since=seq | deliveries after `seq` |
| GET, POST | /api/matches/:id/predictions | login; `{innings, over, bucket}` |
| GET | /api/matches/:id/leaderboard | top 50 |
| GET, POST | /api/matches/:id/chat | posting needs login; `{text}` |
| POST | /api/matches/:id/ask | login; `{question}` |
| GET | /api/matches/:id/summaries | latest two innings summaries |
| POST | /api/matches/:id/simulate | admin only |
| WS | /ws?matchId=id&since=seq | missed deliveries, then live ones |

## AI features
- Gemini is used first, with Groq as a backup when it fails or is over quota.
- When an innings ends, three highlights are calculated from the deliveries and the AI writes a short summary. Without viewers or AI, a plain line is used.
- Questions can be asked by voice where the browser supports speech recognition.

## Rules
- Only the next over that has not started is open for predictions. It locks on its first delivery.
- Buckets are `0-5`, `6-10` and `11+`. The right bucket scores 10, a neighbouring bucket 3.
- An over cut short by the end of an innings is scored on the runs made.
- Chat allows 5 messages per 10 seconds. Blocked messages return 422.

## How it works

**Reconnecting.** Every delivery has a per-match `seq` that only goes up. A new socket is subscribed first and live balls are held while missed ones are read from the database. The replay is sent, then the held balls, skipping any `seq` already sent.

**Keeping the AI honest.** For questions, Gemini only picks a supported question type. The server calculates every number from stored deliveries and refuses anything else. Commentary is written by Gemini from the ball's own data, and lines with unsupported numbers or wicket claims are replaced with a template. This filter lowers the risk but cannot catch every false statement.

**Commentary.** It is generated in batches every 10 seconds, after the ball has been sent, so it never delays the feed. Template lines are used when nobody is connected or Gemini is unavailable.

**Data.** Ball history covers the current game and the two before it. Predictions and points are kept.

**Security.** Passwords are hashed with bcrypt, roles are read from the database on each protected request, and repeated wrong passwords are paused.

## Scaling
The app runs as one instance. The simulator, write queue, rate limits and fan-out all live in that process. At 100,000 fans the first limit would be that single server holding every socket and sending each message to all of them, with chat the heaviest. The next step is several hub instances fed by Redis pub/sub, one dedicated simulator process, shared rate limits, and database locking for predictions.
