import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { sendAssistantTurn } from '../api/assistant';
import { toCliStrings } from '../api/gridCodec';
import { numberLabel } from '../components/bench/FillCheckLine';
import { hasWhatItNeeds } from '../lib/assistantNeeds';
import { forget, keep, move, recall } from '../lib/assistantStore';
import { slotAt } from './useGridGeometry';
import { usePersistentState } from './usePersistentState';

const EMPTY_SET = { entries: [] };

// Section 4.4 of the theme-assistant spec: how a turn may end other than well.
const STOPS = {
  declined: 'The assistant declined to answer this.',
  cut: 'The answer was cut off: it reached the longest the assistant may write.',
  limit: 'The assistant stopped: it used its tools too many times without finishing. Ask for less at once.',
};
const notRemembered = (why) => `${why} This message and its answer are not remembered.`;

/** The squares with a theme lock, as [row, col] from 0 in reading order: an empty one too (`writeToggleThemeLock`). */
function lockedSquares(grid) {
  const squares = [];
  (grid ?? []).forEach((cells, row) =>
    cells.forEach((cell, col) => {
      if (cell.isThemeLocked) squares.push([row, col]);
    })
  );
  return squares;
}

/**
 * The label the app shows for the selected entry, as `RankedWords` and the clue list reach it: the number on the
 * first square of the word and its direction. A square alone in its direction is no entry (the number on it is
 * the other direction's), and a grid not yet numbered has no label to give.
 */
function selectedLabel(grid, selectedCell) {
  if (!grid || !selectedCell) return undefined;
  const { number, length } = slotAt(grid, selectedCell.row, selectedCell.col, selectedCell.direction || 'across');
  return length >= 2 && number ? numberLabel(number, selectedCell.direction || 'across') : undefined;
}

/** A turn's parts, in the order they came, with a piece of text or of thinking added to the last part if it is of that type, else begun. */
function withPiece(parts, { type, text }) {
  const last = parts[parts.length - 1];
  return last?.type === type
    ? [...parts.slice(0, -1), { type, text: last.text + text }]
    : [...parts, { type, text }];
}

/** What a turn ran on, a `usage` event added: its cost is that of all its requests, `tokens` the size of the last one. */
const withUsage = (turn, { model, effort, cost, input, output, cache_write: written, cache_read: read }) => ({
  model,
  effort,
  cost: (turn.cost ?? 0) + cost,
  tokens: input + output + written + read,
});

/**
 * The theme assistant's chat, held by App so that closing the panel loses neither the conversation
 * nor a running turn (theme-assistant spec, section 5).
 *
 * `area` is the rectangle chosen on the grid, `{top, left, bottom, right}` counted from 0, or null.
 *
 * `turns` is what the screen shows: { command, message, setLength, rows, wordlists, minScore, anyScoreUpTo, verdictsEpoch,
 * parts, failure, unavailable, state }, `state` being the `state` event the turn's message came with ({ summary, read }), absent until
 * it arrives, `command` being the label of the command that sent the turn, if one did, `rows` the grid it was sent with, a string per row, `wordlists` the lists, `minScore`
 * the minimum score and `anyScoreUpTo` the short-entry cut-off (`null` for none) it was sent with (the returned ones are
 * those in force now), `verdictsEpoch` how many changes of `My verdicts` there had been by then, a part being a text, a stretch of thinking or a `tool` event, and `unavailable` a refusal because the assistant cannot
 * run. `cost` is the dollars every `usage` event of the conversation has added up to, `null` before the first; it lives
 * and ends with the conversation. What goes back to the model is the conversation of the last turn that ended well,
 * untouched (section 4.1, rule 4).
 *
 * `model` and `effort` are the constructor's choice for the next turn, null for the backend's default, kept in this
 * browser for every document (Decision 62). A turn gets a `model`, `effort`, `cost` and `tokens` of its own from its
 * `usage` events, and none of them without one.
 *
 * `docId` is the open puzzle's id. The conversation is kept under it as each turn ends, so that a reload, or opening
 * the puzzle again in the same tab, brings it back, each of its turns then `restored`; `notKept` says that it did not
 * fit. Without `docId` nothing is kept. `conversationKey` changes when another conversation takes the screen.
 */
