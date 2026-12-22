import React, { useEffect, useRef, useState } from 'react';

const keepFocus = (e) => e.preventDefault();

/** The line under the grid that offers the theme entries that fit opposite the word just placed; none, no line. */
export default function PartnerSlotLine({ slot, onPlace, onPreview, onHide }) {
  const [pointed, setPointed] = useState(null); // the word whose button is pointed at
  const focusedRef = useRef(false); // one of the buttons has the keyboard focus

  // Buttons that go away send no leave or blur event.
  useEffect(() => setPointed(null), [slot]);
  const entry = slot?.entries.find((e) => e.word === pointed);
  useEffect(() => {
    if (!entry) return undefined;
    onPreview({ ...slot.place, word: entry.word, added_black_squares: entry.black_squares });
    return () => onPreview(null);
  }, [slot, entry, onPreview]);

  useEffect(() => {
    if (slot || !focusedRef.current) return;
    focusedRef.current = false;
    document.querySelector('.xw-grid-focus')?.focus();
  }, [slot]);

  const line = slot && (
    <div
      className="xw-partner-slot-line"
      role="group"
      aria-label="Partner slot"
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
      }}
    >
      <span>Faces {slot.word}:</span>
      {slot.entries.map(({ word }) => (
        <button
          key={word}
          type="button"
          className="xw-ghost-btn"
          onMouseDown={keepFocus}
          onMouseEnter={() => setPointed(word)}
          onMouseLeave={() => setPointed(null)}
          onKeyUp={(e) => e.key === 'Tab' && setPointed(word)}
          onBlur={() => setPointed((p) => (p === word ? null : p))}
          onClick={() => onPlace({ ...slot.place, word })}
        >
          {word}
        </button>
      ))}
      <button
        type="button"
        className="xw-ghost-btn"
        aria-label="Hide the partner slot"
        title="Hide the partner slot"
        onMouseDown={keepFocus}
        onClick={onHide}
      >
        ×
      </button>
    </div>
  );
  // A screen reader announces what comes into a live region that is on the page already.
  return <div aria-live="polite">{line}</div>;
}
