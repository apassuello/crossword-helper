// The block that opens the list of words when the selected entry runs through the marked area (section 7 (b) and (c) of
// docs/superpowers/specs/2026-12-22-milestone-3-fill-with-help-design.md). Unlike the list under it, each word here was
// found with a whole fill of the area, so it can say so.
import React, { useEffect, useState } from 'react';

const TITLE = 'With a fill of the marked area behind them';

// The search does not know the theme set, so with one the two lines about every word leave its words aside.
function lineOf({ status, words, complete, ended }, themeSet) {
  const aside = Boolean(themeSet?.entries?.some((entry) => entry.aside !== true));
  if (status === 'searching') return 'Searching the area…';
  if (status === 'failed') return 'The area could not be searched.';
  if (words.length > 0 && !complete) return 'There may be others.';
  if (words.length > 0) return `These are all of them${aside ? ', theme words aside' : ''}.`;
  if (ended === 'timed_out') return 'No word found in ten seconds. There may be some.';
  return `No word of this entry${aside ? ', theme words aside,' : ''} has a fill of the marked area behind it.`;
}

/**
 * `found` is `useAreaWords()`'s answer. Pointing at a word, or reaching it with the keyboard, hands the letters of its
 * fill to `onPreview`, and null takes them away. Mount it with the question as its key: what is pointed at belongs to one.
 */
export default function AreaWords({ found, themeSet = null, paused = false, onPreview, onSelectWord }) {
  const [pointed, setPointed] = useState(null);
  const { words, fills } = found;
  const at = paused ? undefined : words.find(({ word }) => word === pointed)?.fill;
  const letters = at === undefined ? null : fills[at].letters;
  useEffect(() => {
    if (!letters) return undefined;
    onPreview(letters);
    return () => onPreview(null);
  }, [letters, onPreview]);

  return (
    <div className="xw-area-words">
      <p className="xw-ranked-line xw-area-words-title">{TITLE}</p>
      {words.length > 0 && (
        <ul className="xw-ranked-list" aria-label={TITLE}>
          {words.map(({ word, score }) => (
            <li key={word}>
              <button
                type="button"
                className="xw-ranked-word"
                // Not `disabled`, and no focus taken by a click: as the words of the list under it.
                aria-disabled={paused ? 'true' : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setPointed(word)}
                onMouseLeave={() => setPointed(null)}
                onFocus={() => setPointed(word)}
                onBlur={() => setPointed(null)}
                onClick={() => {
                  if (!paused) onSelectWord(word);
                }}
              >
                <span className="xw-ranked-text">{word}</span>
                <span className="xw-ranked-score" title="The word's score in its list">{score}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="xw-ranked-line" role="status">{lineOf(found, themeSet)}</p>
      {letters && <p className="xw-ranked-line">One fill this word allows.</p>}
    </div>
  );
}
