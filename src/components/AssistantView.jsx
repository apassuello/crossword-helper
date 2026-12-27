import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { lettersToWrite } from '../lib/areaFill';
import { useNextStep } from '../hooks/useNextStep';
import { hasWhatItNeeds } from '../lib/assistantNeeds';
import { boldParts } from '../lib/boldText';
import { conversationText, costOf } from '../lib/conversationText';
import { downloadFile } from '../lib/downloadFile';
import { holdsThemeLock, writeTriedSquares } from '../lib/gridEdits';
import { STATUS_TEXT } from '../lib/themeStatus';
import { fillCheckMessage, numberLabel } from './bench/FillCheckLine';
import ChosenArea from './ChosenArea';
import NeverButton, { useNever } from './bench/Never';
import PlaceCards, { CAME_BACK } from './PlaceCards';
import './AssistantView.scss';

// Section 4.2 of the theme-assistant spec: what stops the assistant, and what to do about it.
const MISSING = {
  python: 'The assistant needs Python 3.10 or later: install it, then set the app up again with it.',
  package:
    'The assistant’s package is not installed: run pip install -r requirements-assistant.txt in the app’s venv, then start the app again.',
  credentials: 'There is no Anthropic API key: start the app with ANTHROPIC_API_KEY set, as the README shows.',
};

const CANNOT_BE_ADDED = ['duplicate', 'too_short', 'too_long'];

// What a command button says while it is off because what the command needs is missing (section 4.6).
const LACKS = {
  text: 'Type the word or the category first',
  set: 'Needs a theme set that is not empty',
  grid: 'Needs a letter or a black square in the grid',
  area: 'Choose an area on the grid first',
};

const placesFound = ({ total, dead_ends: dead, not_judged: notJudged }) =>
  total === 0
    ? 'no place'
    : [
        `${total} place${total === 1 ? '' : 's'}`,
        ...(dead > 0 ? [`${dead} dead end${dead === 1 ? '' : 's'}`] : []),
        ...(notJudged > 0 ? [`${notJudged} not judged`] : []),
      ].join(', ');

