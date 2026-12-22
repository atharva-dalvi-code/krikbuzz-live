import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { app } from '../src/app.js';
import { initDb, pool } from '../src/db.js';

test('health, signup, login and role checks', async () => {
  await initDb();
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  const post = (path: string, body: object, token = '') =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  try {
    assert.deepEqual(await (await fetch(`${base}/health`)).json(), { status: 'ok' });
    const user = { email: `fan${Date.now()}@example.com`, password: 'password123', name: 'Fan' };
    const signup = await post('/auth/signup', { ...user, role: 'admin' });
    assert.equal(signup.status, 201);
    assert.equal((await post('/auth/signup', user)).status, 409);
    const { token, user: saved } = (await (await post('/auth/login', user)).json()) as any;
    assert.equal(saved.role, 'fan');
    assert.equal((await post('/matches/demo/simulate', {})).status, 401);
    assert.equal((await post('/matches/demo/simulate', {}, token)).status, 403);
  } finally {
    server.close();
    await pool.end();
  }
});
