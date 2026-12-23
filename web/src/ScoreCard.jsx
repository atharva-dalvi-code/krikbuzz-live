import { Crease } from './Live.jsx';
import './scorecard.css';

const mark = (b) => (b.wicketType ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : b.runsBat + b.extraRuns);

// The three newest deliveries of this innings, arcing under the ball.
function DeliveryTrail({ balls }) {
  const latest = balls[0];
  if (!latest) return null;
  return (
    <div className="trail">
      {balls.slice(0, 3).map((ball, index) => ball.game === latest.game && ball.innings === latest.innings &&
        <span key={ball.seq} style={{ '--slot': index }}>{mark(ball)}</span>)}
    </div>
  );
}

export default function ScoreCard({ card, balls, online, error }) {
  const innings = card?.innings.at(-1);
  const last = balls[0];
  const highlight = last?.wicketType ? 'Wicket' : last?.runsBat === 6 ? 'Six' : last?.runsBat === 4 ? 'Four' : '';
  return (
    <section className="score">
      <div className="hero">
        <div aria-live="polite" aria-atomic="true">
          <div className="meta">T20 simulator{card && ` · Game ${card.game} · ${card.currentInnings === 1 ? '1st' : '2nd'} innings`}</div>
          {innings ? <>
            <h2>{innings.team}</h2>
            <div className="opponent">vs {card.teams.find((team) => team !== innings.team)}</div>
            <strong><span key={innings.runs}>{innings.runs}</span>/<span key={'w' + innings.wickets}>{innings.wickets}</span></strong>
            <div className="stats"><span>Run rate {innings.runRate.toFixed(2)}</span>{card.target && <span>Target {card.target}</span>}</div>
          </> : <h2>{error ? 'Waiting for match data' : 'Loading match…'}</h2>}
          {error && <p role="alert">{error}. Retrying…</p>}
        </div>
        <div className="field">
        <aside className="art" aria-hidden="true">
          <div className="ball" />
          <DeliveryTrail balls={balls} />
          {highlight && online && !last.replay && <div className="burst" key={last.seq}><b>{highlight}</b></div>}
        </aside>
        </div>
        <div className="players"><Crease card={card} balls={balls} /></div>
      </div>
    </section>
  );
}
