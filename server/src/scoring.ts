import { isInningsOver, MAX_BALLS, type Ball } from './cricket.js';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const bucketFor = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

export function pointsFor(pick: Bucket, runs: number) {
  const distance = Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(bucketFor(runs)));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export function openOver(game: number, innings: number, balls: Ball[], target: number | null) {
  const started = balls.at(-1)?.over ?? 0;
  if (!isInningsOver(balls, target) && started < MAX_BALLS / 6) return { game, innings, over: started + 1 };
  return innings === 1 ? { game, innings: 2, over: 1 } : { game: game + 1, innings: 1, over: 1 };
}
