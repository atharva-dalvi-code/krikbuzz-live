import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from './auth.js';
import { retryAfter } from './chat.js';
import { batters, SQUADS, summarize, type Ball } from './cricket.js';
import { currentGame } from './engine.js';
import { gemini } from './gemini.js';

const INTENTS = ['score', 'run_rate', 'target', 'last_over', 'top_scorer', 'top_wickets', 'player', 'unsupported'] as const;
type Query = { intent: (typeof INTENTS)[number]; player?: string; innings?: number };
export const REFUSAL = "I can't answer that from this match's data. Ask about the score, run rate, target, last over, top scorer, wickets or a player.";

const instructions = `Classify a question about the cricket match being played now. Never answer it.
Intents: score, run_rate (current), target (runs needed to win), last_over, top_scorer, top_wickets (bowler with most wickets),
player (one named player's figures), unsupported.
Use unsupported for anything else: opinions, forecasts, other matches, history, or any extra condition
(powerplay, a particular over, against a bowler, strike rate, economy).
innings is 1 or 2 only if the question names it, otherwise 0.`;
const schema = {
  type: 'OBJECT',
  properties: { intent: { type: 'STRING', enum: [...INTENTS] }, player: { type: 'STRING' }, innings: { type: 'INTEGER' } },
  required: ['intent'],
};

// // Used when Gemini is unavailable: only complete, common phrasings are accepted.
// const PATTERNS: [Query['intent'], RegExp][] = [
//   ['score', /^(what('s| is) the )?score$/],
//   ['run_rate', /^(what('s| is) the )?(current )?run rate$/],
//   ['target', /^(what('s| is) the )?target$/],
//   ['last_over', /^what happened (in )?(the )?last over$/],
//   ['top_scorer', /^(who('s| is) the )?(top|highest) (run )?scorer$/],
//   ['top_scorer', /^(who|which (batter|batsman)) (has |has scored |scored )(the )?most runs$/],
//   ['top_wickets', /^(who|which bowler) (has |has taken |took )(the )?most wickets$/],
//   ['top_wickets', /^(who('s| is) the )?(top|leading|highest) wicket.?taker$/],
// ];

// function simple(question: string): Query {
//   const q = question.toLowerCase().replace(/’/g, "'").replace(/[?.!]/g, '').trim();
//   return { intent: PATTERNS.find(([, pattern]) => pattern.test(q))?.[0] ?? 'unsupported' };
// }

// async function understand(question: string): Promise<Query> {
//   try {
//     const out = await gemini(instructions, question, schema, 4000);
//     return out === 'blocked' ? { intent: 'unsupported' } : out;
//   } catch (err) {
//     console.error('Ask unavailable:', (err as Error).message);
//     return simple(question);
//   }
// }

