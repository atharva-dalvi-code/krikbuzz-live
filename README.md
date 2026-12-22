# Krikbuzz Live

A real-time cricket match centre. A built-in simulator plays an endless T20 match (id `demo`), one delivery every 2 seconds.

## Running locally
    docker compose up -d
    cd server
    cp .env.example .env    # set JWT_SECRET and the admin login
    npm install
    npm run dev
    npm test                # needs the database running
    npm run load            # 50 WebSocket clients, needs the server running

## API
| Method | Path | Notes |
|---|---|---|
| GET | /api/health | |
| POST | /api/auth/signup, /api/auth/login | returns a bearer token |
| GET | /api/matches | |
| GET | /api/matches/:id | live scorecard |
| GET | /api/matches/:id/balls?since=seq | all deliveries after `seq` |
| POST | /api/matches/:id/simulate | admin only, bowls one delivery |
| WS | /ws?matchId=id&since=seq | missed deliveries, then live ones |

Leaving out `since` on the WebSocket gives live deliveries only.

## Design notes
- Every delivery has a per-match `seq` that keeps increasing when the demo match restarts.
- The score is calculated from stored deliveries, so a server restart resumes where it left off.
- Wides and no-balls add runs but do not count towards the over.
- A new socket is subscribed before the database is read. Live deliveries are held until the replay has been sent, so none are lost in between, and `seq` removes duplicates.
- Writes and fan-out happen inside one process. Running several instances would need pub/sub and a single simulator owner.
