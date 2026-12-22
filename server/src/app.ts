import express from 'express';
import { authRouter, requireAdmin, requireAuth } from './auth.js';
import { pool } from './db.js';

export const app = express();
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (_req, res) => void res.json({ status: 'ok' }));
app.use('/api/auth', authRouter);
app.get('/api/matches', async (_req, res) => {
  const { rows } = await pool.query('SELECT id,team_a,team_b,status FROM matches ORDER BY id');
  res.json({ matches: rows });
});
app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, (_req, res) => {
  res.status(501).json({ error: 'Simulator arrives in step 2' });
});
