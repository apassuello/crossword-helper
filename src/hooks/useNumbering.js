/**
 * useNumbering — server-authoritative numbering + validation (Task 8B pure
 * helpers + Task 8C hook).
 *
 * The PURE building blocks (Task 8B): `localNumber` is the optimistic
 * client-side pass fired immediately on a structural edit for instant paint,
 * before the server's `/api/number` response (always wins on reconcile — see
 * gridCodec.applyNumbering) lands. `numberingMapFromGrid` derives the exposed
 * `"row,col"` map; `structuralSigOf` is the change detector.
 *
 * The HOOK (Task 8C): `useNumbering` wraps those helpers, detecting structural
 * changes via `structuralSigOf` and driving the optimistic → server-reconcile
 * flow with a 150ms debounce and a request token each for numbering and validation.
 *
 * The pure functions here are immutable (no input mutation), mirroring
 * gridCodec.applyNumbering's contract.
 *
 * Cell shape (frontend canonical): { letter, isBlack, number, isError, isThemeLocked, ... }
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings, applyNumbering } from '../api/gridCodec';
import { allSlots } from './useGridGeometry';

/**
 * Optimistic client-side numbering pass. Builds the set of word-start cells
 * from `allSlots` (across/down slot[0].cells[0]) rather than reimplementing
 * the legacy isStartOfAcrossWord/isStartOfDownWord predicates — this
 * guarantees the numbering agrees with `slotAt(...).number` by construction.
 *
 * Immutable: returns a brand-new grid (new rows, new cell objects); the
 * input `grid` is never mutated.
 *
 * @param {object[][]} grid
 * @returns {{ grid: object[][], numbering: Record<string, number> }}
 *   `numbering` keys are unparenthesized "row,col" strings (see plan Global
 *   Constraint 6 — NOT the server's "(r,c)" form).
 */
export function localNumber(grid) {
  const { across, down } = allSlots(grid);
  const starts = new Set();
  for (const s of [...across, ...down]) {
    const [r, c] = s.cells[0];
    starts.add(`${r},${c}`);
  }

  const numbering = {};
  let currentNumber = 1;

  const newGrid = grid.map((row, r) =>
    row.map((cell, c) => {
      const key = `${r},${c}`;
      if (starts.has(key)) {
        const n = currentNumber++;
        numbering[key] = n;
        return { ...cell, number: n };
      }
      return { ...cell, number: null };
    })
  );

  return { grid: newGrid, numbering };
}

/**
 * Extract a `{"row,col": number}` numbering map from a grid's `.number`
 * fields (e.g. after the server's `/api/number` response has been applied
 * via gridCodec.applyNumbering). Cells with no number are omitted.
 *
 * @param {object[][]} grid
 * @returns {Record<string, number>}
 */
export function numberingMapFromGrid(grid) {
  return Object.fromEntries(
    grid.flatMap((row, r) =>
      row.flatMap((cell, c) =>
        cell.number != null ? [[`${r},${c}`, cell.number]] : []
      )
    )
  );
}

/**
 * Structural signature of a grid: size + isBlack layout ONLY. Mirrors
 * `contentSigOf` (lib/contentSig) shape but deliberately excludes `.letter` and every
 * derived field (`.number`, `.isError`, `.isThemeLocked`, ...) — renumbering
 * must fire on black-square/size changes only, never on letter edits
 * (plan Global Constraint 3).
 *
 * @param {number} size
 * @param {object[][]|null} grid
 * @returns {string|null}
 */
export function structuralSigOf(size, grid) {
  if (!grid) return null;
  return JSON.stringify({
    size,
    cells: grid.map((row) => row.map((c) => c.isBlack)),
  });
}

const DEBOUNCE_MS = 150;

const validationSigOf = (cells, symmetry) => JSON.stringify([cells, symmetry]);

