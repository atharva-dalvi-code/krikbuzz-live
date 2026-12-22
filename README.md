# Krikbuzz Live

## Run
    docker compose up -d
    cd server && cp .env.example .env   # set JWT_SECRET and the admin login
    npm install && npm run dev
    npm test                            # needs the database running

## Done
Schema, health, signup, login, fan/admin roles, match list.

## Next
Simulator and scorecard, WebSocket replay, predictions, chat, AI, web client.
