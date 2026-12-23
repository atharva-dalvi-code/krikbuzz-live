import { useEffect, useRef, useState } from 'react';

const mark = (b) => (b.wicketType ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runsBat + b.extraRuns);
const kind = (b) => (b.wicketType ? 'wicket' : b.runsBat === 4 || b.runsBat === 6 ? 'boundary' : '');
const shout = (b) => (b.wicketType ? 'Wicket!' : b.runsBat === 6 ? 'Six!' : b.runsBat === 4 ? 'Four!' : '');

export function Hero({ card, latest, balls, heroRef }) {
  const innings = card.innings.at(-1);
  const over = balls.filter((b) => latest && b.over === latest.over && b.innings === latest.innings && b.game === latest.game).reverse();
  const score = `${innings.runs}/${innings.wickets}`;
  const detail = `${innings.overs} overs, run rate ${innings.runRate}`;

  // --p runs from 0 to 1 while the stage is pinned, and drives the whole transition.
  useEffect(() => {
    const stage = heroRef.current;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const travel = stage.offsetHeight - stage.firstElementChild.offsetHeight;
        const moved = 57 - stage.getBoundingClientRect().top;
        stage.style.setProperty('--p', travel > 0 ? Math.min(1, Math.max(0, moved / travel)) : 0);
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <section className="stage" ref={heroRef} aria-label="Scoreboard">
      <div className="hero">
        <div className="intro">
          <p className="teams">{card.teams.join(' v ')}</p>
          <p className="team">{innings.team}</p>
          <p className="runs">{score}</p>
          <p className="meta">{detail}</p>
        </div>
        {innings.crease && (
          <dl className="crease">
            {innings.crease.batters.map((p) => (
              <div key={p.name}><dt>{p.name}{p.striker && <span role="img" aria-label="on strike"> 🏏</span>}</dt><dd>{p.runs} <small>({p.balls})</small></dd></div>
            ))}
            <div className="bowler"><dt>{innings.crease.bowler.name} <small>bowling</small></dt><dd>{innings.crease.bowler.wickets}/{innings.crease.bowler.runs} <small>({innings.crease.bowler.overs})</small></dd></div>
          </dl>
        )}
        <div className="orb">
          <img className="ball" src="/ball.webp" alt="" width="560" height="560" />
          {latest && shout(latest) && <p key={latest.seq} className={`shout ${kind(latest)}`} aria-hidden="true">{shout(latest)}</p>}
          <div className="inside">
            <p className="team">{innings.team}</p>
            <p className="runs" key={score}>{score}</p>
            <p>{detail}</p>
            {card.target && <p>Target {card.target}</p>}
          </div>
        </div>
        <ol className="over" aria-label="This over">
          {over.map((b) => <li key={b.seq} className={`chip ${kind(b)}`}>{mark(b)}</li>)}
        </ol>
      </div>
    </section>
  );
}

// Fades a row in the first time it is scrolled into view.
function Reveal({ children, className = '' }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setSeen(true); watcher.disconnect(); }
    }, { threshold: 0.2 });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return <li ref={ref} className={`reveal ${seen ? 'in' : ''} ${className}`}>{children}</li>;
}

export function Feed({ balls }) {
  const [open, setOpen] = useState(null);
  if (!balls.length) return <p>Waiting for the next ball…</p>;
  return (
    <ul className="feed">
      {balls.map((b) => (
        <Reveal key={b.seq} className={kind(b)}>
          <button className="row" aria-expanded={open === b.seq} onClick={() => setOpen(open === b.seq ? null : b.seq)}>
            <span className={`chip ${kind(b)}`}>{mark(b)}</span>
            <span><small>Over {b.over - 1}.{b.ball}</small>{b.commentary ?? `${b.bowler} to ${b.striker}`}</span>
          </button>
          {open === b.seq && <p className="detail">{b.bowler} bowling to {b.striker}. Off the bat: {b.runsBat}. Extras: {b.extraRuns}.{b.wicketType ? ` Out ${b.wicketType}.` : ''}</p>}
        </Reveal>
      ))}
    </ul>
  );
}
