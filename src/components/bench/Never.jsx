// `never` beside a word the app proposes (Decision 5 (milestone-3 design)): the word gets score 0 in
// `My verdicts`, and no list, count or search offers it again. The Lists tab undoes it.
import React, { useState } from 'react';
import { api, VERDICT_LIMIT_MS } from '../../api/client';
import { changeVerdicts } from '../../api/verdictChanges';
import './Never.scss';

/**
 * One panel's `never`: `reject(word)` sends the verdict and then calls `onRejected(word)`, or `onUnanswered(word)`
 * when no answer came: the word may have been rejected all the same. `alert` is the line to show when the last one
 * failed, or null.
 */
export function useNever(onRejected, onUnanswered = onRejected) {
  const [failure, setFailure] = useState('');
  const reject = (word) => {
    setFailure('');
    changeVerdicts(() => api.setVerdict({ word, score: 0 })).then(
      () => onRejected(word),
      (error) => {
        if (error?.code !== 'TIMEOUT') {
          setFailure(`${word} was not rejected: ${error?.message || ''}`);
          return;
        }
        setFailure(
          `No answer after ${VERDICT_LIMIT_MS / 1000} seconds: ${word} may still have been rejected. My verdicts in the Lists tool shows it.`
        );
        onUnanswered?.(word);
      }
    );
  };
  const alert = failure ? (
    <p className="xw-never-failure" role="alert">
      {failure}
    </p>
  ) : null;
  return { reject, alert };
}

/** The button, or the mark `rejected` in its place. */
export default function NeverButton({ word, rejected = false, paused = false, onReject }) {
  if (rejected) return <span className="xw-never">rejected</span>;
  return (
    <button
      type="button"
      className="xw-never"
      aria-label={`Never offer ${word} again`}
      // Not `disabled`: a click on a disabled button takes the focus out of the grid.
      aria-disabled={paused ? 'true' : undefined}
      // Keeps the focus in the grid, so typing goes on after the click.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (!paused) onReject(word);
      }}
    >
      never
    </button>
  );
}
