import { EventEmitter } from 'node:events';
import { batters, bowl, crease, isInningsOver, summarize, type Ball } from './cricket.js';
import { pool } from './db.js';
import { bucketFor } from './scoring.js';

export const events = new EventEmitter();
export const viewers = new Map<string, number>();

const columns = `seq, game, innings, over_no AS over, ball_no AS ball, striker, bowler,
  runs_bat AS "runsBat", extra_runs AS "extraRuns", extra_type AS "extraType",
  wicket_type AS "wicketType", player_out AS "playerOut", commentary`;

export async function ballsSince(matchId: string, since: number): Promise<Ball[]> {
  const { rows } = await pool.query(`SELECT ${columns} FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq`, [matchId, since]);
  return rows;
}

type Cached = { match: any; balls: Ball[] };
const cache = new Map<string, Promise<Cached | null>>();

// The current game is read from the database once, then kept up to date in memory.
function load(matchId: string) {
  let entry = cache.get(matchId);
  if (!entry) {
    entry = (async () => {
      const match = (await pool.query('SELECT * FROM matches WHERE id=$1', [matchId])).rows[0];
      if (!match) return null;
      const { rows } = await pool.query(`SELECT ${columns} FROM balls WHERE match_id=$1 AND game=$2 ORDER BY seq`, [matchId, match.game]);
      return { match, balls: rows as Ball[] };
    })();
    cache.set(matchId, entry);
    // Failed or unknown lookups are not remembered.
    entry.then((c) => { if (!c) cache.delete(matchId); }, () => cache.delete(matchId));
  }
  return entry;
}

export async function currentGame(matchId: string) {
  const cached = await load(matchId);
  if (!cached) return null;
  const { match, balls } = cached;
  const first = balls.filter((b) => b.innings === 1);
  const second = balls.filter((b) => b.innings === 2);
  const firstDone = isInningsOver(first, null);
  const target = firstDone ? summarize(first).runs + 1 : null;
  return { match, first, second, target, innings: firstDone ? 2 : 1 };
}

export async function scorecard(matchId: string) {
  const state = await currentGame(matchId);
  if (!state) return null;
  const { match, first, second, target, innings } = state;
  const teams = [match.team_a, match.team_b];
  return {
    id: match.id,
    teams,
    game: match.game,
    currentInnings: innings,
    target,
    lastSeq: (second.at(-1) ?? first.at(-1))?.seq ?? 0,
    innings: [first, second].slice(0, innings).map((balls, i) => ({
      team: teams[i], ...summarize(balls), batters: batters(balls), crease: crease(i + 1, balls),
    })),
  };
}

// Scores the over once it has six legal balls or the innings ends.
async function settle(matchId: string, balls: Ball[], target: number | null) {
  const last = balls.at(-1)!;
  const over = balls.filter((b) => b.over === last.over);
  const summary = summarize(over);
  if (summary.legalBalls < 6 && !isInningsOver(balls, target)) return;
  const bucket = bucketFor(summary.runs);
  await pool.query(
    `UPDATE predictions SET points = CASE
       WHEN bucket=$5 THEN 10
       WHEN abs(array_position(ARRAY['0-5','6-10','11+'], bucket)
              - array_position(ARRAY['0-5','6-10','11+'], $5::text)) = 1 THEN 3
       ELSE 0 END
     WHERE match_id=$1 AND game=$2 AND innings=$3 AND over_no=$4`,
    [matchId, last.game, last.innings, last.over, bucket],
  );
}

async function deliver(matchId: string): Promise<Ball | null> {
  let state = await currentGame(matchId);
  if (!state) return null;
  if (state.innings === 2 && isInningsOver(state.second, state.target)) {
    await pool.query('UPDATE matches SET game = game + 1 WHERE id=$1', [matchId]);
    // Keep the new game and the two before it, so the table and replays stay small.
    await pool.query('DELETE FROM balls WHERE match_id=$1 AND game < $2', [matchId, state.match.game - 1]);
    cache.delete(matchId);
    state = (await currentGame(matchId))!;
  }
  const balls = state.innings === 1 ? state.first : state.second;
  const d = bowl(state.innings, balls);
  const { rows } = await pool.query(
    `INSERT INTO balls (match_id, seq, game, innings, over_no, ball_no, striker, bowler,
       runs_bat, extra_runs, extra_type, wicket_type, player_out)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM balls WHERE match_id=$1
     RETURNING ${columns}`,
    [matchId, state.match.game, d.innings, d.over, d.ball, d.striker, d.bowler,
      d.runsBat, d.extraRuns, d.extraType, d.wicketType, d.playerOut],
  );
  const cached = (await load(matchId))!;
  const previous = cached.balls.at(-1);
  // A gap means another process wrote (e.g. during a redeploy), so reload next time.
  if (previous && rows[0].seq !== previous.seq + 1) cache.delete(matchId);
  else if (previous?.seq !== rows[0].seq) cached.balls.push(rows[0]);
  events.emit('ball', matchId, rows[0]);
  // Sent with the feed so that clients never have to fetch the score after a ball.
  events.emit('score', matchId, await scorecard(matchId));
  await settle(matchId, [...balls, rows[0]], state.innings === 2 ? state.target : null);
  return rows[0];
}

let queue: Promise<unknown> = Promise.resolve();
export function serial<T>(task: () => Promise<T>) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}
export const nextDelivery = (matchId: string) =>
  serial(() => deliver(matchId).catch((err) => {
    cache.delete(matchId);
    throw err;
  }));

export function startSimulator(matchId = 'demo', intervalMs = 2000) {
  const tick = async () => {
    try {
      await nextDelivery(matchId);
    } catch (err) {
      console.error('Simulator error', err);
    }
    setTimeout(tick, intervalMs);
  };
  void tick();
}
