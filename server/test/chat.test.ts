import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { app } from '../src/app.js';
import { initDb, pool } from '../src/db.js';

const id = 'test-chat';
const cleanUp = async () => {
  await pool.query('DELETE FROM chat_messages WHERE match_id=$1', [id]);
  await pool.query('DELETE FROM matches WHERE id=$1', [id]);
};

delete process.env.GEMINI_API_KEY;
  
test('chat blocks abuse and limits each fan to 5 messages in 10 seconds', async () => {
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
    const user = { email: `chat${Date.now()}@example.com`, password: 'password123', name: 'Chatter' };
    const { token } = (await (await post('/auth/signup', user)).json()) as { token: string };
    const say = async (text: string) => (await post(`/matches/${id}/chat`, { text }, token)).status;
    assert.equal(await say('you are a chutiya'), 422);
    for (let i = 0; i < 4; i++) assert.equal(await say('What a shot!'), 201);
    assert.equal(await say('One more'), 429);
  } finally {
    server.close();
    await cleanUp();
    await pool.end();
  }
});
