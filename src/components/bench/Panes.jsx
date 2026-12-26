import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePersistentState } from '../../hooks/usePersistentState';
import { paneWidths, parsePaneWidth } from '../../lib/paneWidths';

const KEY_STEP = 16;
// Below this the rail has no room for an icon beside `Symmetry`.
const ICONS_FROM = 108;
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
    return {
      left: { ...left, kept: keptLeft, keep: keepLeft },
      right: { ...right, kept: keptRight, keep: keepRight },
    };
  }, [windowWidth, keptLeft, keptRight, keepLeft, keepRight]);

  return (
    <PanesContext.Provider value={panes}>
      <div
        className={`xw-app${panes.left.width < ICONS_FROM ? ' xw-rail-narrow' : ''}`}
        style={{ '--xw-left-pane': `${panes.left.width}px`, '--xw-right-pane': `${panes.right.width}px` }}
      >
        {children}
      </div>
    </PanesContext.Provider>
  );
}

/** The line on a pane's inner edge that changes its width. `side` is `left` or `right`. */
export function PaneDivider({ side }) {
  const { width, min, max, kept, keep } = useContext(PanesContext)[side];
  const drag = useRef(null); // { pointer, x, width, kept } where the drag began
  const outward = side === 'left' ? 1 : -1; // the way the line moves when the pane grows

  // A move that ends at the width shown before it leaves what was kept as it was: a window too narrow
  // for the kept width shows less of it (point 12).
  const move = (from, to) => keep(to === from.width ? from.kept : to);
  const moved = (from, by) => Math.min(Math.max(from + by * outward, min), max);

  // A second finger on the line, while the first drags it, is left out.
  const isOther = (e) => drag.current !== null && drag.current.pointer !== e.pointerId;

  const onPointerDown = (e) => {
    if (e.button !== 0 || isOther(e)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { pointer: e.pointerId, x: e.clientX, width, kept };
  };
  const onPointerMove = (e) => {
    if (!drag.current || isOther(e)) return;
    move(drag.current, moved(drag.current.width, Math.round(e.clientX - drag.current.x)));
  };
  const endDrag = (e) => {
    if (!isOther(e)) drag.current = null;
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const now = { width, kept };
    if (e.key === 'ArrowLeft') move(now, moved(width, -KEY_STEP));
    else if (e.key === 'ArrowRight') move(now, moved(width, KEY_STEP));
    else if (e.key === 'Home') move(now, min);
    else if (e.key === 'End') move(now, max);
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
      onLostPointerCapture={endDrag}
      onDoubleClick={() => keep(null)}
      onKeyDown={onKeyDown}
    />
  );
}
