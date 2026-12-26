import React, { useEffect } from 'react';
import { lettersToWrite } from '../lib/areaFill';
import { holdsThemeLock } from '../lib/gridEdits';
import { numberLabel } from './bench/FillCheckLine';
import { figureOf, wordsLeft } from './ThemeFitList';

/** Under the cards of a turn that came back from storage: they are out of date, whatever is in force now. */
export const CAME_BACK = 'From before the page was reloaded or another grid was opened. Ask again to use one.';

const labelOf = ({ number, direction }) => numberLabel(number, direction);
const fromZero = (squares) => squares.map(([row, col]) => [row - 1, col - 1]);
const isFinishedAtZero = ({ finished, count }) => finished && count === 0;

/** What the try found, once for all its words; null while one of them cannot be judged. */
function verdictOf({ places, dead_end: dead, dead_end_any: deadAtAnyScore, before }) {
  if (places.some((place) => place.edge_to_edge > 0)) return null;
  const several = places.length > 1;
  if (dead) {
    // Words that kill at any score a grid that was a dead end at the minimum only are to blame themselves.
    const wasDead = before.dead_end && (before.dead_end_any || !deadAtAnyScore);
    const said = wasDead
      ? `The grid is a dead end with or without ${several ? 'these' : 'this'}: the words run out at ${labelOf(before.dead_entry)}.`
      : `Dead end: the grid can't be filled with ${several ? 'these words' : 'the word'} here.`;
    return deadAtAnyScore === false ? `${said} It holds with words of any score.` : said;
  }
  const open = places.flatMap((place) => place.crossings).filter((crossing) => !crossing.finished);
  const tightest = open.length > 0 ? ` Tightest crossing: ${wordsLeft(Math.min(...open.map(({ count }) => count)))}.` : '';
  return `No dead end found.${tightest}`;
}

function notJudged({ edge_to_edge: open }, places) {
  if (open > 0) {
    return `Not judged yet: ${open} of the entries it crosses still ${open === 1 ? 'runs' : 'run'} from edge to edge.`;
  }
  const other = places.find((place) => place.edge_to_edge > 0);
  return other ? `Not judged yet: it was tried together with ${other.word}, which cannot be judged.` : null;
}

/** The lines of one card under its word. */
function CardLines({ place, places }) {
  const { black_squares: blacks, crossings } = place;
  const squares = blacks.map(([row, col]) => `row ${row}, column ${col}`).join(' · ');
  const figures = crossings
    .filter((crossing) => !isFinishedAtZero(crossing))
    .map((crossing) => figureOf(crossing, labelOf(crossing)))
    .filter(Boolean);
  const unjudged = notJudged(place, places);
  return (
    <>
      {blacks.length > 0 && <p>{`Adds ${blacks.length} black square${blacks.length === 1 ? '' : 's'}: ${squares}.`}</p>}
      {figures.length > 0 && (
        <p>
          {figures.map((figure, at) => (
            <React.Fragment key={figure}>
              {at > 0 && ' '}
              <span className="assistant-place-figure">{at < figures.length - 1 ? `${figure} ·` : figure}</span>
            </React.Fragment>
          ))}
        </p>
      )}
      {crossings.filter(isFinishedAtZero).map((crossing) => (
        <p key={labelOf(crossing)}>
          {`Would finish ${labelOf(crossing)} as ${crossing.count_any === 0 ? 'letters that are in none of the lists' : 'a word under the minimum score'}.`}
        </p>
      ))}
      {unjudged && <p>{unjudged}</p>}
    </>
  );
}

/**
 * The places of a turn's last try that was not refused, a card each, with one button that writes exactly what was
 * tried: every figure holds for the words together (docs/out-of-scope/assistant-a-button-on-each-place.md).
 * Pointing at a card, or reaching it with the keyboard, draws its word and black squares through `onPreview`; the
 * button draws them all. `asSent` says whether the grid, the lists, the verdicts and the scores are still those of the try: without
 * it the figures are another grid's, so there is no verdict, no button and no drawing. `onPlace` takes the places
 * counted from 0.
 */
export default function PlaceCards({ turn, grid, asSent, onPreview, onPlace, addDisabled }) {
  const result = turn.parts.filter((part) => part.name === 'try_places' && !part.failed).pop()?.result;
  const places = result?.places ?? [];
  const canDraw = asSent && places.length > 0;
  // An edit ends the drawing, and so do the cards going away under the pointer.
  useEffect(() => (canDraw ? () => onPreview?.(null) : undefined), [canDraw, grid, onPreview]);
  if (places.length === 0) return null;

  const blacksOf = (some) => some.flatMap((place) => fromZero(place.black_squares));
  const hide = () => onPreview?.(null);
  const pointing = (some) => {
    const show = () => asSent && onPreview?.(lettersToWrite(grid, some), { blacked: blacksOf(some) });
    return { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide };
  };
  const isIn = (place) =>
    lettersToWrite(grid, [place])?.length === 0 && fromZero(place.black_squares).every(([row, col]) => grid[row]?.[col]?.isBlack);
  const verdict = asSent && verdictOf(result);
  // The try is not told of theme locks, and an empty square can hold one.
  const locked = asSent && holdsThemeLock(grid, blacksOf(places));

  return (
    <div className="assistant-fills assistant-places">
      {verdict && (
        <p className="assistant-note" data-dead={result.dead_end}>
          {verdict}
        </p>
      )}
      {asSent && blacksOf(places).length > 0 && (
        <p className="assistant-note">The numbers on the cards are those the grid has with these words in.</p>
      )}
      {!asSent && !places.every(isIn) && (
        <p className="assistant-note">
          {turn.restored
            ? CAME_BACK
            : 'These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.'}
        </p>
      )}
      <ul aria-label="Places tried">
        {places.map((place) => (
          <li key={place.word} tabIndex={asSent ? 0 : undefined} {...pointing([place])}>
            <span className="assistant-fill-name">{`${place.word} · ${labelOf(place)}`}</span>
            {!asSent && isIn(place) && <span className="assistant-entry-added">in your grid</span>}
            <CardLines place={place} places={places} />
          </li>
        ))}
      </ul>
      {asSent && (
        <button
          type="button"
          title={locked ? 'One of its squares has a theme lock' : undefined}
          disabled={addDisabled || locked}
          {...pointing(places)}
          onClick={() => {
            hide();
            onPlace(
              places.map(({ word, row, col, direction, black_squares: blacks }) => ({
                word,
                row: row - 1,
                col: col - 1,
                direction,
                black_squares: fromZero(blacks),
              }))
            );
          }}
        >
          {places.length > 1 ? 'Place all' : 'Place'}
        </button>
      )}
    </div>
  );
}
