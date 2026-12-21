import { useCallback, useEffect, useRef, useState } from 'react';
import { sendAssistantTurn } from '../api/assistant';
import { toCliStrings } from '../api/gridCodec';
import { hasWhatItNeeds } from '../lib/assistantNeeds';

const EMPTY_SET = { entries: [] };

// Section 4.4 of the theme-assistant spec: how a turn may end other than well.
const STOPS = {
  declined: 'The assistant declined to answer this.',
  cut: 'The answer was cut off: it reached the longest the assistant may write.',
  limit: 'The assistant stopped: it used its tools too many times without finishing. Ask for less at once.',
};
const notRemembered = (why) => `${why} This message and its answer are not remembered.`;

/** A turn's parts, in the order they came, with a piece of text added to the last text or begun after a tool run. */
function withText(parts, text) {
  const last = parts[parts.length - 1];
  return last?.type === 'text'
    ? [...parts.slice(0, -1), { type: 'text', text: last.text + text }]
    : [...parts, { type: 'text', text }];
}

/**
 * The theme assistant's chat, held by App so that closing the panel loses neither the conversation
 * nor a running turn (theme-assistant spec, section 5).
 *
 * `turns` is what the screen shows: { command, message, setLength, wordlists, parts, failure, unavailable },
 * `command` being the label of the command that sent the turn, if one did, `wordlists` the lists it was sent
 * with (the returned `wordlists` are those ticked now), a part being a text or a `tool` event,
 * and `unavailable` a refusal because the assistant cannot run. What goes back to
 * the model is the conversation of the last turn that ended well, untouched (section 4.1, rule 4).
 */
export function useAssistant({ size, grid, themeSet, wordlists, docEpoch }) {
  const [turns, setTurns] = useState([]);
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState('');
  const conversationRef = useRef(undefined);
  // The running turn's AbortController. A turn that is not this one any more changes nothing.
  const turnRef = useRef(null);

  // `command` is one of the status route's commands, or nothing for a message typed (spec section 4.6).
  const run = useCallback(async (command) => {
    const theme = themeSet ?? EMPTY_SET;
    // A report's entries after the first `setLength` are the model's candidates (spec section 4.6), whatever is added since.
    const setLength = theme.entries?.length ?? 0;
    if (turnRef.current || !hasWhatItNeeds(command, { draft, themeSet, grid })) return;
    const turn = new AbortController();
    turnRef.current = turn;
    setRunning(true);
    setDraft('');
    setTurns((all) => [
      ...all,
      { command: command?.label, message: draft, setLength, wordlists, parts: [], failure: null, unavailable: false },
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
          message: draft,
          size,
          grid: toCliStrings(grid),
          theme,
          wordlists,
        },
        (event) => {
          if (turn.signal.aborted) return;
          if (event.type === 'text') changeLast(({ parts }) => ({ parts: withText(parts, event.text) }));
          else if (event.type === 'tool') changeLast(({ parts }) => ({ parts: [...parts, event] }));
          else if (event.type === 'error') failure = notRemembered(event.message);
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
    if (turn.signal.aborted) failure = notRemembered('You stopped this answer.');
    if (!failure) return;
    changeLast(() => ({ failure, unavailable }));
    // A command sent with nothing typed has nothing to put back.
    setDraft((typed) => (!draft.trim() ? typed : typed.trim() ? `${draft}\n${typed}` : draft));
  }, [draft, size, grid, themeSet, wordlists]);

  const send = useCallback(() => run(), [run]);

  const stop = useCallback(() => turnRef.current?.abort(), []);

  const startOver = useCallback(() => {
    turnRef.current?.abort();
    turnRef.current = null;
    conversationRef.current = undefined;
    setRunning(false);
    setTurns([]);
  }, []);

  // Decision 36: a candidate row holds for the set its turn was sent with, so a new document starts a new conversation.
  const epochRef = useRef(docEpoch);
  useEffect(() => {
    if (epochRef.current === docEpoch) return;
    epochRef.current = docEpoch;
    startOver();
  }, [docEpoch, startOver]);

  return { turns, running, draft, setDraft, send, sendCommand: run, stop, startOver, wordlists };
}

export default useAssistant;
