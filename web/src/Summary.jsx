import { useEffect, useState } from 'react';
import { api, MATCH } from './api.js';

// Fetched again at each new over, so a new summary appears shortly after an innings ends.
export default function Summary({ tick }) {
  const [latest, setLatest] = useState(null);
  useEffect(() => {
    api(`${MATCH}/summaries`).then((d) => setLatest(d.summaries[0] ?? null)).catch(() => {});
  }, [tick]);
  if (!latest) return null;
  return (
    <details className="summary">
      <summary>Innings summary: {latest.team} (game {latest.game})</summary>
      <p>{latest.summary}</p>
      <ul>{latest.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
      <small>{latest.ai ? 'Written by AI from match data' : 'Generated from match data'}</small>
    </details>
  );
}
