export type Delivery = {
  innings: number;
  over: number;
  ball: number;
  striker: string;
  bowler: string;
  runsBat: number;
  extraRuns: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  wicketType: string | null;
  playerOut: string | null;
};
export type Ball = Delivery & { seq: number; game: number; commentary?: string | null };

export const MAX_BALLS = 120;
export const SQUADS = [
  ['A. Kulkarni', 'R. Deshpande', 'S. Patil', 'V. Joshi', 'N. Shinde', 'K. Pawar', 'M. Jadhav', 'T. Gokhale', 'P. Bhosale', 'D. More', 'H. Kale'],
  ['J. Fernandes', 'I. Shaikh', 'R. Mehta', 'A. Naik', 'S. Iyer', 'Y. Sawant', 'F. Contractor', 'G. Rane', 'B. Dsouza', 'O. Parab', 'C. Merchant'],
];

const isLegal = (b: Delivery) => b.extraType !== 'wide' && b.extraType !== 'noball';

export function summarize(balls: Delivery[]) {
  const runs = balls.reduce((n, b) => n + b.runsBat + b.extraRuns, 0);
  const wickets = balls.filter((b) => b.wicketType).length;
  const legalBalls = balls.filter(isLegal).length;
  return {
    runs,
    wickets,
    legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0,
  };
}

export function batters(balls: Delivery[]) {
  const card = new Map<string, { name: string; runs: number; balls: number; fours: number; sixes: number; out: string | null }>();
  for (const b of balls) {
    const row = card.get(b.striker) ?? { name: b.striker, runs: 0, balls: 0, fours: 0, sixes: 0, out: null };
    row.runs += b.runsBat;
    if (b.extraType !== 'wide') row.balls += 1;
    if (b.runsBat === 4) row.fours += 1;
    if (b.runsBat === 6) row.sixes += 1;
    if (b.wicketType) row.out = b.wicketType;
    card.set(b.striker, row);
  }
  return [...card.values()];
}

export const isInningsOver = (balls: Delivery[], target: number | null) => {
  const s = summarize(balls);
  return s.legalBalls >= MAX_BALLS || s.wickets >= 10 || (target !== null && s.runs >= target);
};

// Works out who is on strike by replaying the innings.
function atCrease(balls: Delivery[]) {
  let striker = 0;
  let other = 1;
  let next = 2;
  let legal = 0;
  for (const b of balls) {
    const ran = b.runsBat + (b.extraType === 'bye' || b.extraType === 'legbye' ? b.extraRuns : 0);
    if (b.wicketType) striker = next++;
    else if (ran % 2 === 1) [striker, other] = [other, striker];
    if (isLegal(b) && ++legal % 6 === 0) [striker, other] = [other, striker];
  }
  return { striker, other };
}

export function bowl(innings: number, balls: Delivery[], random = Math.random): Delivery {
  const { legalBalls } = summarize(balls);
  const over = Math.floor(legalBalls / 6) + 1;
  const batting = SQUADS[innings - 1];
  const striker = batting[atCrease(balls).striker];
  const d: Delivery = {
    innings, over, ball: (legalBalls % 6) + 1, striker,
    bowler: SQUADS[2 - innings][6 + ((over - 1) % 5)],
    runsBat: 0, extraRuns: 0, extraType: null, wicketType: null, playerOut: null,
  };
  const r = random();
  if (r < 0.04) return { ...d, extraType: 'wide', extraRuns: 1 };
  if (r < 0.05) return { ...d, extraType: 'noball', extraRuns: 1 };
  if (r < 0.07) return { ...d, extraType: 'legbye', extraRuns: 1 };
  if (r < 0.12) {
    const kinds = ['bowled', 'caught', 'lbw'];
    return { ...d, wicketType: kinds[Math.floor(random() * kinds.length)], playerOut: striker };
  }
  const x = random();
  const runsBat = x < 0.35 ? 0 : x < 0.7 ? 1 : x < 0.8 ? 2 : x < 0.81 ? 3 : x < 0.94 ? 4 : 6;
  return { ...d, runsBat };
}

// The two batters in now, striker first, and the bowler of the latest delivery.
export function crease(innings: number, balls: Delivery[]) {
  const { striker, other } = atCrease(balls);
  const card = batters(balls);
  const name = balls.at(-1)?.bowler ?? SQUADS[2 - innings][6];
  const spell = balls.filter((b) => b.bowler === name);
  const legal = spell.filter(isLegal).length;
  return {
    batters: [striker, other].map((i) => SQUADS[innings - 1][i]).filter(Boolean).map((n, i) => {
      const row = card.find((r) => r.name === n);
      return { name: n, runs: row?.runs ?? 0, balls: row?.balls ?? 0, striker: i === 0 };
    }),
    bowler: {
      name,
      overs: `${Math.floor(legal / 6)}.${legal % 6}`,
      runs: spell.reduce((t, b) => t + b.runsBat + (isLegal(b) ? 0 : b.extraRuns), 0),
      wickets: spell.filter((b) => b.wicketType).length,
    },
  };
}