/**
 * useNumbering — the Task 8C hook. Server-authoritative numbering + validation,
 * layered on the pure helpers above (plan Task 8/F2, DD1–DD3 + concurrency
 * contract).
 *
 * On every STRUCTURAL grid edit (size or isBlack layout change, not a letter
 * edit, but for the lines below; see structuralSigOf / plan Global Constraint 3):
 *   1. Optimistic paint — `localNumber(grid)` → `setGrid` SYNCHRONOUSLY +
 *      `unverified=true`, for instant display before any round-trip (DD2).
 *   2. After a 150ms debounce, fire `/api/number` and `/api/grid/validate`
 *      together, each under its own request token. Rapid
 *      edits within the window coalesce to a single call pair.
 *   3. Each async branch first guards `if (token !== tokenRef.current) return;`
 *      so an out-of-order/stale resolution can neither reconcile nor toast.
 *
 * Both grid writes (the optimistic paint and the reconcile) are FUNCTIONAL updates
 * (`setGrid((prev) => ...)`), so neither can discard an update still pending in the same
 * tick: a value built from `gridRef` is queued after it and overwrites it. A letter typed
 * mid-flight survives the reconcile (applyNumbering rewrites only `.number`, plan Global
 * Constraint 2 — server wins on numbers). `gridRef.current` (refreshed every render) is
 * read only for the request payload and the exposed numbering map. The paren-key
 * `applyNumbering` stays internal; `numbering` is exposed as the unparenthesized
 * `"row,col"` map via `numberingMapFromGrid` (DD3).
 *
 * `unverified` tracks the numbering call ONLY (independent `.then`s, never
 * Promise.all): a numbering rejection keeps the optimistic numbers, flips
 * `unverified` true and toasts; a validation resolution surfaces
 * `violations = [...warnings, ...suggestions]`, and `counts`: the grid's word and three-letter
 * word counts as the CLI counts them, with the limits of its size (plan of 2026-12-18, item A,
 * docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md). `counts` carries the `size`
 * it was asked for, and stays until the next answer: a reader shows it only for that size.
 * `countsOutdated` is true while `counts` is for another pattern than the one on screen: from a
 * structural edit until its answer is in, and for as long as that answer fails or is not asked
 * (muted). The rail greys the figures then, so an old count never passes for a current one.
 *
 * A line about a short entry quotes its letters, and what it suggests is tried with the mirror squares the
 * `Symmetry` switch adds. So while there are violations, a letter edit or a turn of the switch asks for the
 * validation again, after the same wait, and for no numbering. Validation has a token of its own:
 * its newer answer must not discard numbers still on their way.
 *
 * `enabled` (default `true`) mutes both effects — no optimistic paint, no
 * API calls — while `false` (Task 11C: paused during a running/submitting
 * autofill, whose own `onGridUpdate` adds black squares mid-fill and would
 * otherwise churn numbering on a deliberately-incomplete grid). It joins the
 * effect's dependency array, so flipping it back to `true` re-fires against
 * the CURRENT `sig`, catching up any structural drift that accumulated while
 * muted — no special-casing needed beyond the dep-array re-fire.
 *
 * @param {{grid: object[][]|null, gridSize: number, setGrid: (g: object[][] | ((prev: object[][]) => object[][])) => void, pushToast: (t: {kind: string, key?: string, message: string}) => void, symmetryEnabled?: boolean, enabled?: boolean}} params
 * @returns {{numbering: Record<string, number>, violations: string[], unverified: boolean, invalidate: () => void,
 *   counts: {size: number, words: number, threeLetter: number|null,
 *     limits: {words: number|null, black: number|null, threeLetter: number|null}|null}|null,
 *   countsOutdated: boolean}}
 */
