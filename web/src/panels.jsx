import { useEffect, useState } from 'react';
import { api, MATCH } from './api.js';

// Runs a request, showing its error and ending the session if the token has expired.
function useAction(signOut) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (task) => {
    setBusy(true);
    setNote('');
    try { await task(); } catch (e) {
      setNote(e.message);
      if (e.status === 401) signOut?.();
    }
    setBusy(false);
  };
  return { note, setNote, busy, run };
}

const mark = (b) => (b.wicketType ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runsBat + b.extraRuns);

export function Feed({ balls }) {
  if (!balls.length) return <p>Waiting for the next ball…</p>;
  return (
    <ul>
      {balls.map((b) => (
        <li key={b.seq}>
          <b>{b.over - 1}.{b.ball}</b> <span className="chip">{mark(b)}</span>{' '}
          {b.commentary ?? `${b.bowler} to ${b.striker}`}
        </li>
      ))}
    </ul>
  );
}

export function Scorecard({ card }) {
  if (!card) return <p>Loading…</p>;
  return card.innings.map((i) => (
    <table key={i.team}>
      <caption>{i.team} {i.runs}/{i.wickets} ({i.overs})</caption>
      <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr></thead>
      <tbody>
        {i.batters.map((p) => (
          <tr key={p.name}><th scope="row">{p.name} <small>{p.out ?? 'not out'}</small></th><td>{p.runs}</td><td>{p.balls}</td><td>{p.fours}</td><td>{p.sixes}</td></tr>
        ))}
      </tbody>
    </table>
  ));
}

export function Auth({ onDone }) {
  const [signup, setSignup] = useState(false);
  const { note, busy, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    run(async () => onDone(await api(`/api/auth/${signup ? 'signup' : 'login'}`, { body })));
  };
  return (
    <form onSubmit={submit}>
      <h2>{signup ? 'Create an account' : 'Log in to join in'}</h2>
      {signup && <label>Name<input name="name" required maxLength="40" /></label>}
      <label>Email<input name="email" type="email" required /></label>
      <label>Password<input name="password" type="password" required minLength="8" /></label>
      {note && <p role="alert">{note}</p>}
      <button disabled={busy}>{signup ? 'Sign up' : 'Log in'}</button>
      <button type="button" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'New here? Sign up'}</button>
    </form>
  );
}

export function Predict({ token, signOut, tick }) {
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const { note, setNote, busy, run } = useAction(signOut);
  const load = () => run(async () => {
    setData(await api(`${MATCH}/predictions`, { token }));
    setBoard((await api(`${MATCH}/leaderboard`)).leaderboard);
  });
  // Refreshes as each ball arrives, keeping any message on screen.
  useEffect(() => {
    api(`${MATCH}/predictions`, { token }).then(setData).catch((e) => e.status === 401 && signOut());
    api(`${MATCH}/leaderboard`).then((d) => setBoard(d.leaderboard)).catch(() => {});
  }, [tick]);
  if (!data) return <><p>{note || 'Loading…'}</p><button onClick={load}>Retry</button></>;
  const { open, mine } = data;
  const picked = mine.find((p) => p.game === open.game && p.innings === open.innings && p.over === open.over);
  const pick = (bucket) => run(async () => {
    await api(`${MATCH}/predictions`, { token, body: { innings: open.innings, over: open.over, bucket } });
    await load();
    setNote(`Saved ${bucket} for over ${open.over}`);
  });
  return (
    <section>
      <h2>Runs in over {open.over}, innings {open.innings}?</h2>
      {['0-5', '6-10', '11+'].map((b) => <button key={b} disabled={busy || !!picked} aria-pressed={picked?.bucket === b} onClick={() => pick(b)}>{b}</button>)}
      <p role="status">{note || (picked && `Your pick: ${picked.bucket}`)}</p>
      <h2>Leaderboard</h2>
      {board.length ? <ol>{board.map((r) => <li key={r.userId}>{r.name}: {r.points} points</li>)}</ol> : <p>No predictions yet.</p>}
    </section>
  );
}

export function Chat({ token, signOut, messages }) {
  const [text, setText] = useState('');
  const { note, busy, run } = useAction(signOut);
  const send = (e) => {
    e.preventDefault();
    run(async () => { await api(`${MATCH}/chat`, { token, body: { text } }); setText(''); });
  };
  return (
    <section>
      {messages.length ? <ul className="chat" aria-live="polite">{[...messages].reverse().map((m) => <li key={m.id}><b>{m.name}</b> {m.text}</li>)}</ul> : <p>No messages yet. Say hello.</p>}
      <form onSubmit={send}>
        <label>Message<input value={text} onChange={(e) => setText(e.target.value)} required maxLength="300" /></label>
        {note && <p role="alert">{note}</p>}
        <button disabled={busy}>Send</button>
      </form>
    </section>
  );
}

export function Ask({ token, signOut }) {
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState('');
  const { note, busy, run } = useAction(signOut);
  const ask = (e) => {
    e.preventDefault();
    run(async () => setReply((await api(`${MATCH}/ask`, { token, body: { question } })).answer));
  };
  return (
    <form onSubmit={ask}>
      <label>Ask the match<input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Who is the top scorer?" required maxLength="200" /></label>
      <button disabled={busy}>{busy ? 'Checking…' : 'Ask'}</button>
      <p role="status">{note || reply}</p>
    </form>
  );
}
