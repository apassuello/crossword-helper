import { useCallback, useRef, useState } from 'react';
import { sendAssistantTurn } from '../api/assistant';

const EMPTY_SET = { entries: [] };

const TOO_MANY_ROUNDS = 'The assistant stopped: it used its tools too many times without finishing. Ask for less at once.';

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
 * `turns` is what the screen shows: { message, setLength, parts, failure }, a part being a text or a
 * `tool` event. What goes back to the model is the conversation of the last turn that ended, untouched
 * (section 4.1, rule 4).
 */
export function useAssistant({ size, themeSet, wordlists }) {
  const [turns, setTurns] = useState([]);
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState('');
  const runningRef = useRef(false);
  const conversationRef = useRef(undefined);

  const send = useCallback(async () => {
    if (runningRef.current || !draft.trim()) return;
    runningRef.current = true;
    setRunning(true);
    setDraft('');
    const theme = themeSet ?? EMPTY_SET;
    // A report's entries after the first `setLength` are the model's candidates (spec section 4.6), whatever is added since.
    setTurns((all) => [...all, { message: draft, setLength: theme.entries?.length ?? 0, parts: [], failure: null }]);
    const changeLast = (change) =>
      setTurns((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change(all[all.length - 1]) }]);

    try {
      await sendAssistantTurn(
        { conversation: conversationRef.current, message: draft, size, theme, wordlists },
        (event) => {
          if (event.type === 'text') changeLast((turn) => ({ parts: withText(turn.parts, event.text) }));
          else if (event.type === 'tool') changeLast((turn) => ({ parts: [...turn.parts, event] }));
          else if (event.type === 'done' && event.stop === 'end') conversationRef.current = event.conversation;
          else if (event.type === 'done') changeLast(() => ({ failure: TOO_MANY_ROUNDS }));
          else if (event.type === 'error') changeLast(() => ({ failure: event.message }));
        }
      );
    } catch (error) {
      const failure = error.code === 'NETWORK' ? 'The backend could not be reached.' : error.message;
      changeLast(() => ({ failure }));
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [draft, size, themeSet, wordlists]);

  return { turns, running, draft, setDraft, send };
}

export default useAssistant;
