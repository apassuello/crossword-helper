// One word of the user's choice and the places of the grid it could go, each judged (`crossword theme fit
// --word`, POST /api/theme/fit with `word`). Plan page of 2026-12-25, "The places that work for one word".
// The rows are those of `ThemeFitList`, shared through `FitPlaces`.
//
// The list is asked for by a button or by Enter in the box. A change of the grid, the word, the ticked lists
// or the minimum drops it, and it shows again when the question comes back; a change of My verdicts drops it
// for good. The theme set is not part of the question: it only decides what Place does, so a change of the
// set keeps the list.
import React, { useEffect, useId, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { cornersIn, entryLabel, fillCheckMessage } from './bench/FillCheckLine';
import {
  FitNotes,
  FitStatus,
  FitWord,
  PlacesHelp,
  applyThemeWord,
  toastPlaced,
  useFitAnswer,
  usePlacePreview,
} from './FitPlaces';

/**
 * Says whether a word's grid form is that of an entry of the set that is not set aside. The forms are the
 * theme report's, so the CLI's rule is the only one; until it has answered for the set as it stands, and
 * when it refuses or fails, no word is of the set. Asked anew for each `list` shown and each change of the set.
 */
function useSetWords(list, gridSize, themeSet) {
  const inUse = (themeSet?.entries ?? []).some((entry) => entry.aside !== true);
  const asked = inUse ? JSON.stringify({ size: gridSize, theme: themeSet }) : null;
  const [report, setReport] = useState(null); // { asked, entries } | null

  useEffect(() => {
    if (!list || asked === null) return undefined;
    let live = true;
    api.themeReport(JSON.parse(asked)).then(
      (answer) => live && setReport({ asked, entries: answer?.entries ?? [] }),
      () => live && setReport(null)
    );
    return () => {
      live = false;
    };
  }, [list, asked]);

  return (word) =>
    report !== null && report.asked === asked && report.entries.some((entry) => !entry.aside && entry.normalized === word);
}

export default function WordPlaces({
  grid,
  gridSize,
  themeSet,
  wordlists,
  minScore = null,
  anyScoreUpTo = null,
  docEpoch,
  onApplyPlacement,
  onWriteWord,
  onPreviewPlacement,
  editingPaused = false,
  verdictsEpoch = 0,
}) {
  const boxId = useId();
  const [typed, setTyped] = useState('');
  const word = typed.trim();
  const scores = { ...(minScore !== null && { minScore }), ...(anyScoreUpTo !== null && { anyScoreUpTo }) };
  const question = grid && word ? { grid: toCliStrings(grid), size: gridSize, word, wordlists, ...scores } : null;
  const { current, loading, ask, allShown, showAll } = useFitAnswer(question, verdictsEpoch);
  const list = current && current.list ? current.list : null;
  const setPointed = usePlacePreview(!!list, editingPaused, onPreviewPlacement);
  const ofTheSet = useSetWords(list, gridSize, themeSet);
  const canAsk = question !== null && !loading;

  const submit = (event) => {
    event.preventDefault();
    if (canAsk) ask();
  };

  const place = (placement) => {
    if (ofTheSet(placement.word)) {
      applyThemeWord(placement, { grid, docEpoch, onApplyPlacement });
      return;
    }
    const { word: written, row, col, direction } = placement;
    onWriteWord?.(written, { row, col, direction });
    toastPlaced(placement, grid);
  };

  // The lines above the places are said only when there is a place for them to stand above.
  const withPlaces = list ? list.entries.find((entry) => entry.places.length > 0) : undefined;

  return (
    <section className="xw-insp-section word-places">
      <h3>Where does a word fit?</h3>
      <div className="theme-fit">
        <form onSubmit={submit}>
          <label htmlFor={boxId}>A word to place</label>
          <input
            id={boxId}
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="theme-fit-ask" disabled={!canAsk}>
            Find places
          </button>
        </form>
        <FitStatus loading={loading} current={current} />
        {list && (
          <>
            {list.on_grid.map((entry) => (
              <p key={entry.index} className="theme-fit-none">
                {entry.normalized} is on the grid, at {entryLabel(entry, grid)}.
              </p>
            ))}
            {withPlaces && (
              <>
                <FitNotes list={list} grid={grid} minScore={minScore} anyScoreUpTo={anyScoreUpTo} />
                {cornersIn(list.corners ?? [], 'no_fill').length > 0 && (
                  <p className="theme-fit-refuted">
                    {fillCheckMessage({ status: 'clear', corners: list.corners }, grid, minScore, anyScoreUpTo ?? 0)}{' '}
                    Nearly every place below is ruled out for that reason.
                  </p>
                )}
                {list.pattern_in === false && (
                  <p className="theme-fit-no-pattern">The corners are searched once the black squares are in.</p>
                )}
                <PlacesHelp marks={ofTheSet(withPlaces.normalized)} />
              </>
            )}
            {list.entries.map((entry) => (
              <FitWord
                key={entry.index}
                entry={entry}
                grid={grid}
                patternIn={list.pattern_in === true}
                allShown={!!allShown[entry.index]}
                onShowAll={() => showAll(entry.index)}
                onPlace={place}
                onPoint={setPointed}
                placeDisabled={editingPaused}
              />
            ))}
          </>
        )}
      </div>
    </section>
  );
}