/** What a tool gave, under its line (theme-assistant spec, section 5, item 2). */
function ToolResult({ name, result }) {
  if (name === 'read_note') return <p className="assistant-note-text">{result.text}</p>;
  if (name === 'grid_report') {
    const { words, black_squares: blacks, three_letter_words: threes } = result.counts;
    return (
      <>
        <pre className="assistant-grid">{result.rows.join('\n')}</pre>
        <p>{`Words: ${words}. Black squares: ${blacks}. Three-letter words: ${threes}.`}</p>
      </>
    );
  }
  if (name === 'search_area') {
    return (
      <>
        <p>{`Counted: ${result.counted}.`}</p>
        {result.fills.map(({ words }, at) => (
          <p key={at}>{`Fill ${at + 1}: ${words.map(({ word }) => word).join(', ')}`}</p>
        ))}
      </>
    );
  }
  if (name === 'theme_places') {
    return (
      <>
        {result.words.map((word) => (
          <p key={word.text}>{`${word.text}: ${placesFound(word)}.`}</p>
        ))}
        <p>{`Counted: ${result.counted}.`}</p>
      </>
    );
  }
  if (name === 'try_places') {
    if (result.places.length === 0) return <p>No place was tried.</p>;
    return (
      <>
        {result.places.map(({ word, number, direction }) => (
          <p key={word}>{`${word} at ${numberLabel(number, direction)}`}</p>
        ))}
        <p>{`Counted: ${result.counted}.`}</p>
      </>
    );
  }
  const found = name === 'theme_find';
  return (
    <ul className="assistant-result">
      {(found ? result.results : result.entries).map((entry, index) => (
        <li key={index}>
          <span className="assistant-entry-text">{entry.text}</span>
          <span className="assistant-entry-length">{entry.length}</span>
          <span className="assistant-entry-status">
            {found ? entry.lists.join(', ') : (STATUS_TEXT[entry.status] ?? entry.status)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ToolRun({ run }) {
  if (run.failed) return <p className="assistant-tool assistant-failure">{run.summary}</p>;
  return (
    <details className="assistant-tool">
      <summary>{run.summary}</summary>
      <ToolResult name={run.name} result={run.result} />
    </details>
  );
}

const isStretch = (part) => part?.type === 'thinking' && part.text.trim() !== '';

/** The model's own summary of its thinking, a paragraph for each stretch. */
function Thinking({ stretches }) {
  return (
    <>
      <p>Thinking, not checked:</p>
      {stretches.map(({ text }, at) => (
        <p key={at}>{text.trim()}</p>
      ))}
    </>
  );
}

const placesInGrid = (count) => `fits ${count === 0 ? 'no place' : `${count} place${count === 1 ? '' : 's'}`} in the grid`;

/**
 * The entries of a report after those of the set it was asked with (theme-assistant spec, section 4.6). How many
 * places the grid has for one is said only while `asSent`: it was counted on the grid the turn was sent with. In a
 * `restored` turn an entry can be added only while the set still has all it was asked with (Decision 36).
 */
function Candidates({ report, setLength, inSet, onAdd, addDisabled, asSent, restored }) {
  const candidates = report.entries.slice(setLength);
  if (candidates.length === 0) return null;
  const canAdd = !restored || report.entries.slice(0, setLength).every((entry) => inSet(entry.text));

  const statusOf = (entry) => {
    if (entry.status !== 'paired') return STATUS_TEXT[entry.status] ?? entry.status;
    const { indexes } = report.lengths.find(({ length }) => length === entry.length);
    const partners = indexes.filter((index) => index !== entry.index).map((index) => report.entries[index].text);
    const mine = partners.filter(inSet);
    return mine.length > 0 ? `pairs with ${mine.join(', ')}` : `pairs with ${partners.join(', ')}, not in your set`;
  };

  return (
    <ul className="assistant-candidates" aria-label="Proposed entries">
      {candidates.map((entry) => (
        <li key={entry.index}>
          <span className="assistant-entry-text">{entry.text}</span>
          <span className="assistant-entry-length">{entry.length}</span>
          <span className="assistant-entry-status">
            {statusOf(entry)}
            {asSent && entry.places_in_grid !== undefined && ` · ${placesInGrid(entry.places_in_grid)}`}
          </span>
          {!CANNOT_BE_ADDED.includes(entry.status) &&
            (inSet(entry.text) ? (
              <span className="assistant-entry-added">in your set</span>
            ) : (
              canAdd && (
                <button type="button" disabled={addDisabled} onClick={() => onAdd(entry.text)}>
                  Add to set
                </button>
              )
            ))}
        </li>
      ))}
    </ul>
  );
}

/** `about $0.42`: two decimals, and a sum that is not nothing but rounds to nothing says so. */
const placesOf = (squares) => squares.map(({ row, col }) => `Row ${row}, column ${col}.`).join(' ');
const countOf = (count) => `${count} square${count === 1 ? '' : 's'}`;

/**
 * The squares that the last look of a turn tried in the grid, opened ("removed") and blacked ("added"), mirror
 * squares among them, with one button that makes those changes. A look that tried none offers none: the
 * assistant ends on one when it proposes no square after all.
 *
 * What the check found in the try is the tool's own result, not the model's sentence about it. It is said
 * only while the click would give the very grid that was tried, with the word lists, the verdicts, the minimum score
 * and the short-entry cut-off the turn was sent with: the result's numbers are that grid's and those lists' at that
 * score. A dead end is said as what the check
 * proves: the entry named is the first one its proof empties, and words may still match that entry's own letters.
 *
 * Pointing at the block, or reaching its button, hands `onPreview` the squares the click would change. With the
 * button off the block takes the focus itself.
 */
function TriedSquares({ turn, grid, lists, minScore, anyScoreUpTo, verdictsEpoch, onPreview, onChange, addDisabled }) {
  const looks = turn.parts.filter((part) => part.name === 'grid_report' && !part.failed);
  const result = looks[looks.length - 1]?.result ?? {};
  const opened = result.removed ?? [];
  const blacked = result.added ?? [];
  const hasSquares = opened.length > 0 || blacked.length > 0;
  // An edit ends the drawing, and so does the block going away under the pointer.
  useEffect(() => (hasSquares ? () => onPreview?.(null) : undefined), [hasSquares, grid, onPreview]);
  if (!hasSquares) return null;

  const isBlack = ({ row, col }) => Boolean(grid?.[row - 1]?.[col - 1]?.isBlack);
  const fromZero = (squares) => squares.map(({ row, col }) => [row - 1, col - 1]);
  const moves = opened.length > 0;
  const places = moves ? (
    <>
      <p>{`To open: ${placesOf(opened)}`}</p>
      {blacked.length > 0 && <p>{`To black: ${placesOf(blacked)}`}</p>}
    </>
  ) : (
    <p>{placesOf(blacked)}</p>
  );
  if (blacked.every(isBlack) && !opened.some(isBlack)) {
    return (
      <div className="assistant-squares">
        {places}
        <span className="assistant-entry-added">in your grid</span>
      </div>
    );
  }

  const after = grid ? writeTriedSquares(grid, fromZero(opened), fromZero(blacked)) : grid;
  // Half a move is not written (`writeTriedSquares`), so a move that no longer fits has no button.
  const fits = !moves || after !== grid;
  const sameLists = JSON.stringify(turn.wordlists ?? []) === JSON.stringify(lists ?? []);
  const sameMinimum = (turn.minScore ?? null) === (minScore ?? null);
  const sameCutOff = (turn.anyScoreUpTo ?? null) === (anyScoreUpTo ?? null);
  const asTried = sameLists && sameMinimum && sameCutOff && isSameVerdicts(turn, verdictsEpoch) && Boolean(after) && toCliStrings(after).every((row, at) => row.join('') === result.rows?.[at]);
  const dead = result.dead_entry;
  // An entry as short as the cut-off counted every word, whatever the minimum.
  const wholeLists = turn.minScore == null || (turn.anyScoreUpTo > 0 && dead?.length <= turn.anyScoreUpTo);
  const found = dead
    ? `a dead end. Once every crossing is counted, no word of ${
        wholeLists ? 'your lists' : `${turn.minScore} or more`
      } is left for ${numberLabel(dead.number, dead.direction)}.`
    : fillCheckMessage({ status: 'clear' }, null, turn.minScore ?? null, turn.anyScoreUpTo ?? 0);
  const shorts = result.short?.length ?? 0;
  const findings = [
    found,
    ...(shorts > 0 ? [`${shorts} ${shorts === 1 ? 'entry' : 'entries'} under three letters.`] : []),
    ...(result.connected === false ? ['the grid is not in one piece.'] : []),
  ];

  const changed = (squares) => fromZero(squares).filter(([r, c]) => grid?.[r]?.[c]?.isBlack !== after?.[r]?.[c]?.isBlack);
  const show = () => onPreview?.([], { emptied: changed(opened), blacked: changed(blacked) });
  const hide = () => onPreview?.(null);
  const pointing = fits && {
    role: 'group',
    'aria-label': 'Proposed black squares',
    tabIndex: addDisabled ? 0 : undefined,
    onMouseEnter: show,
    onMouseLeave: hide,
    onFocus: show,
    onBlur: hide,
  };
  return (
    <div className="assistant-squares" {...pointing}>
      {places}
      {fits ? (
        <>
          <button
            type="button"
            disabled={addDisabled}
            onClick={() => {
              hide();
              onChange(fromZero(opened), fromZero(blacked));
            }}
          >
            {moves ? 'Make these changes' : 'Add these squares'}
          </button>
          {moves && (
            <span className="assistant-squares-count">
              {[`opens ${countOf(opened.length)}`, ...(blacked.length ? [`blacks ${countOf(blacked.length)}`] : []), 'mirror squares included'].join(
                ' · '
              )}
            </span>
          )}
          {asTried ? (
            findings.map((finding, at) => (
              <p key={finding} className="assistant-squares-check" data-dead={at === 0 && Boolean(dead)}>
                {`With these changes: ${finding}`}
              </p>
            ))
          ) : (
            <p className="assistant-note">
              {`What the check found in this try is not shown: ${
                turn.restored
                  ? 'it is from before the page was reloaded or another grid was opened.'
                  : 'the click would not give the grid that was tried, with the word lists, verdicts and minimum score it was tried with.'
              }`}
            </p>
          )}
        </>
      ) : (
        <p className="assistant-note">
          These changes do not fit your grid: a letter or a theme lock is on a square to black or on its mirror square,
          or a marked theme word ends at a square to open.
        </p>
      )}
    </div>
  );
}

/**
 * Whether the grid, the lists, the minimum score and the short-entry cut-off are those the turn was sent with. Never
 * for a `restored` turn: whether a verdict changed since it was sent cannot be told.
 */
function isAsSent(turn, { grid, lists, minScore, anyScoreUpTo }) {
  return (
    !turn.restored &&
    Boolean(grid) &&
    JSON.stringify(toCliStrings(grid).map((row) => row.join(''))) === JSON.stringify(turn.rows) &&
    JSON.stringify(turn.wordlists ?? []) === JSON.stringify(lists ?? []) &&
    (turn.minScore ?? null) === (minScore ?? null) &&
    (turn.anyScoreUpTo ?? null) === (anyScoreUpTo ?? null)
  );
}

const isSameVerdicts = (turn, verdictsEpoch) => !turn.restored && (turn.verdictsEpoch ?? 0) === verdictsEpoch;

/**
 * Whether what the check counted for the turn still holds: it counts with `My verdicts` too. The fills found do not ask
 * this, each going by its own words, so that one word rejected leaves the others usable.
 */
const isAsCounted = (turn, now) => isAsSent(turn, now) && isSameVerdicts(turn, now.verdictsEpoch);

/**
 * Ends what a card draws on the grid when the card goes, since one taken away under the pointer is never left, and
 * when the grid is no more the one searched (`asFound`), as after a letter typed with the pointer still on the card. A turn without cards ends nothing: another's
 * may be drawn.
 */
function usePreviewWhile(hasCards, asFound, onPreview) {
  useEffect(() => (hasCards ? () => onPreview?.(null) : undefined), [hasCards, onPreview]);
  useEffect(() => {
    if (hasCards && !asFound) onPreview?.(null);
  }, [hasCards, asFound, onPreview]);
}

/**
 * The fills of a turn's last search that found any, a card each: every word it would finish, with its score, and one
 * button that writes its letters. Pointing at a card, or reaching its button, hands its letters to `onPreview`,
 * which draws them on the grid. Both only while the grid, the lists and the minimum are those the fills were found
 * with: the check ran on that grid, and a letter typed since may cross them.
 *
 * `never` beside a word asks the assistant nothing, since a question is billed: the word, in `rejected`, is marked
 * on every card, and no card that holds it can be applied. `onUnanswered` is told of one that got no answer.
 */
function FoundFills({ turn, grid, lists, minScore, anyScoreUpTo, onPreview, onWrite, addDisabled, rejected, onRejected, onUnanswered, editingPaused }) {
  const never = useNever(onRejected, onUnanswered);
  const searches = turn.parts.filter((part) => part.name === 'search_area' && !part.failed && part.result.fills.length > 0);
  const fills = searches[searches.length - 1]?.result.fills ?? [];
  const asFound = isAsSent(turn, { grid, lists, minScore, anyScoreUpTo });
  usePreviewWhile(fills.length > 0, asFound, onPreview);
  if (fills.length === 0) return null;

  const under = (score) => score !== null && score < (turn.minScore ?? 0);
  const letterings = fills.map(({ words }) => lettersToWrite(grid, words));
  const applied = letterings.findIndex((letters) => letters?.length === 0);
  let note = turn.restored
    ? CAME_BACK
    : 'These fills were found with another grid, other word lists or another minimum score than now. Ask again to apply one.';
  const gone = [...rejected].filter((word) => fills.some(({ words }) => words.some((w) => w.word === word)));
  if (gone.length > 0) {
    note = `${gone.join(', ')} ${gone.length === 1 ? 'is' : 'are'} rejected. Ask again for fills without ${gone.length === 1 ? 'it' : 'them'}.`;
  } else if (asFound) {
    note = `After each of these: ${fillCheckMessage({ status: 'clear' }, null, turn.minScore ?? null, turn.anyScoreUpTo ?? 0)}`;
  } else if (applied !== -1) {
    note = `Fill ${applied + 1} is in your grid.${fills.length > 1 ? ' Undo it to apply another.' : ''}`;
  }
  return (
    <div className="assistant-fills">
      <p className="assistant-note">{note}</p>
      {never.alert}
      <ul aria-label="Fills found">
        {fills.map(({ words }, at) => {
          const letters = letterings[at];
          const show = () => asFound && onPreview?.(letters);
          const hide = () => onPreview?.(null);
          return (
            <li key={at} aria-label={`Fill ${at + 1}`} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
              <span className="assistant-fill-name">{`Fill ${at + 1}`}</span>
              <ul>
                {words.map(({ number, direction, word, score }) => (
                  <li key={numberLabel(number, direction)}>
                    <span className="assistant-fill-entry">{numberLabel(number, direction)}</span>
                    <span className="assistant-entry-text">{word}</span>
                    <span className="assistant-fill-score" data-under={under(score)} title={under(score) ? `Under ${turn.minScore}` : undefined}>
                      {score ?? 'in no list'}
                    </span>
                    <NeverButton word={word} rejected={rejected.has(word)} paused={editingPaused} onReject={never.reject} />
                  </li>
                ))}
              </ul>
              {letters?.length === 0 ? (
                <span className="assistant-entry-added">in your grid</span>
              ) : (
                <button
                  type="button"
                  aria-label={`Apply fill ${at + 1}`}
                  disabled={addDisabled || !asFound || words.some(({ word }) => rejected.has(word))}
                  onClick={() => {
                    hide();
                    onWrite(letters);
                  }}
                >
                  Apply
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * What a search says would free its area, in its order, each as a card needs it: `text`, the `fill` found with it, and
 * the squares it empties or blackens, as [row, col] pairs from 0 (the result counts from 1).
 */
function waysOf({ ways_out: ways }) {
  if (!ways) return [];
  const fromZero = (squares) => squares.map(([row, col]) => [row - 1, col - 1]);
  const takenBack = (isTheme) => ({ entry, cleared, fill }) => ({ text: `Take back ${entry.pattern}`, isTheme, emptied: fromZero(cleared), fill });
  return [
    ...ways.take_back.found.map(takenBack(false)),
    ...ways.black_squares.found.map(({ squares, fill }) => {
      const [[row, col]] = squares;
      return { text: `A black square at row ${row}, column ${col}`, blacked: fromZero(squares), fill };
    }),
    ...ways.minimum.found.map(({ min_score: score, any_score_up_to: length, fill }) => ({
      text: length ? `It fills with any word in entries of up to ${length} letters` : `It fills at ${score}`,
      fill,
    })),
    ...(ways.take_back_theme?.found ?? []).map(takenBack(true)),
  ];
}

/**
 * The ways out of an area with no fill, a card each, for a turn's last search that found any. Pointing at a card, or
 * reaching it with the keyboard, draws its fill, as on `FoundFills`, with the squares the way empties or blackens. A
 * word to take back and a black square have a button that makes that change and writes no letter. A lower minimum has
 * none, the minimum being a setting, nor has a theme word, which stays protected until it is unmarked: a square with a
 * theme lock is not changed. A card without a button that can be pressed takes the focus itself.
 */
function WaysOut({ turn, grid, lists, minScore, anyScoreUpTo, verdictsEpoch, onPreview, onTakeBack, onChangeSquares, addDisabled }) {
  const searches = turn.parts.filter((part) => part.name === 'search_area' && !part.failed).map((part) => waysOf(part.result));
  const ways = searches.filter((found) => found.length > 0).pop() ?? [];
  const asFound = isAsCounted(turn, { grid, lists, minScore, anyScoreUpTo, verdictsEpoch });
  usePreviewWhile(ways.length > 0, asFound, onPreview);
  if (ways.length === 0) return null;

  const hide = () => onPreview?.(null);
  const button = (label, name, act, locked) => (
    <button
      type="button"
      aria-label={name}
      title={locked ? 'One of its squares has a theme lock' : undefined}
      disabled={addDisabled || !asFound || locked}
      onClick={() => {
        hide();
        act();
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="assistant-fills">
      <p className="assistant-note">
        {asFound
          ? 'Each of these leaves a fill for the area. Point at one to see it.'
          : turn.restored
            ? CAME_BACK
            : 'These were found with another grid, other word lists, other verdicts or another minimum score than now. Ask again to use one.'}
      </p>
      <ul aria-label="Ways out">
        {ways.map(({ text, isTheme, emptied, blacked, fill }, at) => {
          const show = () => asFound && onPreview?.(lettersToWrite(grid, fill.words, emptied), { emptied, blacked });
          // Read on the grid searched only: the one there now may be smaller and lack these squares.
          const locked = asFound && holdsThemeLock(grid, emptied ?? blacked ?? []);
          const hasButton = blacked || (emptied && !isTheme);
          const takesFocus = asFound && (!hasButton || locked || addDisabled);
          return (
            <li
              key={at}
              aria-label={text}
              tabIndex={takesFocus ? 0 : undefined}
              onMouseEnter={show}
              onMouseLeave={hide}
              onFocus={show}
              onBlur={hide}
            >
              <span className="assistant-fill-name">{text}</span>
              {isTheme && <span className="assistant-way-theme">theme word</span>}
              {emptied && !isTheme && button('Take back', text, () => onTakeBack(emptied), locked)}
              {blacked && button('Add', `Add a black square at row ${blacked[0][0] + 1}, column ${blacked[0][1] + 1}`, () => onChangeSquares([], blacked), locked)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The next step the app names, with the button that asks the assistant about it (`note` null: there is none). */
function NextStepLine({ line, canAsk, askOff, onAsk }) {
  if (!line) return null;
  return (
    <div className="assistant-next">
      <p>{line.text}</p>
      {canAsk && line.note && (
        <button type="button" className="assistant-button" disabled={askOff} onClick={onAsk}>
          Ask
        </button>
      )}
    </div>
  );
}

/**
 * What the next message can cost more after a change of model or effort, in dollars, or null when the lists show what
 * the last remembered answer ran on. A model has a cache of its own, so the conversation is written to it anew.
 */
function costOfChange(turns, { model, effort }) {
  const last = turns.filter((turn) => !turn.failure && turn.tokens && turn.model).pop();
  if (!last || (last.model === model.id && last.effort === effort)) return null;
  return (last.tokens * model.prices.cache_write) / 1_000_000;
}

/** The two lists above the message box (Decision 62). `shown` is what the next message runs on. */
function ModelAndEffort({ models, efforts, shown, onModel, onEffort, change }) {
  return (
    <div className="assistant-settings">
      <div>
        <label>
          Model
          <select value={shown.model.id} onChange={(e) => onModel(e.target.value)}>
            {models.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Effort
          <select value={shown.effort} onChange={(e) => onEffort(e.target.value)}>
            {efforts.map((effort) => (
              <option key={effort}>{effort}</option>
            ))}
          </select>
        </label>
      </div>
      {/* Always there: a screen reader announces a change in it, and may not a region that comes with its text. */}
      <p className="assistant-note" role="status">
        {change !== null &&
          `Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost ${costOf(change)} on top of its answer, once.`}
      </p>
    </div>
  );
}

/**
 * What the assistant's panel shows (theme-assistant spec, section 5). `chat` is what `useAssistant`
 * returns; `onAdd` takes the text of one entry for the set, and `onChangeSquares` two lists of [row, col]
 * pairs, counted from 0: the squares to open, then those to blacken. `grid` is the document's. `area` is the
 * rectangle chosen on it, which App offers to choose while `onShown` last said true; `onPreviewFill` and
 * `onWriteFill` take the letters of a fill, `{row, col, letter}` counted from 0, and the first `null` for none, or
 * with them the squares a way out empties and blackens. `onTakeBack` takes the squares to empty, and
 * `onPlaceWords` the places tried, as `PlaceCards` gives them. While `editingPaused` a fill runs, the next step is
 * not read and `never` does nothing. `onVerdictsChanged` is told of each word rejected, or perhaps so, and `verdictsEpoch` counts
 * the changes of the verdicts, made here or elsewhere.
 */
export default function AssistantView({
  chat,
  grid,
  themeSet,
  onAdd,
  onChangeSquares,
  addDisabled,
  editingPaused = false,
  area = null,
  choosingArea = false,
  onChoosingArea,
  onClearArea,
  onShown,
  onPreviewFill,
  onWriteFill,
  onTakeBack,
  onVerdictsChanged,
  onPlaceWords,
  verdictsEpoch = 0,
}) {
  // The words `My verdicts` scores 0 or less: the cards of every turn mark them. A failed reading leaves the marks.
  const [rejected, setRejected] = useState(() => new Set());
  useEffect(() => {
    let isLatest = true;
    api.getVerdicts().then(
      ({ verdicts }) => {
        if (!isLatest) return;
        setRejected(new Set(verdicts.filter(({ score }) => score !== null && score <= 0).map(({ word }) => word)));
      },
      () => {}
    );
    return () => {
      isLatest = false;
    };
  }, [verdictsEpoch]);
  const noteRejected = (word) => {
    setRejected((words) => new Set(words).add(word));
    onVerdictsChanged?.();
  };
  const { turns, running, cost, notKept, conversationKey, draft, setDraft, send, sendCommand, stop, startOver, wordlists, minScore, anyScoreUpTo } = chat;
  const [status, setStatus] = useState(null); // { missing, commands, models, efforts, defaults } | { unreachable: true } | null while asked
  const endRef = useRef(null);
  // Whether the conversation's end was in sight when it was last scrolled, or a line of it opened: that fires no scroll.
  const atEndRef = useRef(true);
  const inputRef = useRef(null);
  const { line, current } = useNextStep({ grid, themeSet, wordlists, minScore, anyScoreUpTo, enabled: !editingPaused });

  const readStatus = useCallback(() => {
    setStatus(null);
    api.assistantStatus().then(
      ({ missing, commands, models, efforts, defaults }) =>
        setStatus({ missing, commands: commands ?? [], models: models ?? [], efforts, defaults }),
      () => setStatus({ unreachable: true })
    );
  }, []);
  useEffect(readStatus, [readStatus]);

  const { model, effort, setModel, setEffort } = chat;
  const models = status?.models ?? [];
  const efforts = status?.efforts ?? [];
  const lostModel = models.length > 0 && model !== null && !models.some(({ id }) => id === model);
  const lostEffort = models.length > 0 && effort !== null && !efforts.includes(effort);
  useEffect(() => {
    if (lostModel) setModel(null);
    if (lostEffort) setEffort(null);
  }, [lostModel, lostEffort, setModel, setEffort]);

  useEffect(() => {
    onShown?.(true);
    return () => onShown?.(false);
  }, [onShown]);

  const unavailable = turns[turns.length - 1]?.unavailable;
  useEffect(() => {
    if (unavailable) readStatus();
  }, [unavailable, readStatus]);

  // Before the browser paints: a scroll event between the longer conversation and its scroll would find the end out of sight.
  useLayoutEffect(() => {
    const last = turns[turns.length - 1];
    const isThinking = last?.parts[last.parts.length - 1]?.type === 'thinking';
    // Thinking arrives for a minute, and an earlier answer can be read meanwhile. Stop or a failure ends it there.
    if ((isThinking || last?.failure) && !atEndRef.current) return;
    endRef.current?.scrollIntoView({ block: 'end' });
    atEndRef.current = true;
  }, [turns, status]);
  // `What it considered` and the proposals come in as the answer ends.
  useLayoutEffect(() => {
    if (!running && atEndRef.current) endRef.current?.scrollIntoView({ block: 'end' });
  }, [running]);
  const noteWhereTheEndIs = ({ currentTarget: box }) => {
    atEndRef.current = box.scrollHeight - box.scrollTop - box.clientHeight <= 40;
  };

  // The button pressed goes away with the press, and the keyboard would be left nowhere.
  const thenType = (act) => () => {
    act();
    inputRef.current.focus();
  };

  const nextStep = (
    <NextStepLine
      line={line}
      canAsk={status?.missing?.length === 0}
      askOff={running || !current}
      onAsk={thenType(() => sendCommand({ label: line.text, next: { step: line.step, text: line.text } }))}
    />
  );

  const saveAsText = (
    <button
      type="button"
      disabled={running}
      onClick={() => downloadFile('assistant-conversation.txt', conversationText({ turns, cost }), 'text/plain')}
    >
      Save as text
    </button>
  );
  // The conversation is hidden while the assistant cannot run; its words can be had all the same.
  const saveAlone = turns.length > 0 && <div className="assistant-conversation-buttons">{saveAsText}</div>;

  if (!status) return <div className="assistant-view">{nextStep}</div>;
  if (status.unreachable) {
    return (
      <div className="assistant-view">
        {nextStep}
        <p className="assistant-note">The backend could not be reached.</p>
        <button type="button" className="assistant-button" onClick={readStatus}>
          Retry
        </button>
        {saveAlone}
      </div>
    );
  }
  if (status.missing.length > 0) {
    return (
      <div className="assistant-view">
        {nextStep}
        {status.missing.map((item) => (
          <p key={item} className="assistant-note">
            {MISSING[item]}
          </p>
        ))}
        {saveAlone}
      </div>
    );
  }

  // The set keeps a text without the blanks at its ends, as `addThemeLines` writes it.
  const texts = new Set((themeSet?.entries ?? []).map((entry) => entry.text.trim()));
  const inSet = (text) => texts.has(text.trim());
  const lacks = (command) => !hasWhatItNeeds(command, { draft, themeSet, grid, area });

  const shown = models.length > 0 && {
    model: models.find(({ id }) => id === model) ?? models.find(({ id }) => id === status.defaults.model),
    effort: lostEffort ? status.defaults.effort : (effort ?? status.defaults.effort),
  };
  const labelOf = (id) => models.find((offered) => offered.id === id)?.label ?? id;

  const now = { grid, lists: wordlists, minScore, anyScoreUpTo, verdictsEpoch };

  const onKeyDown = (e) => {
    // Enter also confirms a letter composed with an input method; that one is not a send.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };

  return (
    <div className="assistant-view">
      {nextStep}
      {turns.length > 0 && (
        <div className="assistant-conversation-buttons">
          {saveAsText}
          <button type="button" onClick={thenType(startOver)}>
            New conversation
          </button>
        </div>
      )}
      {cost !== null && cost !== undefined && (
        <p className="assistant-cost">{`This conversation so far: ${costOf(cost)}`}</p>
      )}
      {notKept && (
        <p className="assistant-cost">
          This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.
        </p>
      )}
      <div key={conversationKey} className="assistant-conversation" role="log" aria-label="Conversation" onScroll={noteWhereTheEndIs} onToggleCapture={noteWhereTheEndIs}>
        {turns.length === 0 && (
          <p className="assistant-note">
            Your messages, your theme set and your grid, with every message, are sent to Anthropic.
          </p>
        )}
        {turns.map((turn, index) => {
          const isRunning = running && index === turns.length - 1;
          const last = turn.parts[turn.parts.length - 1];
          const stretches = turn.parts.filter(isStretch);
          const present = isRunning && !turn.failure && isStretch(last);
          return (
            <div key={index} className="assistant-turn">
              <p className="assistant-message">
                {turn.command && <span className="assistant-command">{turn.command}</span>}
                {turn.message}
              </p>
              {turn.state && (
                // The grid's state is what the model was given with this message; a grid it could not read says so alone.
                <p className="assistant-state">{turn.state.read ? `Sent with it: ${turn.state.summary}` : turn.state.summary}</p>
              )}
              {(!isRunning || turn.failure) && stretches.length > 0 && (
                <details className="assistant-tool assistant-thinking">
                  <summary>What it considered</summary>
                  <Thinking stretches={stretches} />
                </details>
              )}
              {turn.parts.map((part, at) =>
                part.type === 'thinking' ? null : part.type === 'text' ? (
                  <p key={at} className="assistant-reply">
                    {boldParts(part.text).map(({ text, bold }, n) => (bold ? <strong key={n}>{text}</strong> : text))}
                  </p>
                ) : (
                  <React.Fragment key={at}>
                    <ToolRun run={part} />
                    {part.name === 'theme_report' && !part.failed && (
                      <Candidates
                        report={part.result}
                        setLength={turn.setLength}
                        inSet={inSet}
                        onAdd={onAdd}
                        addDisabled={addDisabled}
                        asSent={isAsCounted(turn, now)}
                        restored={turn.restored}
                      />
                    )}
                  </React.Fragment>
                )
              )}
              {present && (
                <div className="assistant-thinking" aria-live="off">
                  <Thinking stretches={[last]} />
                </div>
              )}
              {isRunning && !turn.failure && (turn.searching || (!present && last?.type !== 'text')) && (
                // After a look-up the reply comes whole, not as it is written, and more look-ups may come before it.
                <p className="assistant-note">
                  {turn.searching
                    ? 'Searching, up to a minute…'
                    : turn.parts.some((part) => part.type !== 'thinking')
                      ? 'Working on the answer. It will arrive in one piece.'
                      : 'Thinking…'}
                </p>
              )}
              {!turn.failure && !isRunning && (
                <>
                  <PlaceCards
                    turn={turn}
                    grid={grid}
                    asSent={isAsCounted(turn, now)}
                    onPreview={onPreviewFill}
                    onPlace={onPlaceWords}
                    addDisabled={addDisabled}
                  />
                  <TriedSquares turn={turn} grid={grid} lists={wordlists} minScore={minScore} anyScoreUpTo={anyScoreUpTo} verdictsEpoch={verdictsEpoch} onPreview={onPreviewFill} onChange={onChangeSquares} addDisabled={addDisabled} />
                  <FoundFills
                    turn={turn}
                    grid={grid}
                    lists={wordlists}
                    minScore={minScore}
                    anyScoreUpTo={anyScoreUpTo}
                    onPreview={onPreviewFill}
                    onWrite={onWriteFill}
                    addDisabled={addDisabled}
                    rejected={rejected}
                    onRejected={noteRejected}
                    onUnanswered={() => onVerdictsChanged?.()}
                    editingPaused={editingPaused}
                  />
                  <WaysOut
                    turn={turn}
                    grid={grid}
                    lists={wordlists}
                    minScore={minScore}
                    anyScoreUpTo={anyScoreUpTo}
                    verdictsEpoch={verdictsEpoch}
                    onPreview={onPreviewFill}
                    onTakeBack={onTakeBack}
                    onChangeSquares={onChangeSquares}
                    addDisabled={addDisabled}
                  />
                </>
              )}
              {turn.failure && (
                <p className="assistant-failure" role="alert">
                  {turn.failure}
                </p>
              )}
              {!isRunning && turn.model && (
                <p className="assistant-ran-on">{`${labelOf(turn.model)} · ${turn.effort} · ${costOf(turn.cost)}`}</p>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <div className="assistant-area">
        <ChosenArea area={area} choosing={choosingArea} onChoosing={onChoosingArea} onClear={onClearArea} />
      </div>
      {status.commands.length > 0 && (
        <div className="assistant-commands" role="group" aria-label="Commands">
          {status.commands.map((command) => (
            <button
              key={command.id}
              type="button"
              disabled={running || lacks(command)}
              title={lacks(command) ? LACKS[command.needs] : undefined}
              onClick={thenType(() => sendCommand(command))}
            >
              {command.label}
            </button>
          ))}
        </div>
      )}
      {shown && (
        <ModelAndEffort
          models={models}
          efforts={efforts}
          shown={shown}
          onModel={setModel}
          onEffort={setEffort}
          change={running ? null : costOfChange(turns, shown)}
        />
      )}
      <div className="assistant-input">
        <textarea
          ref={inputRef}
          aria-label="Message"
          placeholder="Ask about your theme or your grid"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {running ? (
          <button key="stop" type="button" className="assistant-button" onClick={thenType(stop)}>
            Stop
          </button>
        ) : (
          <button key="send" type="button" className="assistant-button" disabled={!draft.trim()} onClick={send}>
            Send
          </button>
        )}
      </div>
    </div>
  );
}