export function useNumbering({ grid, gridSize, setGrid, pushToast, symmetryEnabled, enabled = true }) {
  const [numbering, setNumbering] = useState({});
  const [violations, setViolations] = useState([]);
  const [unverified, setUnverified] = useState(false);
  const [counts, setCounts] = useState(null);
  const [countsSig, setCountsSig] = useState(null); // the structural signature `counts` answers

  // Latest grid, read at resolution time so a mid-flight letter edit survives.
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const symmetryRef = useRef(symmetryEnabled);
  symmetryRef.current = symmetryEnabled;

  // Monotonic request token — the newest structural edit always wins.
  const tokenRef = useRef(0);
  const validationTokenRef = useRef(0);
  const askedRef = useRef(null); // what the newest validation request was sent with, as `validationSig` has it

  const sig = useMemo(() => structuralSigOf(gridSize, grid), [gridSize, grid]);
  const validationSig = useMemo(
    () => (grid ? validationSigOf(toCliStrings(grid), symmetryEnabled) : null),
    [grid, symmetryEnabled]
  );

  // Validation: surfaces advisory violations and the counts, for the pattern `sig`.
  const askValidation = () => {
    const token = ++validationTokenRef.current;
    const cliGrid = toCliStrings(gridRef.current);
    const symmetry = symmetryRef.current;
    askedRef.current = validationSigOf(cliGrid, symmetry);
    api.validateGrid({ grid: cliGrid, gridSize, symmetry }).then(
      (resp) => {
        if (token !== validationTokenRef.current) return;
        setViolations([...(resp.warnings || []), ...(resp.suggestions || [])]);
        if (typeof resp.word_count === 'number') {
          const limits = resp.limits || null;
          setCounts({
            size: gridSize,
            words: resp.word_count,
            threeLetter: resp.three_letter_word_count ?? null,
            limits: limits && {
              words: limits.word_ceiling ?? null,
              black: limits.black_limit ?? null,
              threeLetter: limits.three_letter_words ?? null,
            },
          });
          setCountsSig(sig);
        }
      },
      () => {
        if (token !== validationTokenRef.current) return;
        pushToast({ kind: 'error', key: 'grid-validation', message: 'Grid validation failed.' });
      }
    );
  };

  useEffect(() => {
    // Muted (e.g. autofill running): no optimistic paint, no API calls.
    if (!enabled) return undefined;

    // Null sig = empty/initial grid: nothing to number, do not fire.
    if (sig === null) return undefined;

    // Bump the token PER EDIT (not at fire time): a later structural edit must
    // invalidate an already-in-flight prior call even when that prior timer has
    // ALREADY fired (its cleanup no-ops). Bumping inside the setTimeout would
    // leave tokenRef stale until timer2 fires, letting call1 wrongly reconcile
    // onto grid2 and falsely clear `unverified`. Newest edit always wins.
    const token = ++tokenRef.current;
    ++validationTokenRef.current;

    // 1. Optimistic paint — synchronous, before the debounce or any request.
    // Functional: a VALUE built from gridRef (the last render's grid) is queued after any
    // update still pending this tick and would discard it (a reload's restore was lost so).
    setGrid((prev) => localNumber(prev).grid);
    setUnverified(true);

    // 2. Debounced server reconcile + validation. The cleanup-clear coalesces
    //    rapid structural edits into a single fire; the captured `token` guards
    //    each async branch against a superseding edit.
    const handle = setTimeout(() => {
      const cliGrid = toCliStrings(gridRef.current);

      // Numbering — server wins; tracks `unverified`.
      api.numberGrid({ size: gridSize, grid: cliGrid }).then(
        (resp) => {
          if (token !== tokenRef.current) return;
          const map = resp.numbering || {};
          // The grid write is functional (never discards a pending update); the exposed map
          // is derived from the latest rendered grid, outside the updater (updaters stay pure).
          // It is not `map` itself: that is paren-keyed and may name cells outside the grid.
          setGrid((prev) => applyNumbering(prev, map));
          setNumbering(numberingMapFromGrid(applyNumbering(gridRef.current, map)));
          setUnverified(false);
        },
        () => {
          if (token !== tokenRef.current) return;
          setUnverified(true); // keep the optimistic numbers on-screen
          pushToast({ kind: 'error', message: 'Renumbering failed — showing local numbers.' });
        }
      );

      askValidation(); // independent of the numbering
    }, DEBOUNCE_MS);

    return () => clearTimeout(handle);
    // Fires on structural-signature change OR enabled flipping; grid/gridSize/
    // setGrid/pushToast are read via ref or are stable — see the concurrency
    // contract above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, enabled]);

  const hasLines = violations.length > 0;
  useEffect(() => {
    if (!enabled || !hasLines || validationSig === null) return undefined;
    const handle = setTimeout(() => {
      // A structural edit in the same wait has asked with these already.
      if (askedRef.current !== validationSig) askValidation();
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validationSig, hasLines, enabled]);

  // Increments the two tokens and nothing else, so every already-issued numbering /
  // validation resolution fails its token guard (used by the autofill Start so a
  // reconcile cannot land mid-run).
  const invalidate = useCallback(() => {
    ++tokenRef.current;
    ++validationTokenRef.current;
  }, []);

  return { numbering, violations, unverified, invalidate, counts, countsOutdated: counts !== null && countsSig !== sig };
}

export default useNumbering;
