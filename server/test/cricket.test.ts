import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bowl, isInningsOver, summarize, type Delivery } from '../src/cricket.js';

const dot: Delivery = {
  innings: 1, over: 1, ball: 1, striker: 'A. Kulkarni', bowler: 'F. Contractor',
  runsBat: 0, extraRuns: 0, extraType: null, wicketType: null, playerOut: null,
};

test('wides and no-balls add runs but not balls', () => {
  const s = summarize([{ ...dot, runsBat: 4 }, { ...dot, extraType: 'wide', extraRuns: 1 }, { ...dot, extraType: 'noball', extraRuns: 1 }]);
  assert.deepEqual([s.runs, s.legalBalls, s.overs, s.runRate], [6, 1, '0.1', 36]);
});

test('strike changes at the end of an over', () => {
  assert.equal(bowl(1, Array(6).fill(dot), () => 0.5).striker, 'R. Deshpande');
});

test('an innings ends on overs, wickets or target', () => {
  assert.equal(isInningsOver(Array(120).fill(dot), null), true);
  assert.equal(isInningsOver(Array(10).fill({ ...dot, wicketType: 'bowled' }), null), true);
  assert.equal(isInningsOver([{ ...dot, runsBat: 6 }], 5), true);
  assert.equal(isInningsOver([dot], 5), false);
});
