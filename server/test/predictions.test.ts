import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { app } from '../src/app.js';
import { summarize } from '../src/cricket.js';
import { initDb, pool } from '../src/db.js';
import { ballsSince, nextDelivery } from '../src/engine.js';
import { pointsFor } from '../src/scoring.js';

const id = 'test-pred';
const cleanUp = async () => {
  for (const table of ['predictions', 'balls']) await pool.query(`DELETE FROM ${table} WHERE match_id=$1`, [id]);
  await pool.query('DELETE FROM matches WHERE id=$1', [id]);
};

test('points', () => {
  assert.deepEqual([pointsFor('0-5', 5), pointsFor('0-5', 6), pointsFor('0-5', 11), pointsFor('11+', 8)], [10, 3, 0, 3]);
});

test('one pick per over, locked at the first ball, scored after the over', async () => {
  await initDb();
  await cleanUp();
  await pool.query("INSERT INTO matches (id,team_a,team_b) VALUES ($1,'A','B')", [id]);
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  const post = (path: string, body: object, token = '') =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  try {
    const user = { email: `pred${Date.now()}@example.com`, password: 'password123', name: 'Picker' };
    const { token } = (await (await post('/auth/signup', user)).json()) as { token: string };
    const predict = () => post(`/matches/${id}/predictions`, { innings: 1, over: 1, bucket: '6-10' }, token);
    assert.equal((await predict()).status, 201);
    assert.equal((await predict()).status, 409);
    await nextDelivery(id);
    assert.equal((await predict()).status, 409);
    while (summarize(await ballsSince(id, 0)).legalBalls < 6) await nextDelivery(id);
    const { runs } = summarize(await ballsSince(id, 0));
    const { leaderboard } = (await (await fetch(`${base}/matches/${id}/leaderboard`)).json()) as any;
    assert.equal(leaderboard[0].points, pointsFor('6-10', runs));
  } finally {
    server.close();
    await cleanUp();
    await pool.end();
  }
});
