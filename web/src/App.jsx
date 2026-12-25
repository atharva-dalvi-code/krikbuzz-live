import { useEffect, useState } from 'react';
import { useLive } from './api.js';
import AskBot from './AskBot.jsx';
import { Feed } from './Live.jsx';
import ScoreCard from './ScoreCard.jsx';
import Summary from './Summary.jsx';
import { Auth, Chat, Predict, Scorecard } from './panels.jsx';

const TABS = ['Live', 'Scorecard', 'Predict', 'Chat'];
const saved = () => { try { return JSON.parse(localStorage.getItem('session')); } catch { return null; } };

export default function App() {
  const { card, balls, chat, online, error } = useLive();
  const [tab, setTab] = useState('Live');
  const [session, setSession] = useState(saved);
  const [compact, setCompact] = useState(false);
  const signIn = (s) => {
    setSession(s);
    if (s) localStorage.setItem('session', JSON.stringify(s));
    else localStorage.removeItem('session');
  };

  // Once the card has scrolled away, the score moves to the header.
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 260);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  const innings = card?.innings.at(-1);
  const needsLogin = ['Predict', 'Chat'].includes(tab) && !session;
  const props = { token: session?.token, signOut: () => signIn(null) };

  return (
    <>
      <header>
        <h1>
          <svg width="25" height="25" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="11" fill="white" />
            <path d="M2 17Q9 8 20 5M4 20Q11 11 22 8" fill="none" stroke="black" strokeWidth="1.6" />
          </svg>
          Krikbuzz Live
        </h1>
        {compact && innings && <b className="mini">{innings.runs}/{innings.wickets} ({innings.overs})</b>}
        <span role="status" className={`status ${online ? 'on' : ''}`}>{online ? 'Live' : 'Reconnecting…'}</span>
        {session && <button onClick={props.signOut}>Log out</button>}
      </header>
      <main>
        {tab === 'Live' && <ScoreCard card={card} balls={balls} online={online} error={error} />}
        <div className="panel" key={tab}>
          {needsLogin ? <Auth onDone={signIn} /> :
            tab === 'Live' ? <><Summary tick={balls[0] && `${balls[0].game}-${balls[0].innings}-${balls[0].over}`} /><Feed balls={balls} /></> :
            tab === 'Scorecard' ? <Scorecard card={card} /> :
            tab === 'Predict' ? <Predict {...props} tick={balls[0] && `${balls[0].game}-${balls[0].innings}-${balls[0].over}`} /> :
            <Chat {...props} messages={chat} />}
        </div>
      </main>
      <nav aria-label="Match sections">
        {TABS.map((t) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      <AskBot token={session?.token} signIn={signIn} />
    </>
  );
}
