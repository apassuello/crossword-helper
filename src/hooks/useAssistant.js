import { useCallback, useEffect, useRef, useState } from 'react';
import { sendAssistantTurn } from '../api/assistant';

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
 * `turns` is what the screen shows: { message, setLength, parts, failure, unavailable }, a part being a
 * text or a `tool` event, and `unavailable` a refusal because the assistant cannot run. What goes back to
 * the model is the conversation of the last turn that ended well, untouched (section 4.1, rule 4).
 */
export function useAssistant({ size, themeSet, wordlists, docEpoch }) {
  const [turns, setTurns] = useState([]);
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState('');
  const conversationRef = useRef(undefined);
  // The running turn's AbortController. A turn that is not this one any more changes nothing.
  const turnRef = useRef(null);

  const send = useCallback(async () => {
    if (turnRef.current || !draft.trim()) return;
    const turn = new AbortController();
    turnRef.current = turn;
    setRunning(true);
    setDraft('');
    const theme = themeSet ?? EMPTY_SET;
    // A report's entries after the first `setLength` are the model's candidates (spec section 4.6), whatever is added since.
    const setLength = theme.entries?.length ?? 0;
    setTurns((all) => [...all, { message: draft, setLength, parts: [], failure: null, unavailable: false }]);
    const changeLast = (change) =>
      setTurns((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change(all[all.length - 1]) }]);

    let failure = null;
    let unavailable = false;
    try {
      await sendAssistantTurn(
        { conversation: conversationRef.current, message: draft, size, theme, wordlists },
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
    setDraft((typed) => (typed.trim() ? `${draft}\n${typed}` : draft));
  }, [draft, size, themeSet, wordlists]);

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

  return { turns, running, draft, setDraft, send, stop, startOver };
}

export default useAssistant;
