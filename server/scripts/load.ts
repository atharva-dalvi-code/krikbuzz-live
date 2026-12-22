import { WebSocket } from 'ws';

const base = (process.argv[2] ?? 'http://localhost:4000').replace(/\/$/, '');
const { lastSeq: start } = (await (await fetch(`${base}/api/matches/demo`)).json()) as { lastSeq: number };
const url = (since: number) => `${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`;
const arrivals = new Map<number, number[]>();

const clients = Array.from({ length: 50 }, () => {
  const client = { seqs: [] as number[], socket: null as unknown as WebSocket };
  return client;
});
const connect = (client: (typeof clients)[number], since: number) => {
  client.socket = new WebSocket(url(since));
  client.socket.on('error', (err) => console.error(err.message));
  client.socket.on('message', (data) => {
    const { type, seq } = JSON.parse(String(data));
    if (type !== 'ball') return;
    client.seqs.push(seq);
    if (client !== clients[0]) arrivals.set(seq, [...(arrivals.get(seq) ?? []), Date.now()]);
  });
};
clients.forEach((c) => connect(c, start));

// Client 0 drops after 5 s and returns after 6 s with its last seq.
const dropped = clients[0];
setTimeout(() => dropped.socket.terminate(), 5_000);
setTimeout(() => connect(dropped, dropped.seqs.at(-1) ?? start), 11_000);

setTimeout(() => {
  clients.forEach((c) => c.socket.terminate());
  const gaps = clients.filter((c) => !c.seqs.length || c.seqs.some((s, i) => s !== start + i + 1)).length;
  // The reconnecting client and the first ball are left out of the timing.
  const spreads = [...arrivals]
    .filter(([seq, t]) => seq > start + 1 && t.length === 49)
    .map(([, t]) => Math.max(...t) - Math.min(...t));
  console.log(`balls: ${arrivals.size}`);
  console.log(`clients with gaps, duplicates or nothing: ${gaps}`);
  console.log(`worst spread between first and last client: ${spreads.length ? Math.max(...spreads) : 'n/a'} ms`);
  process.exit(gaps ? 1 : 0);
}, 20_000);