export function useAssistant({ size, grid, themeSet, wordlists, minScore = null, anyScoreUpTo = null, verdictsEpoch = 0, docEpoch, docId, selectedCell, area = null }) {
  const [turns, setTurns] = useState([]);
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState('');
  const [cost, setCost] = useState(null);
  const [notKept, setNotKept] = useState(false);
  const [model, setModel] = usePersistentState('crossword_assistant_model', null);
  const [effort, setEffort] = usePersistentState('crossword_assistant_effort', null);
  const [conversationKey, nextConversation] = useReducer((n) => n + 1, 0);
  const [endedTurns, noteTurnEnded] = useReducer((n) => n + 1, 0);
  const conversationRef = useRef(undefined);
  // The running turn's AbortController. A turn that is not this one any more changes nothing.
  const turnRef = useRef(null);

  // `command` is one of the status route's commands, or nothing for a message typed (spec section 4.6), or
  // `{ label, next }` to ask about the next step the app names, `next` being its `{ step, text }`.
  const run = useCallback(async (command) => {
    const theme = themeSet ?? EMPTY_SET;
    // A report's entries after the first `setLength` are the model's candidates (spec section 4.6), whatever is added since.
    const setLength = theme.entries?.length ?? 0;
    if (turnRef.current || !hasWhatItNeeds(command, { draft, themeSet, grid, area })) return;
    const sentGrid = toCliStrings(grid);
    const locked = lockedSquares(grid);
    const turn = new AbortController();
    turnRef.current = turn;
    setRunning(true);
    setDraft('');
    setTurns((all) => [
      ...all,
      { command: command?.label, message: draft, setLength, rows: sentGrid.map((row) => row.join('')), wordlists, minScore, anyScoreUpTo, verdictsEpoch, parts: [], failure: null, unavailable: false },
    ]);
    const changeLast = (change) =>
      setTurns((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change(all[all.length - 1]) }]);

    let failure = null;
    let unavailable = false;
    try {
      await sendAssistantTurn(
        {
          conversation: conversationRef.current,
          command: command?.id,
          next: command?.next,
          message: draft,
          size,
          grid: sentGrid,
          // What the grid says to the model with this message: absent means none (the backend's contract).
          locked: locked.length > 0 ? locked : undefined,
          selected: selectedLabel(grid, selectedCell),
          ...(area ? { area } : {}),
          theme,
          wordlists,
          ...(minScore !== null ? { min_score: minScore } : {}),
          ...(anyScoreUpTo !== null ? { any_score_up_to: anyScoreUpTo } : {}),
          ...(model !== null ? { model } : {}),
          ...(effort !== null ? { effort } : {}),
        },
        (event) => {
          if (turn.signal.aborted) return;
          if (event.type === 'text' || event.type === 'thinking') changeLast(({ parts }) => ({ parts: withPiece(parts, event) }));
          else if (event.type === 'searching') changeLast(() => ({ searching: true }));
          else if (event.type === 'tool') changeLast(({ parts }) => ({ parts: [...parts, event], searching: false }));
          else if (event.type === 'state') changeLast(() => ({ state: { summary: event.summary, read: event.read } }));
          else if (event.type === 'usage') {
            setCost((sum) => (sum ?? 0) + event.cost);
            changeLast((last) => withUsage(last, event));
          } else if (event.type === 'error') failure = notRemembered(event.message);
          else if (event.type === 'done' && event.stop === 'end') conversationRef.current = event.conversation;
          else if (event.type === 'done') failure = notRemembered(STOPS[event.stop] ?? 'The assistant did not finish.');
        },
        turn.signal
      );
    } catch (error) {
      if (error.code === 'NETWORK') failure = 'The backend could not be reached.';
      else if (error.code === 'CUT_OFF') failure = notRemembered(error.message);
      else failure = error.message;
      unavailable = error.status === 503;
    }
    if (turnRef.current !== turn) return;
    turnRef.current = null;
    setRunning(false);
    noteTurnEnded();
    if (turn.signal.aborted) failure = notRemembered('You stopped this answer.');
    if (!failure) return;
    changeLast(() => ({ failure, unavailable }));
    // A command sent with nothing typed has nothing to put back.
    setDraft((typed) => (!draft.trim() ? typed : typed.trim() ? `${draft}\n${typed}` : draft));
  }, [draft, size, grid, themeSet, wordlists, minScore, anyScoreUpTo, verdictsEpoch, selectedCell, area, model, effort]);

  const send = useCallback(() => run(), [run]);

  const stop = useCallback(() => turnRef.current?.abort(), []);

  const clear = useCallback(() => {
    turnRef.current?.abort();
    turnRef.current = null;
    conversationRef.current = undefined;
    setRunning(false);
    setTurns([]);
    setCost(null);
    setNotKept(false);
    nextConversation();
  }, []);

  const startOver = useCallback(() => {
    clear();
    if (docId) forget(docId);
  }, [clear, docId]);

  // The document the turns belong to. The first effect stays before the second: on the render that replaces the
  // document, a turn that has just ended is still kept under the id it belongs to.
  const ownerRef = useRef({ docEpoch, docId });
  useEffect(() => {
    const owner = ownerRef.current.docId;
    if (!owner || turns.length === 0) return;
    setNotKept(!keep(owner, { turns, conversation: conversationRef.current, cost }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each turn that ends, not for each piece of it
  }, [endedTurns]);

  // Decision 36: a candidate row holds for the set its turn was sent with, so a conversation stays with its puzzle.
  useEffect(() => {
    const owner = ownerRef.current;
    if (owner.docEpoch === docEpoch && owner.docId === docId) return;
    ownerRef.current = { docEpoch, docId };
    if (owner.docEpoch === docEpoch) {
      if (owner.docId && docId) move(owner.docId, docId);
      return;
    }
    clear();
    const kept = docId ? recall(docId) : null;
    if (!kept) return;
    conversationRef.current = kept.conversation;
    setTurns(kept.turns.map((turn) => ({ ...turn, restored: true })));
    setCost(kept.cost);
  }, [docEpoch, docId, clear]);

  return { turns, running, cost, notKept, conversationKey, model, effort, setModel, setEffort, draft, setDraft, send, sendCommand: run, stop, startOver, wordlists, minScore, anyScoreUpTo };
}

export default useAssistant;
