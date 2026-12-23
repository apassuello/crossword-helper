// Milestone 3 core plan (docs/superpowers/plans/2026-12-17-milestone-3-core.md): the words that fit
// the selected entry, at the top of the Search panel. A word that stays in the list is one no dead end
// was found for, so nothing here says that a word works.
import React from 'react';
import { useRankedWords } from '../../hooks/useRankedWords';
import AreaWords from './AreaWords';
import { entryLabel, wordsCounted } from './FillCheckLine';
import NeverButton, { useNever } from './Never';

const figure = (n) => n.toLocaleString('en-US');

/**
 * The line above the list; '' when the list speaks for itself. While words are not tried it counts those
 * tried and those not (Decision 7 (milestone-3 design)).
 */
export function rankedWordsMessage(
  { status, entry, deadEntry, words, total, leftOut, notTried = 0, checking, failed },
  grid,
  minScore = null,
  anyScoreUpTo = 0
) {
  if (status === 'none') return 'Select an entry to see the words that fit it.';
  if (status === 'short') return 'The lists hold no words this short.';
  if (status === 'full') return 'This entry is full. Clear it to see words.';
  if (status === 'waiting') return 'Trying the words…';
  if (status === 'failed') return 'The words could not be checked.';
  if (status === 'dead') {
    if (!deadEntry) return 'This grid is a dead end.';
    const label = entryLabel(deadEntry, grid);
    const selected = entry && ['row', 'col', 'direction'].every((key) => entry[key] === deadEntry[key]);
    return selected
      ? `This grid can't be filled ${minScore === null ? 'as it stands' : wordsCounted(minScore, anyScoreUpTo)}: the words run out at ${label}.`
      : `Free ${label} first.`;
  }
  if (checking) return 'Trying the words…';
  if (failed) return 'The words could not be checked.';
  if (total === 0) return 'No word fits this entry.';
  if (notTried > 0) {
    const tried = figure(words.length + leftOut);
    const found =
      words.length > 0
        ? `${tried} tried: ${figure(words.length)} kept, ${figure(leftOut)} would block.`
        : `${tried} tried, all would block.`;
    return `${found} ${figure(notTried)} not tried yet.`;
  }
  if (words.length === 0) return 'Every word that fits would block the grid.';
  if (leftOut === 1) return '1 word left out: it would block the grid.';
  if (leftOut > 1) return `${leftOut} words left out: they would block the grid.`;
  return '';
}

/** The line about the theme set, apart from the one above: '' when the set was used in time. */
export function themeNote({ themeRefused, themeTimedOut }) {
  if (themeRefused) return `The theme set was left out: ${themeRefused}`;
  if (themeTimedOut) return 'Not every theme word was tried in time: those not tried are not put first.';
  return '';
}

/**
 * The last line under a list that counted only words of `minScore` or more; '' with no minimum or
 * no words, or when the entry is as short as `anyScoreUpTo` (every word of it is shown). Theme words are
 * listed whatever their score, and it says so when one of them shows.
 */
export function minScoreNote({ words, entryLength = null }, minScore, anyScoreUpTo = 0) {
  if (minScore === null || words.length === 0) return '';
  if (anyScoreUpTo > 0 && entryLength !== null && entryLength <= anyScoreUpTo) return '';
  const themeBelow = words.some((w) => w.theme && (w.score == null || w.score < minScore));
  return `Words under ${minScore} are not shown.${themeBelow ? ' Theme words are shown whatever their score.' : ''}`;
}

/** `areaWords` is `useAreaWords()`'s answer, shown above the list, which then leaves its words out. */
export default function RankedWords({
  grid,
  gridSize,
  wordlists,
  selectedCell,
  themeSet = null,
  minScore = null,
  anyScoreUpTo = null,
  editingPaused = false,
  areaWords = null,
  onPreviewFill,
  onSelectWord,
  onVerdictsChanged,
  verdictsEpoch,
}) {
  const ranked = useRankedWords({ grid, gridSize, wordlists, selectedCell, themeSet, minScore, anyScoreUpTo, paused: editingPaused, verdictsEpoch });
  const { status, entry } = ranked;
  const above = new Set(areaWords?.words.map(({ word }) => word));
  const words = ranked.words.filter(({ word }) => !above.has(word));
  // With App, its counter asks the list again; alone, the click does.
  const never = useNever(onVerdictsChanged ?? ranked.again);
  const note = themeNote(ranked);
  const floorNote = minScoreNote(ranked, minScore, anyScoreUpTo ?? 0);
  return (
    <section className="xw-insp-section xw-ranked" aria-label="Words for the selected entry">
      <h3>{entry ? `Words for ${entryLabel(entry, grid)}` : 'Words for an entry'}</h3>
      {areaWords && (
        <AreaWords
          key={areaWords.sig}
          found={areaWords}
          themeSet={themeSet}
          paused={editingPaused}
          onReject={never.reject}
          onPreview={onPreviewFill}
          onSelectWord={(word) => onSelectWord(word, entry)}
        />
      )}
      <p className="xw-ranked-line" role="status" data-status={status}>
        {rankedWordsMessage(ranked, grid, minScore, anyScoreUpTo ?? 0)}
      </p>
      {note && <p className="xw-ranked-line xw-ranked-theme-note">{note}</p>}
      {never.alert}
      {words.length > 0 && (
        <ul className="xw-ranked-list">
          {words.map(({ word, score, room, theme }) => (
            <li key={word}>
              <button
                type="button"
                className="xw-ranked-word"
                // Not `disabled`: a click on a disabled button takes the focus out of the grid.
                aria-disabled={editingPaused ? 'true' : undefined}
                // Keeps the focus in the grid, so typing goes on after the click.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!editingPaused) onSelectWord(word, entry);
                }}
              >
                <span className="xw-ranked-text">{word}</span>
                {theme && (
                  <span className="xw-ranked-theme" title="A word of the theme set: it comes first">
                    theme
                  </span>
                )}
                <span className="xw-ranked-score" title="The word's score in its list">{score ?? ''}</span>
                <span className="xw-ranked-room" title="The fewest words any crossing entry would still have">
                  {room === null ? '' : `leaves ${room}`}
                </span>
              </button>
              {!theme && <NeverButton word={word} paused={editingPaused} onReject={never.reject} />}
            </li>
          ))}
        </ul>
      )}
      {floorNote && <p className="xw-ranked-line xw-ranked-floor-note">{floorNote}</p>}
      {ranked.more && (
        <button type="button" className="xw-ghost-btn" onClick={ranked.more}>
          Check more
        </button>
      )}
    </section>
  );
}
