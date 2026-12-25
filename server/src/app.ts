import express from 'express';
import { fileURLToPath } from 'node:url';
import { askRouter } from './ask.js';
import { authRouter, requireAdmin, requireAuth } from './auth.js';
import { chatRouter } from './chat.js';
import { pool } from './db.js';
import { ballsSince, nextDelivery, scorecard } from './engine.js';
import { predictionRouter } from './predictions.js';
import { summaryRouter } from './summary.js';

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(express.static(fileURLToPath(new URL('../../web/dist', import.meta.url))));

app.get('/api/health', (_req, res) => void res.json({ status: 'ok' }));
app.use('/api/auth', authRouter);
app.use('/api/matches/:id', predictionRouter);
app.use('/api/matches/:id/chat', chatRouter);
app.use('/api/matches/:id/ask', askRouter);
app.use('/api/matches/:id/summaries', summaryRouter);

app.get('/api/matches', async (_req, res) => {
  const { rows } = await pool.query('SELECT id,team_a,team_b,status FROM matches ORDER BY id');
  res.json({ matches: rows });
});

app.get('/api/matches/:id', async (req, res) => {
  const card = await scorecard(req.params.id);
  if (!card) return void res.status(404).json({ error: 'Match not found' });
  res.json(card);
});

app.get('/api/matches/:id/balls', async (req, res) => {
  const since = Number(req.query.since ?? 0);
  if (!Number.isInteger(since) || since < 0 || since > 2147483647) {
    return void res.status(400).json({ error: 'since must be a whole number' });
  }
  res.json({ balls: await ballsSince(req.params.id, since) });
});

app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const ball = await nextDelivery(String(req.params.id));
  if (!ball) return void res.status(404).json({ error: 'Match not found' });
  res.status(201).json({ ball });
});
