import { useEffect, useRef, useState } from 'react';
import { useLive } from './api.js';
import { Feed, Hero } from './Live.jsx';
import { Ask, Auth, Chat, Predict, Scorecard } from './panels.jsx';

const TABS = ['Live', 'Scorecard', 'Predict', 'Chat', 'Ask'];
const saved = () => { try { return JSON.parse(localStorage.getItem('session')); } catch { return null; } };

export default function App() {
  const { card, balls, chat, online, error } = useLive();
  const [tab, setTab] = useState('Live');
  const [session, setSession] = useState(saved);
  const [compact, setCompact] = useState(false);
  const hero = useRef(null);
  const signIn = (s) => {
    setSession(s);
    if (s) localStorage.setItem('session', JSON.stringify(s));
    else localStorage.removeItem('session');
  };

  // Once the scoreboard leaves the screen, the score moves to the header.
  useEffect(() => {
    const onScroll = () => setCompact((hero.current?.getBoundingClientRect().bottom ?? 0) < 120);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [tab, card]);
  useEffect(() => window.scrollTo(0, 0), [tab]);

  const innings = card?.innings.at(-1);
  const needsLogin = ['Predict', 'Chat', 'Ask'].includes(tab) && !session;
  const props = { token: session?.token, signOut: () => signIn(null) };

  return (
    <>
      <header>
        <h1>Krikbuzz Live</h1>
        {compact && innings && <b className="mini">{innings.runs}/{innings.wickets} ({innings.overs})</b>}
        <span role="status" className={`status ${online ? 'on' : ''}`}>{online ? 'Live' : 'Reconnecting…'}</span>
        {session && <button onClick={props.signOut}>Log out</button>}
      </header>
      <main>
        {error && <p role="alert">{error}. Retrying…</p>}
        {!card ? <div className="hero skeleton">Loading match…</div> :
          tab === 'Live' && <Hero card={card} balls={balls} latest={balls[0]} heroRef={hero} />}
        <div className="panel" key={tab}>
          {needsLogin ? <Auth onDone={signIn} /> :
            tab === 'Live' ? <Feed balls={balls} /> :
            tab === 'Scorecard' ? <Scorecard card={card} /> :
            tab === 'Predict' ? <Predict {...props} tick={balls[0]?.seq} /> :
            tab === 'Chat' ? <Chat {...props} messages={chat} /> : <Ask {...props} />}
        </div>
      </main>
      <nav aria-label="Match sections">
        {TABS.map((t) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
    </>
  );
}
