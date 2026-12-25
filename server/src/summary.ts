import { Router } from 'express';
import { batters, isInningsOver, summarize, type Ball } from './cricket.js';
import { pool } from './db.js';
import { currentGame, events, viewers } from './engine.js';
import { gemini } from './gemini.js';

// Every figure is calculated here. The AI only rewrites these sentences.
export function facts(team: string, balls: Ball[], target: number | null) {
  const s = summarize(balls);
  let headline = `${team} scored ${s.runs}/${s.wickets} in ${s.overs} overs.`;
  if (target !== null) {
    headline += s.runs >= target ? ` They reached the target of ${target}.`
      : s.runs === target - 1 ? ' The match was tied.'
      : ` They fell short of the target of ${target}.`;
  }

  const [top] = batters(balls).sort((a, b) => b.runs - a.runs || a.balls - b.balls);

  const bowlers = new Map<string, { runs: number; wickets: number }>();
  const overs = new Map<number, number>();
  for (const b of balls) {
    const row = bowlers.get(b.bowler) ?? { runs: 0, wickets: 0 };
    row.runs += b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extraRuns : 0);
    if (b.wicketType) row.wickets += 1;
    bowlers.set(b.bowler, row);
    overs.set(b.over, (overs.get(b.over) ?? 0) + b.runsBat + b.extraRuns);
  }
  const [best] = [...bowlers].sort(([, a], [, b]) => b.wickets - a.wickets || a.runs - b.runs);
  const [big] = [...overs].sort((a, b) => b[1] - a[1]);

  return {
    headline,
    highlights: [
      `${top.name} top scored with ${top.runs} runs from ${top.balls} balls.`,
      `${best[0]} was the pick of the bowlers with ${best[1].wickets} wickets for ${best[1].runs} runs.`,
      `Over ${big[0]} was the biggest, bringing ${big[1]} runs.`,
    ],
  };
}

export function isGrounded(text: string, source: string) {
  const allowed: string[] = source.match(/\d+(\.\d+)?/g) ?? [];
  return text.length <= 400 && (text.match(/\d+(\.\d+)?/g) ?? []).every((n) => allowed.includes(n));
}

const instructions = `Write a lively two-sentence summary of a cricket innings using only the facts given.
Do not add any number, player, result or event that is not in the facts.`;
const schema = { type: 'OBJECT', properties: { summary: { type: 'STRING' } }, required: ['summary'] };

async function save(matchId: string, ball: Ball) {
  const state = await currentGame(matchId);
  if (!state || state.match.game !== ball.game) return;
  const balls = ball.innings === 1 ? state.first : state.second;
  const target = ball.innings === 2 ? state.target : null;
  if (!isInningsOver(balls, target)) return;

  const team = ball.innings === 1 ? state.match.team_a : state.match.team_b;
  const { headline, highlights } = facts(team, balls, target);
  let summary = headline;
  let ai = false;
  if (viewers.get(matchId)) {
    try {
      const source = [headline, ...highlights].join(' ');
      const out = await gemini(instructions, source, schema, 6000);
      if (out !== 'blocked' && out.summary && isGrounded(out.summary, source)) {
        summary = out.summary;
        ai = true;
      }
    } catch (err) {
      console.error('Summary unavailable:', (err as Error).message);
    }
  }
  await pool.query(
    `INSERT INTO summaries (match_id, game, innings, team, summary, highlights, ai)
     VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [matchId, ball.game, ball.innings, team, summary, JSON.stringify(highlights), ai],
  );
}

export function startSummaries() {
  events.on('ball', (matchId: string, ball: Ball) => {
    save(matchId, ball).catch((err) => console.error('Summary failed', err));
  });
}

export const summaryRouter = Router({ mergeParams: true });

summaryRouter.get('/', async (req: any, res) => {
  const { rows } = await pool.query(
    `SELECT game, innings, team, summary, highlights, ai FROM summaries
     WHERE match_id=$1 ORDER BY game DESC, innings DESC LIMIT 2`,
    [req.params.id],
  );
  res.json({ summaries: rows });
});
