import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePersistentState } from '../../hooks/usePersistentState';
import { paneWidths, parsePaneWidth } from '../../lib/paneWidths';

const KEY_STEP = 16;
const PanesContext = createContext(null);

/**
 * The app's frame, with the widths of its left and right panes (plan 2026-12-25-pane-widths).
 * They are held here and not in App: a drag then draws the two dividers again and not the whole page.
 */
export function Panes({ children }) {
  const [keptLeft, keepLeft] = usePersistentState('crossword_left_pane_width', null, { parse: parsePaneWidth });
  const [keptRight, keepRight] = usePersistentState('crossword_right_pane_width', null, { parse: parsePaneWidth });
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const panes = useMemo(() => {
    const { left, right } = paneWidths(windowWidth, keptLeft, keptRight);
    return { left: { ...left, keep: keepLeft }, right: { ...right, keep: keepRight } };
  }, [windowWidth, keptLeft, keptRight, keepLeft, keepRight]);

  return (
    <PanesContext.Provider value={panes}>
      <div
        className="xw-app"
        style={{ '--xw-left-pane': `${panes.left.width}px`, '--xw-right-pane': `${panes.right.width}px` }}
      >
        {children}
      </div>
    </PanesContext.Provider>
  );
}

/** The line on a pane's inner edge that changes its width. `side` is `left` or `right`. */
export function PaneDivider({ side }) {
  const { width, min, max, keep } = useContext(PanesContext)[side];
  const drag = useRef(null); // { x, width } where the drag began
  const outward = side === 'left' ? 1 : -1; // the way the line moves when the pane grows

  const widen = (from, by) => keep(Math.min(Math.max(from + by * outward, min), max));

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, width };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const moved = Math.round(e.clientX - drag.current.x);
    if (moved !== 0 || width !== drag.current.width) widen(drag.current.width, moved);
  };
  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') widen(width, -KEY_STEP);
    else if (e.key === 'ArrowRight') widen(width, KEY_STEP);
    else if (e.key === 'Home') keep(min);
    else if (e.key === 'End') keep(max);
    else if (e.key === 'Enter') keep(null);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={`xw-pane-divider xw-pane-divider-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Width of the ${side} pane`}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to change the width; double-click for the standard width"
      tabIndex={0}
      // The grid keeps the keyboard, so typing goes on after a drag; the Tab key reaches the line.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => keep(null)}
      onKeyDown={onKeyDown}
    />
  );
}
