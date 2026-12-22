import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { pool } from './db.js';
import { currentGame, serial } from './engine.js';
import { BUCKETS, openOver } from './scoring.js';

const body = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(BUCKETS),
});

async function findOpenOver(matchId: string) {
  const s = await currentGame(matchId);
  if (!s) return null;
  return openOver(s.match.game, s.innings, s.innings === 1 ? s.first : s.second, s.innings === 2 ? s.target : null);
}

export const predictionRouter = Router({ mergeParams: true });

predictionRouter.get('/predictions', requireAuth, async (req, res) => {
  const matchId = String(req.params.id);
  const open = await findOpenOver(matchId);
  if (!open) return void res.status(404).json({ error: 'Match not found' });
  const { rows } = await pool.query(
    `SELECT game, innings, over_no AS over, bucket, points FROM predictions
     WHERE match_id=$1 AND user_id=$2 ORDER BY game DESC, innings DESC, over_no DESC LIMIT 10`,
    [matchId, res.locals.user.id],
  );
  res.json({ open, mine: rows });
});

predictionRouter.post('/predictions', requireAuth, async (req, res) => {
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Send innings, over and a bucket of 0-5, 6-10 or 11+' });
  const { innings, over, bucket } = parsed.data;
  const matchId = String(req.params.id);
  const [status, payload] = await serial(async (): Promise<[number, object]> => {
    const open = await findOpenOver(matchId);
    if (!open) return [404, { error: 'Match not found' }];
    if (innings !== open.innings || over !== open.over) {
      return [409, { error: 'That over is locked or not open yet', open }];
    }
    const { rowCount } = await pool.query(
      `INSERT INTO predictions (match_id,user_id,game,innings,over_no,bucket)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [matchId, res.locals.user.id, open.game, innings, over, bucket],
    );
    return rowCount ? [201, { prediction: { innings, over, bucket } }] : [409, { error: 'You already predicted this over' }];
  });
  res.status(status).json(payload);
});

predictionRouter.get('/leaderboard', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT RANK() OVER (ORDER BY COALESCE(SUM(p.points),0) DESC)::int AS rank,
       u.id AS "userId", u.name, COALESCE(SUM(p.points),0)::int AS points,
       COUNT(*) FILTER (WHERE p.points=10)::int AS correct
     FROM predictions p JOIN users u ON u.id=p.user_id
     WHERE p.match_id=$1 GROUP BY u.id ORDER BY points DESC, u.name LIMIT 50`,
    [req.params.id],
  );
  res.json({ leaderboard: rows });
});
