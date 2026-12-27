// What the two lists of places share: `ThemeFitList` (the theme words that are not on the grid) and
// `WordPlaces` (one word of the user's choice). Both show the answers of `crossword theme fit`
// (POST /api/theme/fit). Plan pages of 2026-12-20, "the theme words still in the set find a place during
// the fill", as settled on 2026-12-21, and of 2026-12-25, "The places that work for one word".
import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../api/client';
import { NO_DEAD_END, cornersCannot, cornersIn, cornersNote, entryLabel, wordsCounted } from './bench/FillCheckLine';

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
 * What one place says: `kind` is 'dead', 'untried', 'corner', 'nonword', 'under' or 'holds', `verdict` is its
 * sentence, and `figures` has each crossing entry's count, empty when the proof gave none.
 *
 * A place searched for the corners has `corners`: the four of them, or null when it was not searched, which
 * is said only when `patternIn` (the black squares are in). A place without the key says nothing of them.
 */
export function placeText(place, grid, { patternIn = false } = {}) {
  const figures = place.crossings
    .map((crossing) => figureOf(crossing, entryLabel(crossing, grid)))
    .filter(Boolean);
  if (place.dead_end === null) return { kind: 'untried', verdict: 'Not checked.', figures };
  if (place.dead_end) {
    const atAnyScore = place.dead_end_any === false ? ' It holds with words of any score.' : '';
    return { kind: 'dead', verdict: `${DEAD_END}${atAnyScore}`, figures };
  }
  const noFill = cornersIn(place.corners ?? [], 'no_fill');
  if (noFill.length > 0) {
    return { kind: 'corner', verdict: cornersCannot(noFill, 'with the word here'), figures };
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
  let corners = '';
  if (place.corners) corners = cornersNote(place.corners);
  else if (place.corners === null && patternIn) corners = ' Corners not searched.';
  const tightest = place.room === null ? '' : ` Tightest crossing: ${wordsLeft(place.room)}.`;
  return { kind: 'holds', verdict: `${NO_DEAD_END}${corners}${tightest}`, figures };
}

/**
 * The answer of `api.themeFit` to `question` (null: there is nothing to ask). An answer is shown only while
 * the question is the one it was asked with, and one that arrives after the question changed is dropped.
 * `current` is `{ list }`, `{ error }` or null; `allShown` has true for an entry once `showAll` was called.
 *
 * `epoch` is not sent. It counts the changes that alter the answer to the same question and only goes up, so
 * an answer asked before such a change is never shown again.
 */
export function useFitAnswer(question, epoch) {
  const key = JSON.stringify([question, epoch]);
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

  const showAll = (index) => setAllShown((prev) => ({ ...prev, [index]: true }));

  return { current, loading, ask, allShown, showAll };
}

/**
 * The place under the pointer, shown on the grid as a placement suggestion is. Rows that go away send no
 * leave event, so the preview ends with the list. Returns the setter of the place pointed at.
 */
export function usePlacePreview(listShowing, editingPaused, onPreviewPlacement) {
  const [pointed, setPointed] = useState(null); // { word, row, col, direction } | null
  const previewed = listShowing && !editingPaused ? pointed : null;
  useEffect(() => {
    if (!previewed) return undefined;
    onPreviewPlacement?.({ ...previewed, added_black_squares: [] });
    return () => onPreviewPlacement?.(null);
  }, [previewed, onPreviewPlacement]);
  useEffect(() => {
    if (!listShowing) setPointed(null);
  }, [listShowing]);
  return setPointed;
}

/** Says that the word of `placement` went in, naming its entry as `grid` numbers it. */
export const toastPlaced = (placement, grid) => toast.success(`Placed ${placement.word} at ${entryLabel(placement, grid)}`);

/** Writes a word of the theme set, marked and locked, through `crossword theme apply-placement`. */
export async function applyThemeWord(placement, { grid, docEpoch, onApplyPlacement }) {
  const sentGrid = grid;
  try {
    const data = await api.themeApplyPlacement({ grid: sentGrid, placement });
    const applied = onApplyPlacement?.(data.grid, placement, {
      sentGrid,
      docEpoch,
      addedBlackSquares: data.added_black_squares || [],
    });
    if (!applied || applied.applied !== true) return;
    toastPlaced(placement, sentGrid);
  } catch (error) {
    const details = Array.isArray(error.details) && error.details.length > 0 ? error.details[0] : null;
    toast.error(details || error.message || 'Failed to place the word');
  }
}

/** The wait for an answer, and why the command gave none. */
export function FitStatus({ loading, current }) {
  return (
    <>
      {loading && <p className="theme-fit-wait">Looking for places…</p>}
      {current && current.error && <div className="theme-fit-error">{current.error}</div>}
    </>
  );
}

/** The lines above the places: the words counted, a grid that is a dead end already, and the time. */
export function FitNotes({ list, grid, minScore, anyScoreUpTo }) {
  return (
    <>
      {minScore !== null && <p className="theme-fit-score">Counted {wordsCounted(minScore, anyScoreUpTo || 0)}.</p>}
      {list.refuted && list.dead_entry && (
        <p className="theme-fit-refuted">
          The grid can't be filled as it stands: the words run out at {entryLabel(list.dead_entry, grid)}. Nearly every
          place below is a dead end for that reason.
        </p>
      )}
      {list.timed_out && <p className="theme-fit-timed-out">Not every place was checked.</p>}
    </>
  );
}

/** What a list of places can do. `marks`: Place adds the word to the theme set as it writes it. */
export function PlacesHelp({ marks }) {
  const placing = marks
    ? 'Place writes it and marks it as a theme word; one Undo takes it back.'
    : 'Place writes it; one Undo takes it back.';
  return (
    <p className="help-text">
      Point at a place, or reach its Place with the Tab key, to see the word on the grid. {placing} "No dead end found"
      is not a promise that the grid fills.
    </p>
  );
}

/** One word, headed by its length and its number of places, with the first five of them until `showAll`. */
export function FitWord({ entry, grid, patternIn, allShown, onShowAll, onPlace, onPoint, placeDisabled }) {
  const count = entry.places.length;
  const gridIsFull = grid.every((row) => row.every((cell) => cell.isBlack || cell.letter));
  const shownPlaces = allShown ? entry.places : entry.places.slice(0, SHOWN_AT_FIRST);

  const renderPlace = (found, n) => {
    const placement = { word: entry.normalized, row: found.row, col: found.col, direction: found.direction };
    const text = placeText(found, grid, { patternIn });
    return (
      <li
        key={n}
        className="theme-fit-place"
        data-verdict={text.kind}
        onMouseEnter={() => onPoint(placement)}
        onMouseLeave={() => onPoint(null)}
      >
        <div className="theme-fit-place-head">
          <span className="theme-fit-where">{entryLabel(found, grid)}</span>
          <button
            type="button"
            disabled={placeDisabled}
            onClick={() => onPlace(placement)}
            // Not onFocus: a clicked button keeps the focus after the pointer has left its place,
            // and gets it again when the window does.
            onKeyUp={(e) => e.key === 'Tab' && onPoint(placement)}
            // The pointer may be on another place by now; `placement` is a new object each render.
            onBlur={() => onPoint((p) => (p && samePlace(p, placement) ? null : p))}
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

  return (
    <div className="theme-fit-word">
      <h4>
        {entry.normalized} <small>({entry.length} letters) · {count === 0 ? 'no place' : `${count} place${count === 1 ? '' : 's'}`}</small>
      </h4>
      {count === 0 && (
        <p className="theme-fit-none">
          {gridIsFull
            ? 'The grid is full. Empty the fill to open places for it.'
            : 'No open entry of the grid takes it as the grid stands.'}
        </p>
      )}
      {count > 0 && <ul>{shownPlaces.map(renderPlace)}</ul>}
      {count > shownPlaces.length && (
        <button type="button" className="theme-fit-more" onClick={onShowAll}>
          Show all {count}
        </button>
      )}
    </div>
  );
}
