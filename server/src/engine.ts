import { EventEmitter } from 'node:events';
import { batters, bowl, isInningsOver, summarize, type Ball } from './cricket.js';
import { pool } from './db.js';

export const events = new EventEmitter();

const columns = `seq, game, innings, over_no AS over, ball_no AS ball, striker, bowler,
  runs_bat AS "runsBat", extra_runs AS "extraRuns", extra_type AS "extraType",
  wicket_type AS "wicketType", player_out AS "playerOut"`;

export async function ballsSince(matchId: string, since: number): Promise<Ball[]> {
  const { rows } = await pool.query(`SELECT ${columns} FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq`, [matchId, since]);
  return rows;
}

async function currentGame(matchId: string) {
  const match = (await pool.query('SELECT * FROM matches WHERE id=$1', [matchId])).rows[0];
  if (!match) return null;
  const balls: Ball[] = (
    await pool.query(`SELECT ${columns} FROM balls WHERE match_id=$1 AND game=$2 ORDER BY seq`, [matchId, match.game])
  ).rows;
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
      team: teams[i], ...summarize(balls), batters: batters(balls),
    })),
  };
}

async function deliver(matchId: string): Promise<Ball | null> {
  let state = await currentGame(matchId);
  if (!state) return null;
  if (state.innings === 2 && isInningsOver(state.second, state.target)) {
    await pool.query('UPDATE matches SET game = game + 1 WHERE id=$1', [matchId]);
    state = (await currentGame(matchId))!;
  }
  const d = bowl(state.innings, state.innings === 1 ? state.first : state.second);
  const { rows } = await pool.query(
    `INSERT INTO balls (match_id, seq, game, innings, over_no, ball_no, striker, bowler,
       runs_bat, extra_runs, extra_type, wicket_type, player_out)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM balls WHERE match_id=$1
     RETURNING ${columns}`,
    [matchId, state.match.game, d.innings, d.over, d.ball, d.striker, d.bowler,
      d.runsBat, d.extraRuns, d.extraType, d.wicketType, d.playerOut],
  );
  events.emit('ball', matchId, rows[0]);
  return rows[0];
}

// One delivery at a time, so the timer and the admin endpoint cannot collide.
let queue: Promise<unknown> = Promise.resolve();
export function nextDelivery(matchId: string) {
  const result = queue.then(() => deliver(matchId));
  queue = result.catch(() => {});
  return result;
}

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
