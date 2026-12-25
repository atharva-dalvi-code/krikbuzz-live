import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ball } from '../src/cricket.js';
import { facts, isGrounded } from '../src/summary.js';

const ball: Ball = {
  seq: 1, game: 1, innings: 1, over: 1, ball: 1, striker: 'A. Kulkarni', bowler: 'F. Contractor',
  runsBat: 4, extraRuns: 0, extraType: null, wicketType: null, playerOut: null,
};

test('summary has three calculated highlights and rejects invented numbers', () => {
  const { headline, highlights } = facts('A', [ball], null);
  assert.equal(highlights.length, 3);
  assert.match(highlights[0], /A\. Kulkarni top scored with 4 runs/);
  assert.equal(isGrounded('A made 4 without loss.', headline), true);
  assert.equal(isGrounded('A smashed 50!', headline), false);
});
