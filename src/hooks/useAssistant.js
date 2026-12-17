import { useCallback, useRef, useState } from 'react';
import { sendAssistantTurn } from '../api/assistant';

const EMPTY_SET = { entries: [] };

/**
 * The theme assistant's chat, held by App so that closing the panel loses neither the conversation
 * nor a running turn (theme-assistant spec, section 5).
 *
 * `turns` is what the screen shows: { message, reply, failure }. What goes back to the model is the
 * conversation of the last turn that ended, untouched (section 4.1, rule 4).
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
    setTurns((all) => [...all, { message: draft, reply: '', failure: null }]);
    const changeLast = (change) =>
      setTurns((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change(all[all.length - 1]) }]);

    try {
      await sendAssistantTurn(
        { conversation: conversationRef.current, message: draft, size, theme: themeSet ?? EMPTY_SET, wordlists },
        (event) => {
          if (event.type === 'text') changeLast((turn) => ({ reply: turn.reply + event.text }));
          else if (event.type === 'done') conversationRef.current = event.conversation;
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
