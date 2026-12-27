// The `Review` tool's panel (`crossword review`, docs/specs/CLI_SPEC.md): the grid's finished entries,
// worst first (in no list, then the lowest score; a theme entry last), the words it repeats and the squares
// where two obscure entries cross, with a count of the obscure words and of those squares. A click on an entry
// selects it on the grid, a click on a crossing's line the square. It changes nothing on the grid; `never`
// beside an entry rejects its word for good. It is asked for when it opens, on "Review again" and after a
// `never`, not by an edit: an edit leaves the list where it is, marked as out of date (useReview).
import React from 'react';
import { useReview } from '../../hooks/useReview';
import NeverButton, { useNever } from './Never';
import './ReviewList.scss';

const label = ({ number, direction }) => `${number} ${direction === 'down' ? 'Down' : 'Across'}`;

// The route counts rows and columns from 0; the screen counts them from 1.
const crossingLine = ({ row, col, across, down }) =>
  `${across.word} (${label(across)}) and ${down.word} (${label(down)}) cross at row ${row + 1}, column ${col + 1}. ` +
  'A solver who knows neither cannot get that square.';

function scoreTitle({ score, scored_by: scoredBy }) {
  if (score === null) return 'No ticked list holds this word';
  if (scoredBy === 'letters') return "Worked out from the word's letters: no ticked list gives it a score";
  return "The word's score in its list";
}

function openLine(open) {
  if (open === 0) return 'Every entry is finished.';
  return `${open} ${open === 1 ? 'entry' : 'entries'} still open`;
}

function obscureLine(words, squares) {
  const counted = `${words} obscure ${words === 1 ? 'word' : 'words'}`;
  if (squares === 0) return `${counted}.`;
  return `${counted}, ${squares} ${squares === 1 ? 'square' : 'squares'} where two cross.`;
}

function statusLine({ status, answer, message }) {
  if (status === 'none' || status === 'waiting') return 'Reviewing the grid…';
  if (status === 'failed') return message ? `The review failed: ${message}` : 'The review failed.';
  if (status === 'outdated') return 'The grid has changed since this review.';
  return openLine(answer.open);
}

export default function ReviewList({ grid, gridSize, wordlists, theme, editingPaused = false, onSelectEntry, onVerdictsChanged, verdictsEpoch }) {
  const review = useReview({ grid, gridSize, wordlists, theme, verdictsEpoch });
  // With App, its counter asks the review again; alone, the click does.
  const never = useNever(onVerdictsChanged ?? review.again);
  const { answer, status } = review;
  const select = ({ row, col, direction }) => onSelectEntry(row, col, direction);
  const crossings = answer?.obscure_crossings ?? [];
  const obscureWords = answer?.entries.filter((e) => e.obscure).length ?? 0;
  return (
    <section className={`xw-insp-section xw-review${status === 'outdated' ? ' xw-review-outdated' : ''}`} aria-label="Review">
      <h3>Review</h3>
      <p className="xw-review-line" role="status" data-status={status}>
        {statusLine(review)}
      </p>
      {obscureWords > 0 && <p className="xw-review-obscure">{obscureLine(obscureWords, crossings.length)}</p>}
      <button
        type="button"
        className="xw-ghost-btn"
        disabled={editingPaused || status === 'none' || status === 'waiting'}
        onClick={review.again}
      >
        Review again
      </button>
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
      {crossings.length > 0 && (
        <ul className="xw-review-crossings" aria-label="Obscure crossings">
          {crossings.map((crossing) => (
            <li key={`${crossing.row},${crossing.col}`}>
              <button type="button" onClick={() => select({ ...crossing, direction: 'across' })}>
                {crossingLine(crossing)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {never.alert}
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
                    <span className="xw-review-score" title={scoreTitle(e)}>
                      {e.score === null ? 'in no list' : e.score}
                    </span>
                    {e.obscure && (
                      <span className="xw-review-obscure-mark" title="In none of your lists, or under 40 in a list's own scores">
                        obscure
                      </span>
                    )}
                    {e.theme && <span className="xw-review-theme">theme</span>}
                  </button>
                  {(e.rejected || !e.theme) && (
                    <NeverButton word={e.word} rejected={e.rejected} paused={editingPaused} onReject={never.reject} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
