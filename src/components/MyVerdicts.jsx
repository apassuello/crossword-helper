// `My verdicts` in the Lists tab (Decision 5 (milestone-3 design)): the lines of his own list, apart from the
// ticked lists, with `remove` beside each and a field for a `WORD;N` line.
import React, { useEffect, useRef, useState } from 'react';
import { api, VERDICT_LIMIT_MS } from '../api/client';
import { changeVerdicts } from '../api/verdictChanges';

const NO_ANSWER = `No answer after ${VERDICT_LIMIT_MS / 1000} seconds. The change may still have been saved; the list is read again.`;
const BAD_LINE = 'Write a line as WORD;N, with N from 0 to 100.';
// The backend normalises the word and refuses one no list can hold; here it only has to hold a letter.
const LINE = /^([^;]*\p{L}[^;]*);\s*(\d+)$/u;
// A 5xx with no JSON body has an empty message.
const reason = (failure) => failure?.message || 'The request failed.';

/**
 * `onChanged` is told of each change made here, and of one without an answer, which may have been saved.
 * `verdictsEpoch` counts the changes made here or elsewhere: the lines are read again when it changes.
 */
export default function MyVerdicts({ onChanged, verdictsEpoch = 0 }) {
  const [lines, setLines] = useState(null); // null: not read
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [readError, setReadError] = useState('');

  // The number of the reading that counts: a later one, or a change answered since, is newer than it.
  const reading = useRef(0);
  useEffect(() => {
    reading.current += 1;
    const mine = reading.current;
    api.getVerdicts().then(
      ({ verdicts }) => {
        if (mine !== reading.current) return;
        setLines(verdicts);
        setReadError('');
      },
      (failure) => {
        if (mine === reading.current) setReadError(reason(failure));
      }
    );
  }, [verdictsEpoch]);

  const change = (send, done) => {
    setError('');
    changeVerdicts(send).then(
      ({ verdicts }) => {
        reading.current += 1;
        setLines(verdicts);
        setReadError('');
        done?.();
        onChanged?.();
      },
      (failure) => {
        const isUnanswered = failure?.code === 'TIMEOUT';
        setError(isUnanswered ? NO_ANSWER : reason(failure));
        if (isUnanswered) onChanged?.();
      }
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
      {(error || readError) && <p role="alert">{error || readError}</p>}
    </section>
  );
}
