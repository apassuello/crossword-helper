// `My verdicts` in the Lists tab (Decision 5 (milestone-3 design)): the lines of his own list, apart from the
// ticked lists, with `remove` beside each and a field for a `WORD;N` line.
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const BAD_LINE = 'Write a line as WORD;N, with N from 0 to 100.';
// The backend normalises the word and refuses one no list can hold; here it only has to hold a letter.
const LINE = /^([^;]*\p{L}[^;]*);\s*(\d+)$/u;
// A 5xx with no JSON body has an empty message.
const reason = (failure) => failure?.message || 'The request failed.';

export default function MyVerdicts({ onChanged }) {
  const [lines, setLines] = useState(null); // null: not read
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.getVerdicts().then(
      // A change answered meanwhile is newer than this reading.
      ({ verdicts }) => setLines((current) => current ?? verdicts),
      (failure) => setError(reason(failure))
    );
  }, []);

  // One change at a time: each answer holds all the lines, and an older one arriving last would bring lines back.
  const lastChange = useRef(Promise.resolve());
  const change = (send, done) => {
    setError('');
    lastChange.current = lastChange.current.then(send).then(
      ({ verdicts }) => {
        setLines(verdicts);
        done?.();
        onChanged?.();
      },
      (failure) => setError(reason(failure))
    );
  };

  const add = (event) => {
    event.preventDefault();
    const sent = typed;
    const [, word, score] = sent.trim().match(LINE) || [];
    if (!word || Number(score) > 100) {
      setError(BAD_LINE);
      return;
    }
    change(() => api.setVerdict({ word: word.trim(), score: Number(score) }), () =>
      setTyped((current) => (current === sent ? '' : current))
    );
  };

  return (
    <section className="my-verdicts" aria-label="My verdicts">
      <h3>My verdicts</h3>
      {lines && lines.length === 0 && <p>No verdicts yet.</p>}
      {lines && lines.length > 0 && (
        <ul>
          {lines.map(({ word, score }, at) => (
            <li key={`${word} ${at}`}>
              <span>{score === null ? word : `${word};${score}`}</span>
              <button
                type="button"
                className="xw-verdict-remove"
                aria-label={`Remove ${word}`}
                onClick={() => change(() => api.removeVerdict(word))}
              >
                remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add}>
        <input
          type="text"
          aria-label="Word and score"
          placeholder="WORD;N"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit">Add verdict</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
