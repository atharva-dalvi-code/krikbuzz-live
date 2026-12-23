import { useEffect, useRef, useState } from 'react';

const mark = (b) => (b.wicketType ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runsBat + b.extraRuns);
const kind = (b) => (b.wicketType ? 'wicket' : b.runsBat === 4 || b.runsBat === 6 ? 'boundary' : '');

export function Crease({ card, balls }) {
  const crease = card?.innings.at(-1).crease;
  const latest = balls[0];
  const over = balls.filter((b) => latest && b.over === latest.over && b.innings === latest.innings && b.game === latest.game).reverse();
  return (
    <>
      {crease && (
        <dl className="crease">
          {crease.batters.map((p) => (
            <div key={p.name}><dt>{p.name}{p.striker && <span role="img" aria-label="on strike"> 🏏</span>}</dt><dd>{p.runs} <small>({p.balls})</small></dd></div>
          ))}
          <div><dt>{crease.bowler.name} <small>bowling</small></dt><dd>{crease.bowler.wickets}/{crease.bowler.runs} <small>({crease.bowler.overs})</small></dd></div>
        </dl>
      )}
      {latest && (
        <div className="overline">
          <span className="overno">Over {latest.over}</span>
          <ol className="over" aria-label="This over" ref={(list) => { if (list) list.scrollLeft = list.scrollWidth; }}>
            {over.map((b) => <li key={b.seq} className={`chip ${kind(b)}`}>{mark(b)}</li>)}
          </ol>
        </div>
      )}
    </>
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
