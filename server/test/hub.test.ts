import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { app } from '../src/app.js';
import { initDb, pool } from '../src/db.js';
import { nextDelivery } from '../src/engine.js';
import { attachHub } from '../src/hub.js';

const id = 'test-hub';
const cleanUp = async () => {
  await pool.query('DELETE FROM balls WHERE match_id=$1', [id]);
  await pool.query('DELETE FROM matches WHERE id=$1', [id]);
};

test('a reconnecting client gets missed balls, then live ones, in order', async () => {
  await initDb();
  await cleanUp();
  await pool.query("INSERT INTO matches (id,team_a,team_b) VALUES ($1,'A','B')", [id]);
  for (let i = 0; i < 3; i++) await nextDelivery(id);
  const server = app.listen(0);
  const wss = attachHub(server);
  const { port } = server.address() as AddressInfo;
  const socket = new WebSocket(`ws://localhost:${port}/ws?matchId=${id}&since=1`);
  const seqs: number[] = [];
  socket.on('message', (data) => {
    const message = JSON.parse(String(data));
    if (message.type === 'ball') seqs.push(message.seq);
  });
  const until = async (n: number) => { while (seqs.length < n) await once(socket, 'message'); };
  try {
    await until(2);
    await nextDelivery(id);
    await until(3);
    assert.deepEqual(seqs, [2, 3, 4]);
  } finally {
    socket.terminate();
    wss.close();
    server.close();
    await cleanUp();
    await pool.end();
  }
});
