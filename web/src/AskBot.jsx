import { useEffect, useRef, useState } from 'react';
import { api, MATCH } from './api.js';
import { Auth } from './panels.jsx';
import './askbot.css';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const IDEAS = ['Who is the top scorer?', 'What is the run rate?', 'What is the score?'];

export default function AskBot({ token, signIn }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const mic = useRef(null);
  const [listening, setListening] = useState(false);

  // Stop the microphone and any speech when the window closes.
  useEffect(() => {
    if (!open) return;
    return () => { mic.current?.abort(); window.speechSynthesis?.cancel(); };
  }, [open]);

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, open]);

  const add = (from, body) => setMessages((list) => [...list, { from, body }]);

  const ask = async (question, spoken = false) => {
    if (busy || !question.trim()) return;
    add('me', question);
    setText('');
    setBusy(true);
    try {
      const { answer } = await api(`${MATCH}/ask`, { token, body: { question } });
      add('bot', answer);
      if (spoken && window.speechSynthesis) window.speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
    } catch (e) {
      add('bot', e.message);
      if (e.status === 401) signIn(null);
    }
    setBusy(false);
  };

  const listen = () => {
    if (listening) return mic.current?.stop();
    window.speechSynthesis?.cancel();
    // iPhones only allow speech later if something is spoken during the tap itself.
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));
    const recognition = new Recognition();
    mic.current = recognition;
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => ask(event.results[0][0].transcript.slice(0, 200), true);
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') add('bot', event.error === 'not-allowed' ? 'Allow microphone access to ask by voice.' : "I didn't catch that. Try again or type it.");
    };
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  };

  return (
    <div className="bot" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      {open && (
        <section className="bot-window" role="dialog" aria-label="Ask the match">
          <h2>Ask the match</h2>
          {!token ? <Auth onDone={signIn} /> : (
            <>
              <div className="bot-log" aria-live="polite">
                <p className="bot-msg">Ask me about this match.</p>
                {messages.map((m, i) => <p key={i} className={`bot-msg ${m.from}`}>{m.body}</p>)}
                {busy && <p className="bot-msg">Checking…</p>}
                <span ref={end} />
              </div>
              <div className="bot-ideas">
                {IDEAS.map((q) => <button key={q} type="button" disabled={busy} onClick={() => ask(q)}>{q}</button>)}
              </div>
              <form className="bot-form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
                <input aria-label="Your question" value={text} onChange={(e) => setText(e.target.value)} maxLength="200" placeholder="Type a question" />
                {Recognition && (
                  <button type="button" className="bot-mic" disabled={busy} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Ask by voice'} onClick={listen}>🎤</button>
                )}
                <button disabled={busy}>Send</button>
              </form>
            </>
          )}
        </section>
      )}
      <button type="button" className="bot-circle" aria-expanded={open} aria-label={open ? 'Close match helper' : 'Open match helper'} onClick={() => setOpen(!open)}>
        {open ? '✕' : '✨'}
      </button>
    </div>
  );
}
