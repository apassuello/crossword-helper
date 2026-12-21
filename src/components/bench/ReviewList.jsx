// The review list (fill design, package 4, section 6.3): the `Review` tool's panel. The grid's
// finished entries, worst first (in no list, then the lowest score; a theme entry last), and the
// words it repeats. A click on an entry selects it on the grid. It changes nothing itself.
import React from 'react';
import { useReview } from '../../hooks/useReview';
import './ReviewList.scss';

const label = ({ number, direction }) => `${number} ${direction === 'down' ? 'Down' : 'Across'}`;

function openLine(open) {
  if (open === 0) return 'Every entry is finished.';
  return `${open} ${open === 1 ? 'entry' : 'entries'} still open`;
}

function statusLine({ status, answer, message }) {
  if (status === 'none' || status === 'waiting') return 'Reviewing the grid…';
  if (status === 'failed') return message ? `The review failed: ${message}` : 'The review failed.';
  return openLine(answer.open);
}

export default function ReviewList({ grid, gridSize, wordlists, theme, editingPaused = false, onSelectEntry }) {
  const review = useReview({ grid, gridSize, wordlists, theme, paused: editingPaused });
  const answer = review.status === 'ready' ? review.answer : null;
  const select = ({ row, col, direction }) => onSelectEntry(row, col, direction);
  return (
    <section className="xw-insp-section xw-review" aria-label="Review">
      <h3>Review</h3>
      <p className="xw-review-line" role="status" data-status={review.status}>
        {statusLine(review)}
      </p>
      {answer && answer.repeats.length > 0 && (
        <>
          <h4 id="xw-review-repeated">Repeated</h4>
          <ul className="xw-review-repeats" aria-labelledby="xw-review-repeated">
            {answer.repeats.map(({ word, entries }) => (
              <li key={word}>
                <span className="xw-review-word">{word}</span>
                {entries.map((e) => (
                  <button key={label(e)} type="button" className="xw-review-place" onClick={() => select(e)}>
                    {label(e)}
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {answer && (
        <>
          <h4 id="xw-review-worst">Worst first</h4>
          {answer.entries.length === 0 ? (
            <p className="xw-review-empty">No entry is finished yet.</p>
          ) : (
            <ul className="xw-review-entries" aria-labelledby="xw-review-worst">
              {answer.entries.map((e) => (
                <li key={label(e)}>
                  <button type="button" className="xw-review-entry" onClick={() => select(e)}>
                    <span className="xw-review-place">{label(e)}</span>
                    <span className="xw-review-word">{e.word}</span>
                    <span
                      className="xw-review-score"
                      title={e.score === null ? 'No ticked list holds this word' : "The word's score in its list"}
                    >
                      {e.score === null ? 'in no list' : e.score}
                    </span>
                    {e.theme && <span className="xw-review-theme">theme</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
