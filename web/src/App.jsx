import { useState } from 'react';
import { useLive } from './api.js';
import { Ask, Auth, Chat, Feed, Predict, Scorecard } from './panels.jsx';

const TABS = ['Live', 'Scorecard', 'Predict', 'Chat', 'Ask'];
const saved = () => { try { return JSON.parse(localStorage.getItem('session')); } catch { return null; } };

export default function App() {
  const { card, balls, chat, online, error } = useLive();
  const [tab, setTab] = useState('Live');
  const [session, setSession] = useState(saved);
  const signIn = (s) => {
    setSession(s);
    if (s) localStorage.setItem('session', JSON.stringify(s));
    else localStorage.removeItem('session');
  };
  const innings = card?.innings.at(-1);
  const needsLogin = ['Predict', 'Chat', 'Ask'].includes(tab) && !session;
  const props = { token: session?.token, signOut: () => signIn(null) };

  return (
    <main>
      <header>
        <h1>Krikbuzz Live</h1>
        <span role="status">{online ? '● Live' : 'Reconnecting…'}</span>
        {session && <button onClick={props.signOut}>Log out</button>}
      </header>
      {error && <p role="alert">{error}. Retrying…</p>}
      {!card ? <p>Loading match…</p> : (
        <section className="score" aria-live="polite" aria-atomic="true">
          <p>{card.teams.join(' v ')}</p>
          <strong>{innings.team} {innings.runs}/{innings.wickets}</strong>
          <p>{innings.overs} overs · Run rate {innings.runRate}{card.target && ` · Target ${card.target}`}</p>
        </section>
      )}
      <nav aria-label="Match sections">
        {TABS.map((t) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      {needsLogin ? <Auth onDone={signIn} /> :
        tab === 'Live' ? <Feed balls={balls} /> :
        tab === 'Scorecard' ? <Scorecard card={card} /> :
        tab === 'Predict' ? <Predict {...props} tick={balls[0]?.seq} /> :
        tab === 'Chat' ? <Chat {...props} messages={chat} /> : <Ask {...props} />}
    </main>
  );
}
