// The theme words that are not on the grid, each with the places it could go (`crossword theme fit`,
// POST /api/theme/fit). Plan page of 2026-12-20, "the theme words still in the set find a place during
// the fill", as settled on 2026-12-21: a place the fill proof refutes stays in the list, said to be a
// dead end and listed last, and every crossing entry shows the words it would still have.
//
// The list is asked for by a button. Any change of the grid, of the set's entries, of the ticked lists or
// of the minimum score and short-entry cut-off the checks are asked with (null: none, as App sends them)
// drops it (the title is not sent, as the command does not read it) and the button brings it back (ruling D of 2026-12-14, docs/out-of-scope/
// theme-suggestions-fetched-while-typing.md): placing a word is such a change.
import React from 'react';
import { toCliStrings } from '../api/gridCodec';
import { themeForCommands } from '../lib/gridEdits';
import { FitNotes, FitWord, PlacesHelp, applyThemeWord, useFitAnswer, usePlacePreview } from './FitPlaces';

export { figureOf, placeText, wordsLeft } from './FitPlaces';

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
  const { current, loading, ask, allShown, showAll } = useFitAnswer(question);
  const list = current && current.list ? current.list : null;
  const setPointed = usePlacePreview(!!list, editingPaused, onPreviewPlacement);

  const place = (placement) => applyThemeWord(placement, { grid, docId, onApplyPlacement });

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
          <FitNotes list={list} grid={grid} minScore={minScore} anyScoreUpTo={anyScoreUpTo} />
          {list.entries.length === 0 && (
            <p className="theme-fit-none">
              {list.counts.of === 0 ? 'The set has no word that can go on the grid.' : 'Every theme word is on the grid.'}
            </p>
          )}
          {list.entries.length > 0 && <PlacesHelp marks />}
          {list.entries.map((entry) => (
            <FitWord
              key={entry.index}
              entry={entry}
              grid={grid}
              allShown={!!allShown[entry.index]}
              onShowAll={() => showAll(entry.index)}
              onPlace={place}
              onPoint={setPointed}
              placeDisabled={editingPaused || disabled}
            />
          ))}
        </>
      )}
    </div>
  );
}
