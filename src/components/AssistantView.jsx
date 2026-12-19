import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { hasWhatItNeeds } from '../lib/assistantNeeds';
import { STATUS_TEXT } from '../lib/themeStatus';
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
};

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

/** The entries of a report after those of the set it was asked with (theme-assistant spec, section 4.6). */
function Candidates({ report, setLength, inSet, onAdd, addDisabled }) {
  const candidates = report.entries.slice(setLength);
  if (candidates.length === 0) return null;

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
          <span className="assistant-entry-status">{statusOf(entry)}</span>
          {!CANNOT_BE_ADDED.includes(entry.status) &&
            (inSet(entry.text) ? (
              <span className="assistant-entry-added">in your set</span>
            ) : (
              <button type="button" disabled={addDisabled} onClick={() => onAdd(entry.text)}>
                Add to set
              </button>
            ))}
        </li>
      ))}
    </ul>
  );
}

/**
 * The squares that the last look of a turn tried in the grid, mirror squares among them. A look that tried none
 * offers none: the assistant ends on one when it proposes no square after all.
 */
function TriedSquares({ turn, grid, onAdd, addDisabled }) {
  const looks = turn.parts.filter((part) => part.name === 'grid_report' && !part.failed);
  const squares = looks[looks.length - 1]?.result.added ?? [];
  if (squares.length === 0) return null;
  return (
    <div className="assistant-squares">
      <p>{squares.map(({ row, col }) => `Row ${row}, column ${col}.`).join(' ')}</p>
      {squares.every(({ row, col }) => grid?.[row - 1]?.[col - 1]?.isBlack) ? (
        <span className="assistant-entry-added">in your grid</span>
      ) : (
        <button type="button" disabled={addDisabled} onClick={() => onAdd(squares.map(({ row, col }) => [row - 1, col - 1]))}>
          Add these squares
        </button>
      )}
    </div>
  );
}

/**
 * The Assistant view of the theme panel (theme-assistant spec, section 5). `chat` is what `useAssistant`
 * returns; `onAdd` takes the text of one entry for the set, and `onAddSquares` [row, col]
 * pairs, counted from 0, to blacken. `grid` is the document's.
 */
export default function AssistantView({ chat, grid, themeSet, onAdd, onAddSquares, addDisabled }) {
  const { turns, running, draft, setDraft, send, sendCommand, stop, startOver } = chat;
  const [status, setStatus] = useState(null); // { missing, commands } | { unreachable: true } | null while asked
  const endRef = useRef(null);
  const inputRef = useRef(null);

  const readStatus = useCallback(() => {
    setStatus(null);
    api.assistantStatus().then(
      ({ missing, commands }) => setStatus({ missing, commands: commands ?? [] }),
      () => setStatus({ unreachable: true })
    );
  }, []);
  useEffect(readStatus, [readStatus]);

  const unavailable = turns[turns.length - 1]?.unavailable;
  useEffect(() => {
    if (unavailable) readStatus();
  }, [unavailable, readStatus]);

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

  // The set keeps a text without the blanks at its ends, as `addThemeLines` writes it.
  const texts = new Set((themeSet?.entries ?? []).map((entry) => entry.text.trim()));
  const inSet = (text) => texts.has(text.trim());
  const lacks = (command) => !hasWhatItNeeds(command, { draft, themeSet, grid });

  const onKeyDown = (e) => {
    // Enter also confirms a letter composed with an input method; that one is not a send.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    send();
  };

  // The button pressed goes away with the press, and the keyboard would be left nowhere.
  const thenType = (act) => () => {
    act();
    inputRef.current.focus();
  };

  return (
    <div className="assistant-view">
      {turns.length > 0 && (
        <button type="button" className="assistant-start-over" onClick={thenType(startOver)}>
          New conversation
        </button>
      )}
      <div className="assistant-conversation" role="log" aria-label="Conversation">
        {turns.length === 0 && (
          <p className="assistant-note">
            Your messages, your theme set and, when the assistant looks at it, your grid are sent to Anthropic.
          </p>
        )}
        {turns.map((turn, index) => (
          <div key={index} className="assistant-turn">
            <p className="assistant-message">
              {turn.command && <span className="assistant-command">{turn.command}</span>}
              {turn.message}
            </p>
            {turn.parts.map((part, at) =>
              part.type === 'text' ? (
                <p key={at} className="assistant-reply">
                  {part.text}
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
                    />
                  )}
                </React.Fragment>
              )
            )}
            {running && index === turns.length - 1 && !turn.failure && turn.parts[turn.parts.length - 1]?.type !== 'text' && (
              // After a look-up the reply comes whole, not as it is written, and more look-ups may come before it.
              <p className="assistant-note">
                {turn.parts.length > 0 ? 'Working on the answer. It will arrive in one piece.' : 'Thinking…'}
              </p>
            )}
            {!turn.failure && !(running && index === turns.length - 1) && (
              <TriedSquares turn={turn} grid={grid} onAdd={onAddSquares} addDisabled={addDisabled} />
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
