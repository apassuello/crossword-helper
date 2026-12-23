// The theme words that are not on the grid, each with the places it could go (`crossword theme fit`,
// POST /api/theme/fit). Plan page of 2026-12-20, "the theme words still in the set find a place during
// the fill", as settled on 2026-12-21: a place the fill proof refutes stays in the list, said to be a
// dead end and listed last, and every crossing entry shows the words it would still have.
//
// The list is asked for by a button. Any change of the grid, of the set's entries, of the ticked lists or
// of the minimum score and short-entry cut-off the checks are asked with (null: none, as App sends them)
// drops it (the title is not sent, as the command does not read it) and the button brings it back (ruling D of 2026-12-14, docs/out-of-scope/
// theme-suggestions-fetched-while-typing.md): placing a word is such a change.
import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { themeForCommands } from '../lib/gridEdits';
import { entryLabel, wordsCounted } from './bench/FillCheckLine';

const SHOWN_AT_FIRST = 5;
const DEAD_END = "Dead end: the grid can't be filled with the word here.";

/** `1 word`, `7 words`. */
export const wordsLeft = (n) => `${n} word${n === 1 ? '' : 's'}`;
const samePlace = (a, b) => a.word === b.word && a.row === b.row && a.col === b.col && a.direction === b.direction;

/** The words left for a crossing entry, after its `label`; null when the proof gave none. */
export function figureOf({ count, count_any: any }, label) {
  if (count === null || count === undefined) return any === null || any === undefined ? null : `${label} ${any} at any score`;
  return any !== null && any !== undefined && any !== count ? `${label} ${count} (${any} at any score)` : `${label} ${count}`;
}

/**
 * What one place says: `verdict` is 'dead', 'untried', 'nonword', 'under' or 'holds', with its sentence, and
 * `figures` has each crossing entry's count, empty when the proof gave none.
 */
export function placeText(place, grid) {
  const figures = place.crossings
    .map((crossing) => figureOf(crossing, entryLabel(crossing, grid)))
    .filter(Boolean);
  if (place.dead_end === null) return { kind: 'untried', verdict: 'Not checked.', figures };
  if (place.dead_end) {
    const atAnyScore = place.dead_end_any === false ? ' It holds with words of any score.' : '';
    return { kind: 'dead', verdict: `${DEAD_END}${atAnyScore}`, figures };
  }
  // The proof never judges a finished entry: a crossing the word finishes into letters no list holds
  // is not a dead end to it, and its count of 0 is all that says so.
  // At a minimum a finished word of the lists under it counts 0 too; its `count_any` of 1 tells it apart.
  const finishedAtZero = place.crossings.filter((crossing) => crossing.finished && crossing.count === 0);
  const nonword = finishedAtZero.find((crossing) => !crossing.count_any);
  if (nonword) {
    const verdict = `Would finish ${entryLabel(nonword, grid)} as letters that are in none of the lists.`;
    return { kind: 'nonword', verdict, figures };
  }
  if (finishedAtZero.length > 0) {
    const verdict = `Would finish ${entryLabel(finishedAtZero[0], grid)} as a word under the minimum score.`;
    return { kind: 'under', verdict, figures };
  }
  const tightest = place.room === null ? '' : ` Tightest crossing: ${wordsLeft(place.room)}.`;
  return { kind: 'holds', verdict: `No dead end found.${tightest}`, figures };
}

