import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Ball } from './cricket.js';
import { pool } from './db.js';
import { ballsSince, events, viewers } from './engine.js';

type Client = { socket: WebSocket; lastSeq: number; pending: Ball[] | null; alive: boolean };

function send(client: Client, ball: Ball) {
  if (ball.seq <= client.lastSeq || client.socket.readyState !== WebSocket.OPEN) return;
  client.lastSeq = ball.seq;
  client.socket.send(JSON.stringify({ type: 'ball', ...ball }));
}

export function attachHub(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const rooms = new Map<string, Set<Client>>();

  const onBall = (matchId: string, ball: Ball) => {
    for (const client of rooms.get(matchId) ?? []) {
      if (client.pending) client.pending.push(ball);
      // A client this far behind is dropped and can resume with its last seq.
      else if (client.socket.bufferedAmount > 8_000_000) client.socket.terminate();
      else send(client, ball);
    }
  };
  events.on('ball', onBall);

  const broadcast = (type: string) => (matchId: string, message: object) => {
    const data = JSON.stringify({ type, ...message });
    for (const { socket } of rooms.get(matchId) ?? []) {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 1_000_000) socket.send(data);
    }
  };
  const onChat = broadcast('chat');
  const onCommentary = broadcast('commentary');
  const onScore = broadcast('score');
  events.on('score', onScore);
  events.on('chat', onChat);
  events.on('commentary', onCommentary);

  wss.on('connection', async (socket, req) => {
    socket.on('error', () => socket.terminate());
    const params = new URL(req.url ?? '', 'http://localhost').searchParams;
    const matchId = params.get('matchId') ?? '';
    const raw = params.get('since');
    const since = raw === null ? null : Number(raw);
    if (since !== null && (!Number.isInteger(since) || since < 0 || since > 2147483647)) {
      return socket.close(1008, 'since must be a whole number');
    }

    // Subscribe before reading the database so nothing falls in the gap.
    const client: Client = { socket, lastSeq: since ?? 0, pending: [], alive: true };
    const room = rooms.get(matchId) ?? new Set<Client>();
    rooms.set(matchId, room.add(client));
    viewers.set(matchId, room.size);
    socket.on('close', () => {
      room.delete(client);
      viewers.set(matchId, room.size);
      if (!room.size && rooms.get(matchId) === room) rooms.delete(matchId);
    });
    socket.on('pong', () => { client.alive = true; });

    try {
      const match = await pool.query('SELECT 1 FROM matches WHERE id=$1', [matchId]);
      if (!match.rowCount) return socket.close(1008, 'Match not found');
      if (since !== null) for (const ball of await ballsSince(matchId, since)) send(client, ball);
      for (const ball of client.pending!) send(client, ball);
      client.pending = null;
    } catch (err) {
      console.error('Replay failed', err);
      socket.close(1011, 'Replay failed');
    }
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.alive) client.socket.terminate();
        else { client.alive = false; client.socket.ping(); }
      }
    }
  }, 30_000);
  wss.on('close', () => {
    clearInterval(heartbeat);
    events.off('ball', onBall);
    events.off('chat', onChat);
    events.off('score', onScore);
    events.off('commentary', onCommentary);
  });
  return wss;
}
