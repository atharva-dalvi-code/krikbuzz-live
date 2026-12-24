import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { app } from '../src/app.js';
import { REFUSAL } from '../src/ask.js';
import { initDb, pool } from '../src/db.js';

delete process.env.GEMINI_API_KEY;
const id = 'test-contract';
const cleanUp = async () => {
  await pool.query('DELETE FROM balls WHERE match_id=$1', [id]);
  await pool.query('DELETE FROM matches WHERE id=$1', [id]);
};

test('matches, simulate, replay, ask and login limit', async () => {
  await initDb();
  await cleanUp();
  await pool.query("INSERT INTO matches (id,team_a,team_b) VALUES ($1,'A','B')", [id]);
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  let token = '';
  const post = (path: string, body: object) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  const get = async (path: string) => (await (await fetch(base + path)).json()) as any;
  try {
    const user = { email: `admin${Date.now()}@example.com`, password: 'password123', name: 'Tester' };
    token = ((await (await post('/auth/signup', user)).json()) as any).token;
    await pool.query("UPDATE users SET role='admin' WHERE email=$1", [user.email]);

    assert.ok((await get('/matches')).matches.some((m: any) => m.id === id));
    for (let i = 0; i < 3; i++) assert.equal((await post(`/matches/${id}/simulate`, {})).status, 201);
    assert.deepEqual((await get(`/matches/${id}/balls?since=1`)).balls.map((b: any) => b.seq), [2, 3]);
    assert.equal((await fetch(`${base}/matches/${id}/balls?since=-1`)).status, 400);

    const ask = async (question: string) => ((await (await post(`/matches/${id}/ask`, { question })).json()) as any).answer;
    assert.match(await ask('Who is the top scorer?'), /scorer|scored/i);
    assert.equal(await ask('Who will win?'), REFUSAL);

    const wrong = () => post('/auth/login', { email: user.email, password: 'wrong-password' });
    for (let i = 0; i < 10; i++) assert.equal((await wrong()).status, 401);
    assert.equal((await wrong()).status, 429);
  } finally {
    server.close();
    await cleanUp();
    await pool.end();
  }
});
