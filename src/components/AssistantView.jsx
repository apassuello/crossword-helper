import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import './AssistantView.scss';

// Section 4.2 of the theme-assistant spec: what stops the assistant, and what to do about it.
const MISSING = {
  python: 'The assistant needs Python 3.10 or later: install it, then set the app up again with it.',
  package:
    'The assistant’s package is not installed: run pip install -r requirements-assistant.txt in the app’s venv, then start the app again.',
  credentials: 'There is no Anthropic API key: start the app with ANTHROPIC_API_KEY set, as the README shows.',
};

/** The Assistant view of the theme panel (theme-assistant spec, section 5). `chat` is what `useAssistant` returns. */
export default function AssistantView({ chat }) {
  const { turns, running, draft, setDraft, send } = chat;
  const [status, setStatus] = useState(null); // { missing } | { unreachable: true } | null while asked
  const endRef = useRef(null);

  const readStatus = useCallback(() => {
    setStatus(null);
    api.assistantStatus().then(
      ({ missing }) => setStatus({ missing }),
      () => setStatus({ unreachable: true })
    );
  }, []);
  useEffect(readStatus, [readStatus]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [turns, status]);

  if (!status) return <div className="assistant-view" />;
  if (status.unreachable) {
    return (
      <div className="assistant-view">
        <p className="assistant-note">The backend could not be reached.</p>
        <button type="button" className="assistant-button" onClick={readStatus}>
          Retry
        </button>
      </div>
    );
  }
  if (status.missing.length > 0) {
    return (
      <div className="assistant-view">
        {status.missing.map((item) => (
          <p key={item} className="assistant-note">
            {MISSING[item]}
          </p>
        ))}
      </div>
    );
  }

  const onKeyDown = (e) => {
    // Enter also confirms a letter composed with an input method; that one is not a send.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };

  return (
    <div className="assistant-view">
      <div className="assistant-conversation" role="log" aria-label="Conversation">
        {turns.length === 0 && (
          <p className="assistant-note">Your messages and your theme set are sent to Anthropic.</p>
        )}
        {turns.map((turn, index) => (
          <div key={index} className="assistant-turn">
            <p className="assistant-message">{turn.message}</p>
            {turn.reply && <p className="assistant-reply">{turn.reply}</p>}
            {!turn.reply && !turn.failure && running && index === turns.length - 1 && (
              <p className="assistant-note">Thinking…</p>
            )}
            {turn.failure && (
              <p className="assistant-failure" role="alert">
                {turn.failure}
              </p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="assistant-input">
        <textarea
          aria-label="Message"
          placeholder="Ask about your theme"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="assistant-button" disabled={running || !draft.trim()} onClick={send}>
          Send
        </button>
      </div>
    </div>
  );
}
