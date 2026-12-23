import type { Ball } from './cricket.js';
import { pool } from './db.js';
import { events, viewers } from './engine.js';
import { gemini } from './gemini.js';

export function template(b: Ball) {
  const who = `${b.bowler} to ${b.striker}`;
  if (b.wicketType) return `${who}: OUT, ${b.wicketType}!`;
  if (b.extraType) return `${who}: ${b.extraType}.`;
  if (b.runsBat === 0) return `${who}: no run.`;
  return `${who}: ${b.runsBat === 4 ? 'FOUR' : b.runsBat === 6 ? 'SIX' : `${b.runsBat} run${b.runsBat > 1 ? 's' : ''}`}.`;
}

// Rejects lines that state something the ball data does not show.
export function isGrounded(line: string, b: Ball) {
  const allowed = [b.runsBat, b.extraRuns, b.runsBat + b.extraRuns].map(String);
  if ((line.match(/\d+/g) ?? []).some((n) => !allowed.includes(n))) return false;
  if (/\b(fifty|century|hundred|hat.?trick)\b/i.test(line)) return false;
  if (!b.wicketType && /\b(wicket|bowled him|caught|lbw|dismissed)\b/i.test(line)) return false;
  return line.length <= 160;
}

const instructions = `You are a lively cricket commentator. For each delivery in the JSON, write one short line.
Use only facts in that delivery. Do not mention scores, totals, records, field positions or earlier events.`;
const schema = {
  type: 'ARRAY',
  items: { type: 'OBJECT', properties: { seq: { type: 'INTEGER' }, line: { type: 'STRING' } }, required: ['seq', 'line'] },
};

export function startCommentary(intervalMs = Number(process.env.COMMENTARY_INTERVAL_MS ?? 10_000)) {
  let queue: { matchId: string; ball: Ball }[] = [];
  let pausedUntil = 0;
  events.on('ball', (matchId: string, ball: Ball) => queue.push({ matchId, ball }));

  const flush = async () => {
    const batch = queue;
    queue = [];
    if (!batch.length) return;
    const lines = new Map<Ball, string>();
    const watched = batch.filter((q) => viewers.get(q.matchId)).slice(-12);
    if (watched.length && process.env.GEMINI_API_KEY && Date.now() >= pausedUntil) {
      try {
        // One request covers one match, so seq identifies the ball.
        const mine = watched.filter((q) => q.matchId === watched[0].matchId);
        const data = mine.map(({ ball: { commentary, game, ...facts } }) => facts);
        const out = await gemini(instructions, JSON.stringify(data), schema, 8000);
        for (const { seq, line } of out === 'blocked' ? [] : out) {
          const ball = mine.find((q) => q.ball.seq === seq)?.ball;
          if (ball && isGrounded(line, ball)) lines.set(ball, line);
        }
      } catch (err) {
        console.error('Commentary unavailable:', (err as Error).message);
        pausedUntil = Date.now() + 60_000;
      }
    }
    for (const { ball } of batch) ball.commentary = lines.get(ball) ?? template(ball);
    await pool.query(
      `UPDATE balls b SET commentary = v.line FROM unnest($1::text[], $2::int[], $3::text[]) AS v(match_id, seq, line)
       WHERE b.match_id = v.match_id AND b.seq = v.seq`,
      [batch.map((q) => q.matchId), batch.map((q) => q.ball.seq), batch.map((q) => q.ball.commentary)],
    );
    for (const { matchId, ball } of batch) events.emit('commentary', matchId, { ballSeq: ball.seq, text: ball.commentary });
  };

  const tick = async () => {
    await flush().catch((err) => console.error('Commentary failed', err));
    setTimeout(tick, intervalMs);
  };
  void tick();
}
