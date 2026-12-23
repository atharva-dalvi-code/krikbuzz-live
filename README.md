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

## Web client
    cd web
    npm install
    npm run dev      # http://localhost:5173, with the server running
    npm run build    # the server then serves it on its own port

## API
| Method | Path | Notes |
|---|---|---|
| GET | /api/health | |
| POST | /api/auth/signup, /api/auth/login | returns a bearer token |
| GET | /api/matches | |
| GET | /api/matches/:id | live scorecard |
| GET | /api/matches/:id/balls?since=seq | all deliveries after `seq` |
| GET | /api/matches/:id/predictions | login; the open over and your recent picks |
| POST | /api/matches/:id/predictions | login; `{innings, over, bucket}` |
| GET | /api/matches/:id/leaderboard | top 50 |
| GET | /api/matches/:id/chat | last 50 messages |
| POST | /api/matches/:id/chat | login; `{text}`; 422 if abusive, 429 if too fast |
| POST | /api/matches/:id/simulate | admin only, bowls one delivery |
| WS | /ws?matchId=id&since=seq | missed deliveries, then live ones |

Leaving out `since` on the WebSocket gives live deliveries only.

## Predictions
- Only the next over that has not started is open. Overs are numbered from 1.
- Buckets are `0-5`, `6-10` and `11+`. The right bucket scores 10, a neighbouring bucket 3.
- An over cut short by the end of an innings is scored on the runs made. An over that is never bowled is not scored.

## AI features
- `POST /api/matches/:id/ask` (login) takes `{question}` and returns `{answer}`.
- Gemini only maps the question to a supported type: score, run rate, target, last over, top scorer, most wickets or a player's figures. The server calculates every number from stored deliveries and refuses anything else. Answers cover the current match.
- Commentary is generated in batches every 10 seconds, after the ball has been sent, and arrives as `type: "commentary"`.
- A plain template line is used when nobody is watching, when Gemini fails, or when a generated line mentions numbers or a wicket the ball data does not support.

## Fan chat
- Each fan may send 5 messages per 10 seconds.
- A short word list catches obvious abuse, then Gemini checks the rest.
- If Gemini is unavailable or over quota, only the word list applies, so chat keeps working.
- Set `GEMINI_API_KEY` to enable the Gemini check. `GEMINI_MODEL` overrides the model.
- New messages arrive on the WebSocket as `type: "chat"`.

## Design notes
- Every delivery has a per-match `seq` that keeps increasing when the demo match restarts.
- The score is calculated from stored deliveries, so a server restart resumes where it left off.
- Wides and no-balls add runs but do not count towards the over.
- A new socket is subscribed before the database is read. Live deliveries are held until the replay has been sent, so none are lost in between, and `seq` removes duplicates.
- Deliveries and predictions go through one queue, so a prediction cannot slip in while its over is starting. The primary key prevents a second pick.
- This queue and the fan-out live in one process. Running several instances would need pub/sub, a single simulator owner and locking in the database.