// Common questions are matched directly. Only complete phrasings are accepted.
const PATTERNS: [Query['intent'], RegExp][] = [
  ['score', /^(what('s| is) the )?score$/],
  ['run_rate', /^(what('s| is) the )?(current )?run rate$/],
  ['target', /^(what('s| is) the )?target$/],
  ['last_over', /^what happened (in )?(the )?last over$/],
  ['top_scorer', /^(who('s| is) the )?(top|highest) (run )?scorer$/],
  ['top_scorer', /^(who|which (batter|batsman)) (has |has scored |scored )(the )?most runs$/],
  ['top_wickets', /^(who|which bowler) (has |has taken |took )(the )?most wickets$/],
  ['top_wickets', /^(who('s| is) the )?(top|leading|highest) wicket.?taker$/],
];

function simple(question: string): Query {
  const q = question.toLowerCase().replace(/’/g, "'").replace(/[?.!]/g, '').trim();
  return { intent: PATTERNS.find(([, pattern]) => pattern.test(q))?.[0] ?? 'unsupported' };
}

async function understand(question: string): Promise<Query> {
  const direct = simple(question);
  if (direct.intent !== 'unsupported') return direct;
  try {
    const out = await gemini(instructions, question, schema, 4000);
    console.log('Ask classified as', JSON.stringify(out));
    return out === 'blocked' ? direct : out;
  } catch (err) {
    console.error('Ask unavailable:', (err as Error).message);
    return direct;
  }
}

function bowling(balls: Ball[]) {
  const card = new Map<string, { wickets: number; runs: number }>();
  for (const b of balls) {
    const row = card.get(b.bowler) ?? { wickets: 0, runs: 0 };
    if (b.wicketType) row.wickets++;
    row.runs += b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extraRuns : 0);
    card.set(b.bowler, row);
  }
  return card;
}

function best(rows: [string, number][]) {
  const max = Math.max(0, ...rows.map(([, v]) => v));
  return { max, names: rows.filter(([, v]) => v === max).map(([n]) => n).join(' and ') };
}

export function answer(q: Query, first: Ball[], second: Ball[], target: number | null, teams: string[]): string {
  const asked = q.innings === 1 || q.innings === 2 ? q.innings : 0;
  const innings = asked || (second.length ? 2 : 1);
  const current = innings === 1 ? first : second;
  const all = asked ? current : [...first, ...second];
  if (!all.length) return 'No deliveries have been bowled there yet.';
  const s = summarize(current);
  const team = teams[innings - 1];

  if (q.intent === 'score') return `${team} are ${s.runs}/${s.wickets} after ${s.overs} overs.`;
  if (q.intent === 'run_rate') return `${team}'s run rate is ${s.runRate}.`;
  if (q.intent === 'target') {
    if (target === null) return 'There is no target until the first innings ends.';
    const need = target - summarize(second).runs;
    return need > 0 ? `${teams[1]} need ${need} more runs to reach ${target}.` : `${teams[1]} have reached the target of ${target}.`;
  }
  if (q.intent === 'last_over') {
    const over = current.filter((b) => b.over === current.at(-1)?.over);
    if (!over.length) return 'No deliveries have been bowled there yet.';
    const o = summarize(over);
    return `Over ${over[0].over} ${o.legalBalls < 6 ? 'so far has' : 'had'} ${o.runs} runs and ${o.wickets} wickets.`;
  }
  if (q.intent === 'top_scorer') {
    const { max, names } = best(batters(all).map((b) => [b.name, b.runs]));
    return max ? `Top scorer: ${names} with ${max} runs.` : 'No batter has scored yet.';
  }
  if (q.intent === 'top_wickets') {
    const { max, names } = best([...bowling(all)].map(([n, r]) => [n, r.wickets]));
    return max ? `Most wickets: ${names} with ${max}.` : 'No wickets have fallen yet.';
  }
  if (q.intent === 'player' && q.player) {
    const wanted = q.player.toLowerCase();
    const found = SQUADS.flat().filter((n) => n.toLowerCase() === wanted || n.toLowerCase().split(' ')[1] === wanted);
    if (found.length !== 1) return REFUSAL;
    const name = found[0];
    const bat = batters(all).find((b) => b.name === name);
    const bowl = bowling(all).get(name);
    const parts = [
      bat && `${bat.runs} runs from ${bat.balls} balls${bat.out ? ' (out)' : ''}`,
      bowl && `${bowl.wickets} wickets for ${bowl.runs} runs`,
    ].filter(Boolean);
    return parts.length ? `${name}: ${parts.join('; ')}.` : `${name} has not batted or bowled yet.`;
  }
  return REFUSAL;
}

export const askRouter = Router({ mergeParams: true });

askRouter.post('/', requireAuth, async (req: any, res) => {
  const body = z.object({ question: z.string().trim().min(1).max(200) }).safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Ask a question of up to 200 characters' });
  // A negative key keeps this limit separate from the chat limit.
  const wait = retryAfter(-res.locals.user.id);
  if (wait) return void res.set('Retry-After', String(wait)).status(429).json({ error: `Too fast. Try again in ${wait}s` });
  const state = await currentGame(String(req.params.id));
  if (!state) return void res.status(404).json({ error: 'Match not found' });
  const query = await understand(body.data.question);
  const { first, second, target, match } = state;
  res.json({ answer: answer(query, first, second, target, [match.team_a, match.team_b]) });
});