export default function ThemeFitList({
  grid,
  gridSize,
  themeSet,
  wordlists,
  minScore = null,
  anyScoreUpTo = null,
  docId,
  onApplyPlacement,
  onPreviewPlacement,
  editingPaused = false,
  disabled = false,
}) {
  const entries = (themeSet && themeSet.entries) || [];
  const scores = { ...(minScore !== null && { minScore }), ...(anyScoreUpTo !== null && { anyScoreUpTo }) };
  const question = grid
    ? { grid: toCliStrings(grid), size: gridSize, theme: themeForCommands(themeSet), wordlists, ...scores }
    : null;
  const key = JSON.stringify(question);
  const keyRef = useRef(key);
  keyRef.current = key;

  // { key, list } | { key, error } | null: shown only while `key` is still the question.
  const [answer, setAnswer] = useState(null);
  // The question being asked: a change of the question frees the button, as the old answer would be dropped.
  const [askedKey, setAskedKey] = useState(null);
  const loading = askedKey !== null && askedKey === key;
  const [allShown, setAllShown] = useState({}); // entry index -> true once "Show all" was pressed
  const tokenRef = useRef(0);
  const current = answer && answer.key === key ? answer : null;
  const list = current && current.list ? current.list : null;

  const ask = async () => {
    const asked = key;
    const token = ++tokenRef.current;
    setAskedKey(asked);
    // An answer to a question no longer on screen would replace a list that is.
    const stale = () => token !== tokenRef.current || keyRef.current !== asked;
    try {
      const found = await api.themeFit(question);
      if (stale()) return;
      setAllShown({});
      setAnswer({ key: asked, list: found });
    } catch (error) {
      if (stale()) return;
      setAnswer({ key: asked, error: (error && error.message) || 'The places could not be listed' });
    } finally {
      if (token === tokenRef.current) setAskedKey(null);
    }
  };

  // The place under the pointer, shown on the grid as a placement suggestion is. Rows that go away
  // send no leave event, so the preview ends with the list.
  const [pointed, setPointed] = useState(null); // { word, row, col, direction } | null
  const previewed = list && !editingPaused ? pointed : null;
  useEffect(() => {
    if (!previewed) return undefined;
    onPreviewPlacement?.({ ...previewed, added_black_squares: [] });
    return () => onPreviewPlacement?.(null);
  }, [previewed, onPreviewPlacement]);
  const listShowing = !!list;
  useEffect(() => {
    if (!listShowing) setPointed(null);
  }, [listShowing]);

  const place = async (placement) => {
    const sentGrid = grid;
    try {
      const data = await api.themeApplyPlacement({ grid: sentGrid, placement });
      const applied = onApplyPlacement?.(data.grid, placement, {
        sentGrid,
        docId,
        addedBlackSquares: data.added_black_squares || [],
      });
      if (!applied || applied.applied !== true) return;
      toast.success(`Placed ${placement.word} at ${entryLabel(placement, sentGrid)}`);
    } catch (error) {
      const details = Array.isArray(error.details) && error.details.length > 0 ? error.details[0] : null;
      toast.error(details || error.message || 'Failed to place the word');
    }
  };

  const renderPlace = (word, found, n) => {
    const placement = { word, row: found.row, col: found.col, direction: found.direction };
    const text = placeText(found, grid);
    return (
      <li
        key={n}
        className="theme-fit-place"
        data-verdict={text.kind}
        onMouseEnter={() => setPointed(placement)}
        onMouseLeave={() => setPointed(null)}
      >
        <div className="theme-fit-place-head">
          <span className="theme-fit-where">{entryLabel(found, grid)}</span>
          <button
            type="button"
            disabled={editingPaused || disabled}
            onClick={() => place(placement)}
            // Not onFocus: a clicked button keeps the focus after the pointer has left its place,
            // and gets it again when the window does.
            onKeyUp={(e) => e.key === 'Tab' && setPointed(placement)}
            // The pointer may be on another place by now; `placement` is a new object each render.
            onBlur={() => setPointed((p) => (p && samePlace(p, placement) ? null : p))}
          >
            Place
          </button>
        </div>
        <div className="theme-fit-verdict">{text.verdict}</div>
        {text.figures.length > 0 && (
          <div className="theme-fit-figures">
            {text.figures.map((figure, i) => (
              <React.Fragment key={i}>
                {i > 0 && ' · '}
                <span className="theme-fit-figure">{figure}</span>
              </React.Fragment>
            ))}
          </div>
        )}
      </li>
    );
  };

  const renderWord = (entry) => {
    const count = entry.places.length;
    const shownPlaces = allShown[entry.index] ? entry.places : entry.places.slice(0, SHOWN_AT_FIRST);
    return (
      <div key={entry.index} className="theme-fit-word">
        <h4>
          {entry.normalized} <small>({entry.length} letters) · {count === 0 ? 'no place' : `${count} place${count === 1 ? '' : 's'}`}</small>
        </h4>
        {count === 0 && <p className="theme-fit-none">No open entry of the grid takes it as the grid stands.</p>}
        {count > 0 && <ul>{shownPlaces.map((found, n) => renderPlace(entry.normalized, found, n))}</ul>}
        {count > shownPlaces.length && (
          <button type="button" className="theme-fit-more" onClick={() => setAllShown((prev) => ({ ...prev, [entry.index]: true }))}>
            Show all {count}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="theme-fit">
      <h3>Theme words not on the grid</h3>
      {!list && (
        <>
          <p className="help-text">
            For the short theme words, once the black squares are in: every open entry a word fits, with the
            words each crossing entry would still have.
          </p>
          <button type="button" className="theme-fit-ask" disabled={loading || !question || entries.length === 0} onClick={ask}>
            List where they fit
          </button>
          {loading && <p className="theme-fit-wait">Looking for places…</p>}
          {current && current.error && <div className="theme-fit-error">{current.error}</div>}
        </>
      )}
      {list && (
        <>
          <p className="theme-fit-counts">
            On the grid: {list.counts.words} of {list.counts.of} · {list.counts.squares} squares
          </p>
          {minScore !== null && (
            <p className="theme-fit-score">Counted {wordsCounted(minScore, anyScoreUpTo || 0)}.</p>
          )}
          {list.refuted && list.dead_entry && (
            <p className="theme-fit-refuted">
              The grid can't be filled as it stands: the words run out at {entryLabel(list.dead_entry, grid)}. Nearly every
              place below is a dead end for that reason.
            </p>
          )}
          {list.timed_out && <p className="theme-fit-timed-out">Not every place was checked.</p>}
          {list.entries.length === 0 && (
            <p className="theme-fit-none">
              {list.counts.of === 0 ? 'The set has no word that can go on the grid.' : 'Every theme word is on the grid.'}
            </p>
          )}
          {list.entries.length > 0 && (
            <p className="help-text">
              Point at a place, or reach its Place with the Tab key, to see the word on the grid. Place writes it and marks it as a theme word; one Undo takes
              it back. "No dead end found" is not a promise that the grid fills.
            </p>
          )}
          {list.entries.map(renderWord)}
        </>
      )}
    </div>
  );
}
