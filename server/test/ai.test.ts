import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, REFUSAL } from '../src/ask.js';
import { isGrounded } from '../src/commentary.js';
import type { Ball } from '../src/cricket.js';

const ball: Ball = {
  seq: 1, game: 1, innings: 1, over: 1, ball: 1, striker: 'A. Kulkarni', bowler: 'F. Contractor',
  runsBat: 4, extraRuns: 0, extraType: null, wicketType: null, playerOut: null,
};

test('answers come from the deliveries, and unsupported questions are refused', () => {
  assert.equal(answer({ intent: 'top_scorer' }, [ball], [], null, ['A', 'B']), 'Top scorer: A. Kulkarni with 4 runs.');
  assert.equal(answer({ intent: 'unsupported' }, [ball], [], null, ['A', 'B']), REFUSAL);
  assert.equal(answer({ intent: 'player', player: 'Kohli' }, [ball], [], null, ['A', 'B']), REFUSAL);
});

test('commentary with invented facts is rejected', () => {
  assert.equal(isGrounded('Kulkarni drives it for 4!', ball), true);
  assert.equal(isGrounded('That brings up his 50!', ball), false);
  assert.equal(isGrounded('Caught at slip!', ball), false);
});
