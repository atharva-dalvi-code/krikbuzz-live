import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { pool } from './db.js';
import { events } from './engine.js';
import { isAbusive } from './moderation.js';

const body = z.object({ text: z.string().trim().min(1).max(300) });

// Sliding window: 5 messages in any 10 seconds, per fan.
const sent = new Map<number, number[]>();
export function retryAfter(userId: number, now = Date.now()) {
  const recent = (sent.get(userId) ?? []).filter((t) => now - t < 10_000);
  sent.set(userId, recent);
  if (recent.length >= 5) return Math.ceil((recent[0] + 10_000 - now) / 1000);
  recent.push(now);
  return 0;
}

export const chatRouter = Router({ mergeParams: true });

chatRouter.get('/', async (req: any, res) => {
  const { rows } = await pool.query(
    `SELECT c.id, c.user_id AS "userId", u.name, c.text, c.created_at AS at
     FROM chat_messages c JOIN users u ON u.id=c.user_id
     WHERE c.match_id=$1 ORDER BY c.id DESC LIMIT 50`,
    [req.params.id],
  );
  res.json({ messages: rows.reverse() });
});

chatRouter.post('/', requireAuth, async (req: any, res) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Messages must be 1 to 300 characters' });
  const user = res.locals.user;
  const matchId = String(req.params.id);
  // Checked before moderation so that spam cannot use up the AI quota.
  const wait = retryAfter(user.id);
  if (wait) return void res.set('Retry-After', String(wait)).status(429).json({ error: `Too fast. Try again in ${wait}s` });
  const match = await pool.query('SELECT 1 FROM matches WHERE id=$1', [matchId]);
  if (!match.rowCount) return void res.status(404).json({ error: 'Match not found' });
  const { text } = parsed.data;
  if (await isAbusive(text)) return void res.status(422).json({ error: 'Message blocked by moderation' });
  const { rows } = await pool.query(
    'INSERT INTO chat_messages (match_id,user_id,text) VALUES ($1,$2,$3) RETURNING id, created_at AS at',
    [matchId, user.id, text],
  );
  const message = { id: rows[0].id, userId: user.id, name: user.name, text, at: rows[0].at };
  events.emit('chat', matchId, message);
  res.status(201).json({ message });
});
