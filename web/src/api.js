import { useEffect, useState } from 'react';

export const MATCH = '/api/matches/demo';

export async function api(path, { token, body } = {}) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong'), { status: res.status });
  return data;
}

// Keeps one socket open and resumes from the last ball seen after a drop.
export function useLive() {
  const [card, setCard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let socket, timer, last = null, stopped = false;
    const refresh = () => api(MATCH).then((c) => { setCard(c); setError(''); return c; })
      .catch((e) => setError(e.message));

    const connect = async () => {
      const c = await refresh();
      if (stopped) return;
      if (!c) return void (timer = setTimeout(connect, 3000));
      last ??= Math.max(0, c.lastSeq - 24);
      socket = new WebSocket(`${location.origin.replace('http', 'ws')}/ws?matchId=demo&since=${last}`);
      socket.onopen = () => {
        setOnline(true);
        api(`${MATCH}/chat`).then((d) => setChat(d.messages)).catch(() => {});
      };
      socket.onmessage = (event) => {
        const m = JSON.parse(event.data);
        if (m.type === 'ball') {
          last = m.seq;
          const delivery = { ...m, replay: m.seq <= c.lastSeq };
          setBalls((list) => [delivery, ...list].slice(0, 40));
        } else if (m.type === 'score') {
          setCard(m);
        } else if (m.type === 'commentary') {
          setBalls((list) => list.map((b) => (b.seq === m.ballSeq ? { ...b, commentary: m.text } : b)));
        } else if (m.type === 'chat') {
          setChat((list) => [...list, m].slice(-50));
        }
      };
      socket.onclose = () => {
        setOnline(false);
        if (!stopped) timer = setTimeout(connect, 1500);
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(timer); socket?.close(); };
  }, []);

  return { card, balls, chat, online, error };
}
