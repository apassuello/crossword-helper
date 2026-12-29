import React, { useState, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
// react-hot-toast's <Toaster> is intentionally KEPT: ThemeWordsPanel
// still calls toast.* directly. App's own toasts were
// migrated to the bench ToastProvider (pushToast); the default `toast` import is gone.
import { Toaster } from 'react-hot-toast';
import { api } from './api/client';
import { useHealth } from './hooks/useHealth';
import { usePersistentState } from './hooks/usePersistentState';
import { useSaveMachine } from './hooks/useSaveMachine';
import { useAutofillMachine, LIVE_STATES } from './hooks/useAutofillMachine';
import { useUndoHistory } from './hooks/useUndoHistory';
import { useClueReconcile } from './hooks/useClueReconcile';
import { useAssistant } from './hooks/useAssistant';
import { useToasts } from './components/bench/Toast';
import { mirrorOf, slotAt } from './hooks/useGridGeometry';
import { useNumbering, localNumber, numberingMapFromGrid } from './hooks/useNumbering';
import { useFillCheck } from './hooks/useFillCheck';
import { useNextStep } from './hooks/useNextStep';
import { useSquareLetters } from './hooks/useSquareLetters';
import { setKeyOf, useThemeListFile } from './hooks/useThemeListFile';
import { useAreaFill } from './hooks/useAreaFill';
import { useAreaWords } from './hooks/useAreaWords';
import { usePartnerSlot } from './hooks/usePartnerSlot';
import { writeAreaLetters } from './lib/areaFill';
import { placementPreviewOf } from './lib/placementPreview';
import { conflictText } from './lib/conflictText';
import { mintDocId } from './lib/docId';
import { move as moveConversation } from './lib/assistantStore';
import storage from './lib/storage';
import { toSavedGrid, normalizeSavedGrid, toCliStrings } from './api/gridCodec';
import {
  writeLetter,
  writeToggleBlack,
  writeTriedPlaces,
  writeTriedSquares,
  writeTakenBack,
  opensMarkedThemeWordEnd,
  writeToggleThemeLock,
  themeWordAt,
  letterRunAt,
  letterSquareAt,
  endsMissMirror,
  squaresSigOf,
  writeToggleThemeWord,
  writePatternWord,
  writeAppliedTheme,
  countAppliedThemeCells,
  writeImportedGrid,
  writeCleanedGrid,
  applyVerifyErrors,
  planClean,
  clearAllErrors,
  canToggleBlack,
  documentHasContent,
  themeSetOf,
  addThemeLines,
  addThemeEntries,
  removeAllThemeEntries,
  putThemeEntriesBack,
  removeThemeEntry,
  setThemeEntryAside,
  bringThemeEntryBack,
  withMarkedThemeWord,
  toggleThemeRevealer,
  toggleThemeCentre,
  toggleThemeMust,
  setThemeTitle,
} from './lib/gridEdits';
import { TopBar } from './components/bench/TopBar';
import SaveNamePrompt from './components/bench/SaveNamePrompt';
import { ToolRail } from './components/bench/ToolRail';
import { PaneDivider, Panes } from './components/bench/Panes';
import ReviewList from './components/bench/ReviewList';
import CrosswordGrid from './components/bench/CrosswordGrid';
import RestoreBanner from './components/bench/RestoreBanner';
import InlineConfirm from './components/bench/InlineConfirm';
import RankedWords from './components/bench/RankedWords';
import WordPlaces from './components/WordPlaces';
import ChosenArea from './components/ChosenArea';
import { emptiedMessage, emptyQuestion, planEmpty, writeEmptied } from './lib/emptyGrid';
import GridHintLine from './components/bench/GridHintLine';
import FillCheckLine from './components/bench/FillCheckLine';
import ProcedureBlock from './components/bench/ProcedureBlock';
import ThemeWordButton from './components/bench/ThemeWordButton';
import PartnerSlotLine from './components/bench/PartnerSlotLine';
import GridPanel from './components/bench/GridPanel';
import { flipRefusal, swapRefusal } from './components/bench/RepairMoves';
import { IMPORT_MIN_SIZE, IMPORT_MAX_SIZE } from './lib/gridSizes';
import PatternMatcher from './components/PatternMatcher';
import AutofillPanel from './components/bench/AutofillPanel';
import ExportPanel from './components/ExportPanel';
import ImportPanel from './components/ImportPanel';
import WordListPanel from './components/WordListPanel';
import ThemeWordsPanel from './components/ThemeWordsPanel';
import AssistantView from './components/AssistantView';
import CluesPanel from './components/CluesPanel';
import { contentSigOf, docSigOf } from './lib/contentSig';
import { applyCommit, applyKeep, applyDelete, parseClueKey } from './lib/clues';
import { flipGrid, swapThemeWords } from './lib/gridMoves';
import './styles/App.scss';

// Which lists decide whether an entry is "valid". Verify paints cells red from
// this, and Clean clears exactly those cells — so both calls MUST pass the same
// selection. They used to disagree (verify sent this list, clean sent nothing
// and got every installed list merged), which left red cells sitting on the
// grid after a clean reported success. (#102) The selection is the one ticked
// in Autofill's Word Lists, held here so it outlives the panel; nothing ticked
// falls back to the shipped list, never to [] (which would let the server choose).
// `listsWithTheme` adds the open grid's theme list for both.
const DEFAULT_WORDLISTS = ['comprehensive'];
const validationWordlists = (selected) => (selected.length > 0 ? selected : DEFAULT_WORDLISTS);
/** The ticked lists as stored; anything but an array of names throws, which counts as nothing stored. */
const parseWordlists = (raw) => {
  const names = JSON.parse(raw);
  if (!Array.isArray(names) || !names.every((name) => typeof name === 'string')) throw new TypeError('not a list of names');
  return names;
};
/** The remembered minimum score: a whole number from 0 to 100, and anything else counts as nothing stored. */
const DEFAULT_MIN_SCORE = 30;
const parseMinScore = (raw) => {
  const figure = JSON.parse(raw);
  return Number.isInteger(figure) && figure >= 0 && figure <= 100 ? figure : DEFAULT_MIN_SCORE;
};
/** The remembered short-entry cut-off: a whole number from 0 to 25 (0 is none), and anything else counts as none. */
const parseAnyScoreUpTo = (raw) => {
  const length = JSON.parse(raw);
  return Number.isInteger(length) && length >= 0 && length <= 25 ? length : 0;
};
// Value-stable key of the ticked lists Verify and Clean send (ticks append, so equal selections have
// equal order); a string, so effects and guards compare by value, never by array identity.
const listsKey = (selected) => validationWordlists(selected).join('\n');
// Decision 7 (theme list file design): Verify and Clean read the open grid's theme list too, ticked or not.
const listsWithTheme = (selected, themeList) => [
  ...new Set([...validationWordlists(selected), ...(themeList ? [themeList] : [])]),
];

/**
 * A stored entry becomes the live document only if `size` is an integer the importer accepts
 * (`IMPORT_MIN_SIZE`..`IMPORT_MAX_SIZE`: a saved import may be any of them), `grid` is a
 * `size`×`size` array of rows and every cell is a non-null object. Anything else would crash
 * `allSlots` (ragged rows) or `normalizeCell` (a null cell) after the adoption had started.
 * The spec (0.2.8 §3.4, G#77 App.jsx:264) requires the entry to be validated before adoption
 * but names no size rule; the size rule is the plan's, Task 6.20 (amended by Phase 6R I2).
 *
 * Implements Decision 5 (clue-authoring spec 0.1.4, section 1), section 3.5 "Saved document":
 * `clues`, when present, must be a plain object whose every value is an object with a string
 * `text` and a string `answer` (`null` and arrays are present and not adoptable). The key format
 * is not checked.
 */
export function isAdoptableEntry(entry) {
  if (!entry || !Number.isInteger(entry.size)) return false;
  if (entry.size < IMPORT_MIN_SIZE || entry.size > IMPORT_MAX_SIZE) return false;
  const { grid, size, clues } = entry;
  if (clues !== undefined) {
    if (clues === null || typeof clues !== 'object' || Array.isArray(clues)) return false;
    const wellFormed = Object.values(clues).every(
      (v) =>
        v !== null &&
        typeof v === 'object' &&
        typeof v.text === 'string' &&
        typeof v.answer === 'string'
    );
    if (!wellFormed) return false;
  }
  return (
    Array.isArray(grid) &&
    grid.length === size &&
    grid.every(
      (row) =>
        Array.isArray(row) &&
        row.length === size &&
        row.every((cell) => cell !== null && typeof cell === 'object' && !Array.isArray(cell))
    )
  );
}

function App() {
  const [gridSize, setGridSize] = useState(15);
  const [grid, setGrid] = useState(null);
  // Decision 5 (clue-authoring spec 0.1.4, section 1): clue state lives in the document, beside the
  // grid: saved in `doc`, undone through `useUndoHistory` and dirty-tracked by the document
  // signature. `{ [key]: { text, answer } }`, see lib/clues.
  const [clues, setClues] = useState({});
  // Decision 6 (milestone-1 spec, section 3): the theme set the constructor is developing is
  // document state beside `clues`: saved in `doc` (only when there is a set), replaced by a load in
  // the Theme panel, by Open saved, by New grid and by an import. `null` is no set. It is NOT in
  // `docSigOf` or the undo history (owner ruling): undo and redo leave it alone, and unsaved state
  // for it is the second comparison `themeSetKey !== savedThemeSig` below.
  const [themeSet, setThemeSet] = useState(null);
  const themeSetRef = useRef(themeSet);
  themeSetRef.current = themeSet;
  // Counts document replacements (New grid, size change, Open, import). It keys the Clues panel and
  // is bound into the handlers the panel is given, so a draft typed in a replaced document is
  // dropped, never committed into its successor (spec section 5.4).
  const [docEpoch, setDocEpoch] = useState(0);
  const docEpochRef = useRef(0);
  const [selectedCell, setSelectedCell] = useState(null);
  // The ticked lists: one set for the whole app (owner, 2026-12-19), remembered across a reload
  // (owner, 2026-12-17).
  const [autofillWordlists, setAutofillWordlists] = usePersistentState('crossword_ticked_wordlists', DEFAULT_WORDLISTS, {
    parse: parseWordlists,
  });
  // The Autofill slider's figure, remembered across a reload; the live checks count only words of
  // that score or more when `checksAtMinScore` is ticked (a box beside the line under the grid, off
  // until then). `checkMinScore` is what they are asked with: null counts every word.
  const [minScore, setMinScore] = usePersistentState('crossword_min_score', DEFAULT_MIN_SCORE, { parse: parseMinScore });
  const [checksAtMinScore, setChecksAtMinScore] = usePersistentState('crossword_checks_at_min_score', false);
  const checkMinScore = checksAtMinScore ? minScore : null;
  // Entries of this many letters or fewer count every word whatever the minimum (0: none). Asked with only
  // while the box is ticked and a length is chosen: `checkAnyScoreUpTo` null sends nothing.
  const [anyScoreUpTo, setAnyScoreUpTo] = usePersistentState('crossword_any_score_up_to', 0, { parse: parseAnyScoreUpTo });
  const checkAnyScoreUpTo = checksAtMinScore && anyScoreUpTo > 0 ? anyScoreUpTo : null;
  const [currentTool, setCurrentTool] = useState('edit'); // edit, search, autofill, clues, lists, import, export
  const [showThemePanel, setShowThemePanel] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  // Black-square symmetry toggle, persisted (JSON boolean). usePersistentState
  // lazy-inits from storage, so a stored `false` survives reload (previously a
  // mount-race reset it to true on every load).
  const [symmetryEnabled, setSymmetryEnabled] = usePersistentState('crossword_symmetry_enabled', true);
  // The live fill check's switch (milestone 2 core plan), on until switched off, persisted likewise.
  const [fillCheckEnabled, setFillCheckEnabled] = usePersistentState('crossword_fill_check_enabled', true);
  // Save machine (Task 7). `docId` is the doc's stable identity: minted at app
  // start and re-minted when a whole new grid is created (init/resize/import),
  // never on an edit, so the machine's F10 reset fires for "new grid" but not
  // for typing. It is a minted id, not a counter: a counter restarts on every
  // load and so cannot key a save.
  // `savedSig` is the content signature considered clean (set on fresh grids and
  // after a successful save); dirtiness is `contentSig !== savedSig` or a theme set that differs
  // from `savedThemeSig` (below).
  const [docId, setDocId] = useState(mintDocId);
  const [savedSig, setSavedSig] = useState(null);
  // Decision 6 (milestone-1 spec, section 3): the theme set's own clean point, set wherever
  // `savedSig` is set. The set is compared without its list's name, which the app adds by itself: storing it
  // must not make a grid opened only to look unsaved (owner, 2026-12-27).
  const [savedThemeSig, setSavedThemeSig] = useState(setKeyOf(null));
  // UI dark mode (Task 6), persisted as 'dark'/'light'. usePersistentState owns
  // the lazy-init + persistence (see its mount-race note); the effect below only
  // applies the theme to the document.
  const [dark, setDark] = usePersistentState('xw_theme', false, {
    parse: (v) => v === 'dark',
    serialize: (v) => (v ? 'dark' : 'light'),
  });

  const health = useHealth();
  // A remembered list may have been deleted since, and the fill check sends these names without the
  // Autofill panel, which drops unknown ones too, ever being opened. Asked once at the start, and
  // again when the server comes online if that failed. An empty answer drops nothing; when every
  // remembered list is gone, the shipped one is ticked.
  const listsCheckedRef = useRef(autofillWordlists.every((name) => DEFAULT_WORDLISTS.includes(name)));
  useEffect(() => {
    if (listsCheckedRef.current) return undefined;
    let cancelled = false;
    api.getWordlists().then(
      (res) => {
        const known = new Set(((res && res.wordlists) || []).map((wl) => wl.key || wl.name));
        if (cancelled || known.size === 0) return;
        listsCheckedRef.current = true;
        setAutofillWordlists((prev) => {
          const kept = prev.filter((name) => known.has(name));
          if (kept.length === prev.length) return prev;
          return kept.length > 0 ? kept : DEFAULT_WORDLISTS;
        });
      },
      () => {}
    );
    return () => { cancelled = true; };
  }, [health.online, setAutofillWordlists]);
  const { pushToast } = useToasts();

  // Autofill lifecycle (Task 11, F3). Owns start/SSE-progress/done/failed/
  // cancelled/paused; App only threads grid/gridSize in and applies the
  // machine's grid updates back via onGridUpdate. Must precede `useNumbering`
  // below, which gates on `autofill.state`.
  // `invalidateNumberingRef` lets onStart reach useNumbering's `invalidate` although the
  // hook is called after this one (see above); it is filled in right after useNumbering.
  const invalidateNumberingRef = useRef(() => {});
  // Likewise `recordRunRef` lets the machine report a committed run to the undo history, which
  // is built below (it needs `editingPausedRef`, derived from the machine's state).
  const recordRunRef = useRef(() => {});
  const autofill = useAutofillMachine({
    grid,
    gridSize,
    docId,
    onGridUpdate: (updater) => setGrid(updater),
    onStart: () => invalidateNumberingRef.current(),
    onToast: pushToast,
    onRunCommitted: (before) => recordRunRef.current(before),
  });

  // D1 (novice-readiness spec 0.2.6 section 2.3): while a run is live no grid writer
  // runs except the machine's own onGridUpdate. `editingPaused` drives the disabled
  // controls at render time; `editingPausedRef` is the same value read by the write
  // handlers and by async handlers after their `await`, refreshed every render.
  const editingPaused = LIVE_STATES.has(autofill.state);
  const editingPausedRef = useRef(false);
  editingPausedRef.current = editingPaused;

  // The live fill check (milestone 2 core plan): off while an autofill runs, and against the
  // lists Verify Words sends. Its answer is this hook's own state, never a cell field, so it
  // stays out of undo and out of the saved grid.
  // Changes of `My verdicts` made on screen: the check and the lists of words count with them, so each asks again.
  const [verdictsEpoch, noteVerdictsChanged] = useReducer((n) => n + 1, 0);
  const fillCheck = useFillCheck({
    grid,
    gridSize,
    wordlists: validationWordlists(autofillWordlists),
    minScore: checkMinScore,
    anyScoreUpTo: checkAnyScoreUpTo,
    enabled: fillCheckEnabled && !editingPaused,
    docEpoch,
    verdictsEpoch,
  });
  // The current step and the next one, shown under the grid whichever tool is open. The Assistant panel asks
  // for its own line, only while it is shown.
  const procedure = useNextStep({
    grid,
    themeSet,
    wordlists: validationWordlists(autofillWordlists),
    minScore: checkMinScore,
    anyScoreUpTo: checkAnyScoreUpTo,
    enabled: !editingPaused,
    docEpoch,
    verdictsEpoch,
  });
  const focusedCell = selectedCell && grid?.[selectedCell.row]?.[selectedCell.col];
  const onEmptySquare = Boolean(focusedCell) && !focusedCell.isBlack && !focusedCell.letter;
  const squareLetters = useSquareLetters({ checked: fillCheck.checked, square: selectedCell });

  // Fill an area (plan of 2026-12-18, item B). It lives here, not in the Autofill panel, so the
  // fill shown in grey outlives the panel being closed.
  const areaFill = useAreaFill({ grid, gridSize, enabled: !editingPaused });

  // The placement suggestion pointed at in the Theme panel, drawn on the grid and no part of it.
  const [previewedPlacement, setPreviewedPlacement] = useState(null);
  const placementPreview = useMemo(() => placementPreviewOf(previewedPlacement), [previewedPlacement]);

  // The rectangle belongs to the document it was drawn on: a replaced one has another epoch. It is
  // drawn, and can be dragged, only beside the Autofill panel's own block, on the Search tool or while the
  // assistant is shown, whose messages it goes with.
  const [chosenArea, setChosenArea] = useState(null); // { rect, epoch } | null
  const [choosingArea, setChoosingArea] = useState(false);
  const [assistantShown, setAssistantShown] = useState(false);
  const searching = currentTool === 'search';
  const areaOffered = assistantShown || searching || (currentTool === 'autofill' && autofill.state === 'idle');
  const area = areaOffered && chosenArea && chosenArea.epoch === docEpoch ? chosenArea.rect : null;
  const handleAreaChosen = (rect) => {
    setChosenArea({ rect, epoch: docEpoch });
    setChoosingArea(false);
  };
  const showAssistantArea = useCallback((shown) => {
    setAssistantShown(shown);
    if (!shown) setChoosingArea(false);
  }, []);

  // The assistant's fill pointed at, drawn as the area fill's own preview is, and no part of the grid. A way out
  // is drawn with the squares it empties and those it blackens, these as a theme placement's are.
  const [previewedFill, setPreviewedFill] = useState(null); // { letters, emptied, placement } | null, by "row-col"
  const previewFill = useCallback((letters, { emptied = [], blacked = [] } = {}) => {
    const keysOf = (squares) => squares.map(([row, col]) => `${row}-${col}`);
    setPreviewedFill(
      letters && {
        letters: new Map(letters.map(({ row, col, letter }) => [`${row}-${col}`, letter])),
        emptied: new Set(keysOf(emptied)),
        placement: { letters: new Map(), blacks: new Set(keysOf(blacked)) },
      }
    );
  }, []);

  // The words with a fill of the rectangle behind them. Asked here, since the grid draws the letters they share: in
  // grey, when nothing pointed at and no fill of the Autofill panel is drawn already.
  const areaWords = useAreaWords({
    grid,
    gridSize,
    wordlists: validationWordlists(autofillWordlists),
    selectedCell,
    area: searching ? area : null,
    minScore: checkMinScore,
    anyScoreUpTo: checkAnyScoreUpTo,
    paused: editingPaused,
    verdictsEpoch,
  });
  const sharedLetters = searching && !editingPaused && !placementPreview ? areaWords?.shared : null;

  // Undo and redo (novice-readiness spec 0.2.18 §3.9 (U1)). One step per user action, recorded
  // at the handlers below, not inside `setGrid`: autofill merges, numbering and Verify write
  // through it too and are not steps.
  const {
    record: recordStep,
    beginBatch,
    commitBatch,
    clear: clearHistory,
    undo,
    redo,
    canUndo,
    canRedo,
    batchOpen,
  } = useUndoHistory({ grid, gridSize, clues, setGrid, setClues, editingPausedRef });
  const batchOpenRef = useRef(batchOpen);
  batchOpenRef.current = batchOpen;

  // The place that faces the theme word just put on the grid. Apply All has placed the pairs itself.
  const partnerSlot = usePartnerSlot({ grid, gridSize, themeSet, docEpoch, enabled: !editingPaused && !batchOpen });
  const { wordIn: themeWordIn } = partnerSlot;
  // Decision 6 (clue-authoring spec 0.1.4, section 1), section 5.6: the CLI's statuses, when current,
  // and its clue checks (plan 2026-12-22-clue-checks).
  const { statuses: displayStatuses, checks: clueChecks } = useClueReconcile({
    grid,
    gridSize,
    clues,
    active: currentTool === 'clues' && !editingPaused,
  });
  // Clue-authoring spec section 4.3: a step holds the clue map with the grid, as it is when the
  // step is recorded. Run success records the Start snapshot while clue writers are disabled
  // (section 4.4), so the live map is the pre-run map; keepFill records the grid as it is at the
  // click, with the clues as they are then. `cluesRef` is defined below; it is read at call time.
  recordRunRef.current = (before) => recordStep(before, cluesRef.current);

  // Undo and redo keys (novice-readiness spec 0.2.18 §3.9 "Controls"). One document listener, so
  // the key works with focus anywhere; it is ignored in a text-editing target, where the browser's
  // own text undo runs. The grid's listener does not act on Ctrl/Cmd+letter, so it never sees Z.
  const keyActionsRef = useRef({ undo, redo });
  keyActionsRef.current = { undo, redo };
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target;
      if (
        t &&
        t.closest &&
        t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }
      const k = (e.key || '').toLowerCase();
      let action = null;
      if (k === 'z') action = e.shiftKey ? 'redo' : 'undo';
      else if (k === 'y' && e.ctrlKey && !e.shiftKey) action = 'redo';
      if (!action) return;
      e.preventDefault();
      keyActionsRef.current[action]();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Server-authoritative numbering + validation (Task 8, F2). Replaces the former
  // client-only word-start numbering pass and the validation stub: fires on
  // STRUCTURAL edits (size / black-square layout; a letter edit asks for the validation
  // alone, and only while there are violations, whose lines quote letters),
  // renumbers server-wins after an optimistic local paint, and surfaces advisory
  // `violations`. `unverified` is true while an optimistic pass awaits reconcile.
  // `enabled` mutes numbering while an autofill run is submitting/running (Task
  // 11C): adaptive-mode autofill adds black squares mid-fill via onGridUpdate,
  // and each addition is a structural edit that would otherwise churn numbering/
  // violations against a grid that's deliberately incomplete mid-run. Flipping
  // back to enabled on completion re-fires against the grid as it stands then
  // (useNumbering's own [sig, enabled] dep array handles the catch-up).
  const { violations, unverified, invalidate, counts: validatedCounts, countsOutdated } = useNumbering({
    grid,
    gridSize,
    setGrid,
    pushToast,
    symmetryEnabled,
    enabled: !editingPaused,
  });
  invalidateNumberingRef.current = invalidate;

  // Save machine wiring (Task 7). `doc` is the full serializable grid document
  // (saved verbatim); `isDirty` is derived by comparing the current content
  // signature to the last-clean one.
  // novice-readiness spec 0.2.7 §3.4 (S2): while a run is live, the Save button and
  // autosave write the Start snapshot, so a reload mid-run restores the grid as it was
  // at Start. `savedGrid` is that grid (the live grid only when no snapshot exists,
  // which Phase 5 does not allow while live); `contentSig` is computed from the same
  // grid, so merges during the run do not flip `isDirty`. `liveSig` is the live grid's
  // own signature, kept for the live-grid consumers (Tasks 6.8 and 6.11).
  const savedGrid = editingPaused && autofill.startSnapshot ? autofill.startSnapshot : grid;
  const liveSig = useMemo(() => contentSigOf(gridSize, grid), [gridSize, grid]);
  // Decision 5, section 4.1: the two live signatures. `liveSig` (grid) serves `pendingClean` only;
  // `liveDocSig` (grid plus clues) serves dirty state, the save machine, the restored banner and
  // the clean point. A clue-only change is not a grid change, so it leaves a Clean confirm open.
  const liveDocSig = useMemo(() => docSigOf(gridSize, grid, clues), [gridSize, grid, clues]);
  // novice-readiness spec 0.2.7 §2.3 (S1): Verify and Clean responses land after an await, so
  // they read the grid, document epoch and live signature as they are NOW, through refs,
  // never through the handler's closure.
  const gridRef = useRef(grid);
  gridRef.current = grid;
  // Advanced by every clue write as `editGrid` advances `gridRef` (spec section 4.3), so a clue
  // commit and a grid edit in one tick are two steps, each with the right "before".
  const cluesRef = useRef(clues);
  cluesRef.current = clues;
  const docIdRef = useRef(docId);
  docIdRef.current = docId;
  const liveSigRef = useRef(liveSig);
  liveSigRef.current = liveSig;
  const { setKey: themeSetKey, writeNow: writeThemeListNow } = useThemeListFile({
    size: gridSize,
    themeSet,
    setThemeSet,
    docId,
    docEpoch,
    held: editingPaused,
  });
  // #102 (PR #129 review): the ticked lists and the theme set as they are NOW, for the same post-await guards.
  // The set's key leaves its list's name out: a name that changes alone stands for the same words.
  const listsKeyNow = `${listsKey(autofillWordlists)}\n${themeSetKey}`;
  const listsKeyRef = useRef(listsKeyNow);
  listsKeyRef.current = listsKeyNow;
  // novice-readiness spec 0.2.7 §3.5 (G5): Clean's pending confirm, { blanks, cleaned, message, sig }.
  const [pendingClean, setPendingClean] = useState(null);
  // Dismissed, applying nothing, when the live signature leaves the one recorded at open (an
  // isError-only change is not a signature change, PD-6-G11) or a run starts (editingPaused).
  useEffect(() => {
    // #102: also dismissed when the ticked lists or the theme set differ from the ones the removals were planned with.
    if (pendingClean && (editingPaused || liveSig !== pendingClean.sig || listsKeyNow !== pendingClean.listsKey)) {
      setPendingClean(null);
    }
  }, [pendingClean, liveSig, editingPaused, listsKeyNow]);
  // The confirm of the three `Empty` buttons, { plan, key, ofArea }. One confirm at a time, Clean's included.
  const [pendingEmpty, setPendingEmpty] = useState(null);
  const emptyRequestRef = useRef(0);
  const symmetryRef = useRef(symmetryEnabled);
  symmetryRef.current = symmetryEnabled;
  const chosenAreaRef = useRef(chosenArea);
  chosenAreaRef.current = chosenArea;
  const contentSig = useMemo(
    () => (savedGrid === grid ? liveDocSig : docSigOf(gridSize, savedGrid, clues)),
    [gridSize, savedGrid, grid, clues, liveDocSig]
  );
  // Decision 6 (milestone-1 spec, section 3): a change of the set marks the document unsaved. The
  // save machine re-arms after `forget()` on a change of the signature it is given, so it is given
  // the grid-and-clue signature joined to the set's: a theme-only change re-arms it too.
  const isDirty = grid != null && (contentSig !== savedSig || themeSetKey !== savedThemeSig);
  const saveSig = `${contentSig}\n${themeSetKey}`;
  const doc = useMemo(
    () => ({
      id: docId,
      size: gridSize,
      grid: toSavedGrid(savedGrid),
      clues,
      // The saved grid's own cell numbers (audit S5-4): useNumbering's map moves only on a
      // successful server reconcile, so it can name an older layout than the grid saved here.
      numbering: savedGrid ? numberingMapFromGrid(savedGrid) : {},
      symmetryEnabled,
      // Decision 1 (milestone-1 spec, section 3): `theme` only when the document has a set.
      ...(themeSet ? { theme: themeSet } : {}),
    }),
    [docId, gridSize, savedGrid, clues, symmetryEnabled, themeSet]
  );
  // A fork replaces the document id (S4). Must never throw: the machine calls it inside
  // its success handler, where a throw would make saveNamed reject.
  // A save fork is the same document under a new id: the autofill machine follows it before
  // App's docId changes (novice-readiness spec 0.2.8 §2.3 (F2)).
  const onForked = useCallback(
    (info) => {
      autofill.adoptForkedDocId(docIdRef.current, info.id);
      // Now, not only on the next render: a save made as the page is left has none.
      moveConversation(docIdRef.current, info.id);
      setDocId(info.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [autofill.adoptForkedDocId]
  );
  // novice-readiness spec 0.2.7 §3.4 (S2): the single writer of savedSig after a save. The
  // machine hands back the exact document it wrote (the Start snapshot during a run), so
  // the clean signature is that document's, whatever the live grid did between the write
  // and the `saved` status. If the grid moved on, isDirty stays true and the machine
  // returns to `dirty` (see useSaveMachine).
  const onSaved = useCallback((written) => {
    setSavedSig(docSigOf(written.size, written.grid, written.clues));
    setSavedThemeSig(setKeyOf(written.theme ?? null));
  }, []);
  const commitClueDraftRef = useRef(null); // commits the clue being typed; filled by the Clues panel
  const { savedLabel, saveNamed, adoptSavedAt, forget } = useSaveMachine({
    doc,
    isDirty,
    hasContent: documentHasContent(savedGrid, clues, themeSet),
    contentSig: saveSig,
    onForked,
    onSaved,
    beforeLeave: () => commitClueDraftRef.current?.(),
  });

  // The Save button opens the name prompt (§3.4 G3); autosave never does. The prompt
  // mounts only once list() has resolved, so it never shows a prefill the user could
  // confirm by accident while the stored name is still unknown.
  const [savePrompt, setSavePrompt] = useState(null); // { initialName, entries, currentId } | null
  const promptRequestRef = useRef(0);
  const openSavePrompt = useCallback(() => {
    const request = ++promptRequestRef.current;
    storage.list().then((entries) => {
      if (request !== promptRequestRef.current) return;
      // Read here: a save fork during the read no longer drops the request.
      const currentId = docIdRef.current;
      const own = entries.find((e) => e.id === currentId);
      setSavePrompt({
        initialName: own ? own.name : storage.defaultName(gridSize, new Date()),
        entries,
        currentId,
      });
    });
  }, [gridSize]);
  const closeSavePrompt = useCallback(() => {
    promptRequestRef.current += 1; // drops a list() still pending
    setSavePrompt(null);
  }, []);
  const confirmSaveName = useCallback(
    async (name, opts) => {
      if (await saveNamed(name, opts)) closeSavePrompt();
    },
    [saveNamed, closeSavePrompt]
  );
  // A different document (New grid, Open saved, an import) makes an open prompt stale.
  useEffect(() => closeSavePrompt(), [docEpoch, closeSavePrompt]);
  // A save fork is the same document: the prompt stays, with the typed name. The fork added an entry, whose name an
  // untouched box takes: the old one is now another grid's, which Save would offer to replace.
  useEffect(() => {
    if (!savePrompt) return;
    const request = promptRequestRef.current;
    storage.list().then((entries) => {
      if (request !== promptRequestRef.current) return;
      const own = entries.find((e) => e.id === docId);
      setSavePrompt(
        (open) => open && { initialName: own ? own.name : open.initialName, entries, currentId: docId }
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);

  // Set when a grid import changes the grid size, so the size-change effect
  // below does not wipe the freshly imported grid with an empty one. Bench's
  // rewrite of App.jsx dropped main's declaration while both use sites
  // auto-merged in; keeping the guard is a merge acceptance criterion
  // (App.test.jsx:50, :91).
  const skipNextInitRef = useRef(false);

  // Initialize empty grid
  useEffect(() => {
    if (skipNextInitRef.current) {
      skipNextInitRef.current = false;
      return;
    }
    initializeGrid(gridSize);
  }, [gridSize]);

  // novice-readiness spec 0.2.7 §3.4 (S3, M1, PD-6-G4): restore the newest save on load —
  // the newest one `isAdoptableEntry` accepts, so a damaged newest save falls back to an older
  // one (#84). The
  // [gridSize] effect above has already initialised a blank grid by the time `load()`
  // resolves (it is promise-based, and takes the Web Lock when a legacy migration is
  // pending), so the restore simply lands after it. Across sizes the
  // skip flag is set before the size change, so that effect does not blank the restored
  // cells; at the same size it is NOT set (a stray `true` would swallow the next legitimate
  // size change). No entry: the blank grid and the docId minted at start stay.
  const gridSizeRef = useRef(gridSize);
  gridSizeRef.current = gridSize;
  const [restoredBanner, setRestoredBanner] = useState(null); // { name, savedAt, sig } | null
  // A new document replaces the old one (spec section 5.4): bumping the epoch synchronously makes
  // the old Clues panel's handlers inert, so the draft it commits as it unmounts is discarded.
  const replaceDocument = useCallback(() => {
    docEpochRef.current += 1;
    setDocEpoch(docEpochRef.current);
  }, []);
  // novice-readiness spec 0.2.7 §3.4 (S3, M1, PD-6-G4): the one place a saved entry becomes
  // the live document, shared by restore-on-load and Open saved. It reads the current size
  // through `gridSizeRef` and applies the S3 skip-flag rule exactly once. An entry that
  // fails `isAdoptableEntry` is adopted by nothing: one console.error, no state change; Open
  // saved reports it (`openSavedEntry`), restore stays silent on a blank grid.
  // `banner` true shows the restore banner for the entry; false dismisses it.
  const adoptSavedEntry = useCallback(
    (entry, { banner }) => {
      if (!isAdoptableEntry(entry)) {
        console.error('Ignoring a saved grid whose cells are malformed:', entry?.id);
        return false;
      }
      const restored = normalizeSavedGrid(entry.grid);
      clearHistory(); // history ends with the document (§3.9)
      if (entry.size !== gridSizeRef.current) {
        skipNextInitRef.current = true;
        setGridSize(entry.size);
      }
      setGrid(restored);
      const restoredClues = entry.clues ?? {};
      cluesRef.current = restoredClues;
      setClues(restoredClues);
      // Decision 28 (milestone-1 spec, section 6): a malformed `theme` is no set, and the entry is
      // adopted all the same (`isAdoptableEntry` does not read it).
      const restoredTheme = themeSetOf(entry.theme);
      setThemeSet(restoredTheme);
      setSavedThemeSig(setKeyOf(restoredTheme));
      replaceDocument();
      setDocId(entry.id);
      if (typeof entry.symmetryEnabled === 'boolean') setSymmetryEnabled(entry.symmetryEnabled);
      const sig = docSigOf(entry.size, restored, restoredClues);
      setSavedSig(sig);
      adoptSavedAt(entry.savedAt);
      setSelectedCell(null);
      setRestoredBanner(banner ? { name: entry.name, savedAt: entry.savedAt, sig } : null);
      return true;
    },
    [adoptSavedAt, clearHistory, replaceDocument]
  );
  useEffect(() => {
    let cancelled = false;
    storage.load(isAdoptableEntry).then((entry) => {
      if (cancelled || !entry) return;
      adoptSavedEntry(entry, { banner: true });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The banner closes on any edit, to the grid or to a clue: the live document signature leaves the one
  // recorded at restore. `docSigOf` excludes `number`, so a numbering reconcile does not close it.
  useEffect(() => {
    if (restoredBanner && liveDocSig !== restoredBanner.sig) setRestoredBanner(null);
  }, [liveDocSig, restoredBanner]);

  // Apply the UI theme to the document whenever it changes (Task 6). Persistence
  // is owned by usePersistentState above; TopBar is a controlled toggle and
  // never touches document/storage.
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  // novice-readiness spec 0.2.10 §3.4 (An Open that waits): counts document replacements by
  // New grid (`initializeGrid`) and import (`handleGridImport`) only. A confirmed Open
  // captures it before its ordered read and is dropped if it moved. `docId` is not a valid
  // test: a save fork and an earlier Open's adoption change it without replacing the document.
  const replacementsRef = useRef(0);
  const beginOpen = useCallback(() => replacementsRef.current, []);

  const initializeGrid = (size) => {
    replacementsRef.current += 1;
    clearHistory(); // history ends with the document (§3.9)
    cluesRef.current = {};
    setClues({}); // Decision 5, section 4.2: a new grid starts with no clues
    // Owner ruling (milestone-1 spec, section 3): a new grid starts with no theme set.
    setThemeSet(null);
    setSavedThemeSig(setKeyOf(null));
    replaceDocument();
    const newGrid = Array(size).fill(null).map(() =>
      Array(size).fill(null).map(() => ({
        letter: '',
        isBlack: false,
        number: null,
        isError: false,
        isHighlighted: false,
        isThemeLocked: false,  // Phase 3: Theme entry locking
        isAutofilled: false,
        isBlocked: false
      }))
    );
    // novice-readiness spec 0.2.7 §3.2 (#55): the blank grid is born numbered. useNumbering
    // fires only on a structural-signature change, and a New grid over a grid with the same
    // size and black layout does not change it, so the numbers are applied here rather than
    // left to the hook. The hook's server reconcile still runs on any real structural change.
    const numbered = localNumber(newGrid).grid;
    setGrid(numbered);
    // Numbering is otherwise hook-driven (useNumbering): setting the grid changes the
    // structural signature, which fires the optimistic renumber + server reconcile.
    // A fresh grid is a new document (F10) and is born clean.
    setDocId(mintDocId());
    setSavedSig(docSigOf(size, numbered, {}));
  };

  // novice-readiness spec 0.2.7 §3.2 (#55): New grid. Built through `initializeGrid` (which
  // mints the new document id and numbers the grid), so there is no second mint. Gated at
  // write time (D1) as well as at the button, because the autofill machine's doc-id guard
  // relies on New grid never running while a run is live.
  const createNewGrid = useCallback((size) => {
    if (editingPausedRef.current) return;
    if (size !== gridSize) {
      // The [gridSize] effect would otherwise initialise a second time.
      skipNextInitRef.current = true;
      setGridSize(size);
    }
    initializeGrid(size);
    autofill.discardRun();
    setSelectedCell(null);
    setSymmetryEnabled(true);
  }, [gridSize, autofill.discardRun]);

  // novice-readiness spec 0.2.7 §3.4 (S3, M1): Open saved. Gated at write time (D1) as well as
  // at the buttons, because the autofill machine's doc-id guard assumes the document is not
  // replaced mid-run (a save fork changes `docId` too, and `adoptForkedDocId` follows it:
  // spec 0.2.8 §2.3 (F2)). The shared adoption does the S3 skip-flag rule, the docId and savedAt adoption;
  // only on success does the run get discarded (no retained snapshot or Keep offer) and the
  // restore banner close (adoption with `banner: false` dismisses it).
  // novice-readiness spec 0.2.10 §3.4 (An Open that waits): `token` is `beginOpen()` as of the
  // user's confirm; the read may have waited for the lock, and an Open whose document was
  // replaced by New grid or import since then is dropped with no message.
  const openSavedEntry = useCallback(
    (entry, token) => {
      if (token !== replacementsRef.current) return;
      if (editingPausedRef.current) return;
      if (adoptSavedEntry(entry, { banner: false })) autofill.discardRun();
      else pushToast({ kind: 'error', message: 'Could not open this saved grid.' });
    },
    [adoptSavedEntry, autofill.discardRun, pushToast]
  );
  // novice-readiness spec 0.2.8 §3.4 (Q1): Delete removed the entry with this id; when it is
  // the open document's, the document is unsaved now (no autosave is armed until an edit).
  const onEntryDeleted = useCallback(
    (id) => {
      if (id === docIdRef.current) forget();
    },
    [forget]
  );

  // One user edit: record the grid it starts from, then write. `write` is a pure grid-to-grid
  // function, applied as a functional update (never record from inside one: StrictMode runs
  // updaters twice). `gridRef` is advanced to the edit's result so a second edit in the same tick
  // starts from it, not from the stale render-time grid, and so records its own "before"
  // (novice-readiness spec 0.2.18 §3.9, "What one step is"). The next render resets the ref.
  const editGrid = useCallback((write) => {
    const base = gridRef.current;
    recordStep(base, cluesRef.current);
    gridRef.current = write(base);
    setGrid(write);
  }, [recordStep]);

  // An edit that writes letters: the fill check is told, so that it can name the one that made a dead end.
  const { noteLetters } = fillCheck;
  const editLetters = useCallback((write) => {
    const before = gridRef.current;
    editGrid(write);
    noteLetters(before, gridRef.current);
  }, [editGrid, noteLetters]);

  // Decision 5 (clue-authoring spec 0.1.4, section 1), sections 3.3 and 4.4: a clue write records
  // `(gridRef.current, cluesRef.current)` as its "before", then advances `cluesRef`. Each re-checks
  // `editingPausedRef` at write time (D1). The pattern is the live grid's. `epoch` is the document
  // the panel was rendered for: a handler of a replaced document writes nothing (section 5.4).
  // Section 3.3 (ruled 2026-11-02): commit and Keep write nothing for a key that is not an entry
  // when they run -- no slot of two or more squares starts at its square in its direction -- so
  // `patternOf` is null there, as `allSlots` enumerates entries (section 3.2).
  const patternOf = (key) => {
    const p = parseClueKey(key);
    const g = gridRef.current;
    if (!p || !g || !g[p.row] || !g[p.row][p.col] || g[p.row][p.col].isBlack) return null;
    const slot = slotAt(g, p.row, p.col, p.dir);
    if (slot.length < 2 || slot.cells[0][0] !== p.row || slot.cells[0][1] !== p.col) return null;
    return slot.pattern;
  };
  const writeClues = (next) => {
    recordStep(gridRef.current, cluesRef.current);
    cluesRef.current = next;
    setClues(next);
  };
  const commitClue = (key, draft, epoch) => {
    if (editingPausedRef.current || epoch !== docEpochRef.current) return { error: null };
    const pattern = patternOf(key);
    if (pattern === null) return { error: null };
    const res = applyCommit(cluesRef.current, key, draft, pattern);
    if (res.changed) writeClues(res.clues);
    return { error: res.error };
  };
  const keepClue = (key) => {
    if (editingPausedRef.current) return;
    const pattern = patternOf(key);
    if (pattern === null) return;
    const next = applyKeep(cluesRef.current, key, pattern);
    if (next !== cluesRef.current) writeClues(next);
  };
  const deleteClue = (key) => {
    if (editingPausedRef.current) return;
    const next = applyDelete(cluesRef.current, key);
    if (next !== cluesRef.current) writeClues(next);
  };

  const toggleBlackSquare = useCallback((row, col) => {
    if (editingPausedRef.current) return;
    const grid = gridRef.current;
    if (!grid) return;
    // novice-readiness spec 0.2.7 §3.3 (G7): refuse before any write, so
    // neither the cell nor its partner changes.
    if (!canToggleBlack(grid, row, col, symmetryEnabled)) {
      const ends = [[row, col], ...(symmetryEnabled ? [mirrorOf(row, col, grid.length)] : [])];
      if (grid[row][col].isBlack && opensMarkedThemeWordEnd(grid, ends)) {
        pushToast({
          kind: 'info',
          key: 'theme-word-end',
          message:
            'This black square, or its mirror square, ends a marked theme word: opened, it would make the word longer. Unmark the word first (Cmd+L or Ctrl+L).',
        });
      }
      return;
    }

    editGrid((prev) => writeToggleBlack(prev, row, col, symmetryEnabled));
    // Structural edit: useNumbering renumbers (server-wins) + revalidates off the
    // black-square layout change. No manual renumber/validate here.
  }, [symmetryEnabled, editGrid, pushToast]);

  // The squares the assistant tried, opened and blacked, one Undo step for all. The grid may have changed
  // since the try, so what can go in is decided against the live one; a try that opens squares goes in
  // whole or not at all (`writeTriedSquares`).
  const changeTriedSquares = useCallback((opened, blacked) => {
    if (editingPausedRef.current || !gridRef.current) return;
    const before = gridRef.current;
    const after = writeTriedSquares(before, opened, blacked);
    if (after !== before) editGrid((prev) => writeTriedSquares(prev, opened, blacked));
    const was = (grid) => ([r, c]) => Boolean(grid[r]?.[c]?.isBlack);
    const didOpen = opened.filter((square) => was(before)(square) && !was(after)(square)).length;
    const added = blacked.filter((square) => !was(before)(square) && was(after)(square)).length;
    const squares = (count) => `${count} black square${count === 1 ? '' : 's'}`;
    const leftOut = blacked.filter((square) => !was(after)(square)).length;
    const why = opensMarkedThemeWordEnd(before, opened)
      ? ' A marked theme word ends at a square to open.'
      : leftOut > 0
        ? ` Left out ${leftOut}: a letter or a lock is there or on the mirror square.`
        : '';
    let said = opened.length > 0 ? 'Nothing was changed.' : 'No black square was added.';
    if (didOpen > 0) {
      said = `Opened ${didOpen} square${didOpen === 1 ? '' : 's'}${added > 0 ? ` and added ${squares(added)}` : ''}.`;
    } else if (added > 0) {
      said = `Added ${squares(added)}.`;
    }
    pushToast({ kind: 'info', message: said + why });
  }, [editGrid, pushToast]);

  const toggleThemeLock = useCallback((row, col) => {
    if (editingPausedRef.current) return;
    const grid = gridRef.current;
    if (!grid || grid[row][col].isBlack) return;

    editGrid((prev) => writeToggleThemeLock(prev, row, col));
  }, [editGrid]);

  // A marked word joins the theme set unless an entry with its grid form is there. The forms come from
  // the theme report, so the CLI's rule is the only one; with no report the word is added as it is.
  const addMarkedWord = useCallback((word, place) => {
    const theme = themeSetRef.current;
    const epoch = docEpochRef.current;
    const markedIn = squaresSigOf(gridRef.current);
    const land = (forms) => {
      if (epoch !== docEpochRef.current) return; // the document was replaced
      setThemeSet((prev) => withMarkedThemeWord(prev, word, forms));
      if (markedIn === squaresSigOf(gridRef.current)) themeWordIn(place);
    };
    if (!theme || !(theme.entries || []).length) {
      land([]);
      return;
    }
    api.themeReport({ size: gridSizeRef.current, theme }).then(
      (answer) => land(answer && Array.isArray(answer.entries) ? answer.entries : []),
      () => land([])
    );
  }, [themeWordIn]);

  const markWord = useCallback((row, col, dir) => {
    const { word, cells } = themeWordAt(gridRef.current, row, col, dir);
    editGrid((prev) => writeToggleThemeWord(prev, row, col, dir));
    addMarkedWord(word, { row: cells[0][0], col: cells[0][1], direction: dir });
  }, [editGrid, addMarkedWord]);

  // Marks a word together with the black squares it needs, which `crossword theme place` works out. Nothing
  // is written once the grid or the document has changed. `whole`: the entry has both its ends and
  // asks only for their mirror squares, so a refusal does not keep it from being marked.
  const markWithBlackSquares = useCallback(async (placement, { whole }) => {
    const sentGrid = gridRef.current;
    const asked = JSON.stringify([docEpochRef.current, squaresSigOf(sentGrid)]);
    const stale = () =>
      editingPausedRef.current ||
      batchOpenRef.current ||
      asked !== JSON.stringify([docEpochRef.current, squaresSigOf(gridRef.current)]);
    try {
      const data = await api.themeApplyPlacement({ grid: sentGrid, placement, mirrorEnds: whole });
      if (stale()) return;
      const added = countAppliedThemeCells(gridRef.current, data.grid, sentGrid, data.added_black_squares || []);
      editGrid((prev) => writeAppliedTheme(prev, data.grid, sentGrid));
      const addedText = added > 0 ? ` (added ${added} black square${added === 1 ? '' : 's'})` : '';
      pushToast({ kind: 'info', message: `Marked ${placement.word} as a theme word${addedText}.` });
      addMarkedWord(placement.word, placement);
    } catch (error) {
      if (stale()) return;
      const reason = conflictText(error.details) || error.message || 'Failed to mark the word';
      if (!whole) {
        pushToast({ kind: 'error', message: reason });
        return;
      }
      markWord(placement.row, placement.col, placement.direction);
      pushToast({
        kind: 'info',
        message: `Marked ${placement.word} as a theme word. No black square added: ${reason}`,
      });
    }
  }, [editGrid, addMarkedWord, markWord, pushToast]);

  // Cmd/Ctrl+L and the button under the grid. Off while Apply All runs, as the set's own controls are
  // (docs/out-of-scope/theme-set-edited-during-apply-all.md).
  const toggleThemeWord = useCallback((atRow, atCol, dir) => {
    if (editingPausedRef.current || batchOpenRef.current || !gridRef.current) return;
    const [row, col] = letterSquareAt(gridRef.current, atRow, atCol, dir);
    const { status, word, cells } = themeWordAt(gridRef.current, row, col, dir);
    if (status === 'none') return;
    const run = status === 'unfinished' ? letterRunAt(gridRef.current, row, col, dir) : null;
    if (status === 'short' || (run && run.cells.length < 3)) {
      pushToast({ kind: 'info', message: 'A theme word needs three letters or more.' });
      return;
    }
    if (run && !run.marked) {
      markWithBlackSquares(run.placement, { whole: false });
      return;
    }
    if (status === 'unfinished' && !run) {
      pushToast({ kind: 'info', message: 'Finish the word first, then mark it as a theme word.' });
      return;
    }
    if (status === 'open') {
      if (symmetryEnabled && endsMissMirror(gridRef.current, cells, dir)) {
        markWithBlackSquares({ word, row: cells[0][0], col: cells[0][1], direction: dir }, { whole: true });
      } else {
        markWord(row, col, dir);
      }
      return;
    }
    if (writeToggleThemeWord(gridRef.current, row, col, dir) === gridRef.current) {
      pushToast({
        kind: 'info',
        message: 'Every square here is also in a marked word that crosses it. Right-click a square to unlock it.',
      });
      return;
    }
    editGrid((prev) => writeToggleThemeWord(prev, row, col, dir));
  }, [symmetryEnabled, editGrid, markWord, markWithBlackSquares, pushToast]);

  // The repair moves (docs/superpowers/plans/2026-12-22-swap-and-flip.md, points 10 and 11). `edit` records the step with
  // the clues as they were; the moved clues follow in the same tick, so one Undo brings both back.
  const applyRepairMove = useCallback((move, edit, done, refusal) => {
    if (editingPausedRef.current || batchOpenRef.current || !gridRef.current) return;
    const before = gridRef.current;
    const cluesBefore = cluesRef.current;
    const { clues: movedClues, blocked } = move(before, cluesBefore);
    if (blocked.length > 0) {
      pushToast({ kind: 'info', key: 'repair-move', message: refusal(blocked, before) });
      return;
    }
    edit((prev) => move(prev, cluesBefore).grid);
    cluesRef.current = movedClues;
    setClues(movedClues);
    autofill.withdrawOffer();
    pushToast({ kind: 'info', key: 'repair-move', message: done });
  }, [autofill.withdrawOffer, pushToast]);

  const swapWords = useCallback((selected, other) => {
    applyRepairMove(
      (grid, clues) => swapThemeWords(grid, clues, selected, other),
      editLetters,
      `Swapped ${selected.word} and ${other.word}.`,
      (blocked, grid) => swapRefusal(blocked, grid, selected)
    );
  }, [applyRepairMove, editLetters]);

  const flipWholeGrid = useCallback((axis) => {
    applyRepairMove(
      (grid, clues) => flipGrid(grid, clues, axis),
      editGrid,
      axis === 'top-bottom' ? 'Flipped top to bottom.' : 'Flipped left to right.',
      (blocked, grid) => flipRefusal(blocked, grid, axis)
    );
  }, [applyRepairMove, editGrid]);

  const setLetter = useCallback((row, col, letter) => {
    if (editingPausedRef.current) return;
    const grid = gridRef.current;
    if (!grid || grid[row][col].isBlack) return;

    editLetters((prev) => writeLetter(prev, row, col, letter));
    // Letter edit — never renumbers/revalidates (plan Global Constraint 3).
  }, [editLetters]);

  // Controlled-grid focus/direction handlers (CrosswordGrid, Task 5).
  // selectedCell {row,col,direction} maps to focus {row,col} + selectedDir=direction.
  // Arrow keys and Tab-with-switch each dispatch BOTH onMoveFocus and onRotateDir in one
  // event, and both mutate selectedCell — use functional updates so neither clobbers the
  // other under React batching.
  const handleGridFocus = useCallback((row, col) => {
    setSelectedCell(prev => ({ row, col, direction: prev?.direction || 'across' }));
  }, []);

  const handleGridMoveFocus = useCallback((row, col) => {
    setSelectedCell(prev => ({ row, col, direction: prev?.direction || 'across' }));
  }, []);

  const handleGridRotateDir = useCallback(() => {
    setSelectedCell(prev => {
      const base = prev || { row: 0, col: 0, direction: 'across' };
      return { ...base, direction: base.direction === 'across' ? 'down' : 'across' };
    });
  }, []);

  const handlePatternSelect = useCallback((word) => {
    // Fill word into grid at selected position
    if (editingPausedRef.current) return;
    if (!selectedCell || !gridRef.current) return;

    editLetters((prev) => writePatternWord(prev, selectedCell, word));
    // Letter fill — no renumber/validate (structural signature unchanged).
  }, [selectedCell, editLetters]);

  // A word of the ranked list goes in from the first cell of the entry the list is for, wherever in
  // it the selection stands (milestone 3 core plan).
  const handleRankedSelect = useCallback((word, entry) => {
    if (editingPausedRef.current || !gridRef.current) return;
    editLetters((prev) => writePatternWord(prev, entry, word));
  }, [editLetters]);

  // Accept is one edit. It changes the grid, which is what makes `useAreaFill` drop the fills and
  // end a search still running.
  const handleAcceptArea = () => {
    if (editingPausedRef.current || !gridRef.current || !areaFill.shown) return;
    const { letters } = areaFill.shown;
    editGrid((prev) => writeAreaLetters(prev, letters));
    setChosenArea(null);
  };

  // A fill of the assistant is one edit too.
  const handleWriteFill = (letters) => {
    if (editingPausedRef.current || !gridRef.current) return;
    editGrid((prev) => writeAreaLetters(prev, letters));
    setChosenArea(null);
  };

  // So are the places the assistant tried, whatever their number. Each word joins the theme set as one marked by hand.
  const handlePlaceWords = (places) => {
    if (editingPausedRef.current || batchOpenRef.current || !gridRef.current) return;
    editLetters((prev) => writeTriedPlaces(prev, places));
    const words = places.map(({ word }) => word);
    const last = words.pop();
    const added = places.flatMap((place) => place.black_squares).length;
    const addedText = added > 0 ? ` Added ${added} black square${added === 1 ? '' : 's'}.` : '';
    pushToast({ kind: 'info', message: `Placed ${words.length > 0 ? `${words.join(', ')} and ` : ''}${last}.${addedText}` });
    places.forEach(({ word, row, col, direction }) => addMarkedWord(word, { row, col, direction }));
  };

  // So is a word taken back, as a way out of an area with no fill. The area stays chosen: it is still to be filled.
  const handleTakeBack = (squares) => {
    if (editingPausedRef.current || !gridRef.current) return;
    editGrid((prev) => writeTakenBack(prev, squares));
  };

  // What an answer about the theme words, and the confirm, are for. Not `docId`: a save that makes a new saved
  // grid changes it, and the document is the same.
  const emptyKey = useCallback(
    (ofArea) =>
      JSON.stringify([
        docEpochRef.current,
        squaresSigOf(gridRef.current),
        setKeyOf(themeSetRef.current),
        symmetryRef.current,
        ofArea ? chosenAreaRef.current?.rect : null,
      ]),
    []
  );
  useEffect(() => {
    if (pendingEmpty && (editingPaused || batchOpen || emptyKey(pendingEmpty.ofArea) !== pendingEmpty.key)) {
      setPendingEmpty(null);
    }
  }, [pendingEmpty, editingPaused, batchOpen, grid, docEpoch, themeSet, symmetryEnabled, chosenArea, emptyKey]);

  const askEmpty = useCallback(async ({ blacks = false, rect = null }) => {
    if (editingPausedRef.current || batchOpenRef.current || !gridRef.current) return;
    const request = ++emptyRequestRef.current;
    const ofArea = rect !== null;
    const key = emptyKey(ofArea);
    const stale = () =>
      request !== emptyRequestRef.current || editingPausedRef.current || batchOpenRef.current || key !== emptyKey(ofArea);
    setPendingEmpty(null);
    setPendingClean(null);

    let kept = [];
    const entries = (themeSetRef.current?.entries || [])
      .filter((entry) => entry.aside !== true)
      .map(({ text }) => ({ text }));
    if (entries.length > 0) {
      try {
        const answer = await api.themePlaced({
          grid: toCliStrings(gridRef.current),
          size: gridSizeRef.current,
          theme: { entries },
        });
        // Without `places` the unmarked theme words would be emptied.
        if (!Array.isArray(answer?.places)) throw new Error('theme placed gave no places');
        kept = answer.places;
      } catch (error) {
        if (stale()) return;
        console.error('Theme placed failed:', error);
        pushToast({ kind: 'error', message: 'Nothing was emptied: could not find the theme words on the grid.' });
        return;
      }
      if (stale()) return;
    }

    const plan = planEmpty(gridRef.current, { kept, blacks, rect, symmetryEnabled: symmetryRef.current });
    if (!plan) {
      pushToast({ kind: 'info', message: 'Nothing to empty: every letter is part of a theme word.' });
      return;
    }
    setPendingClean(null);
    setPendingEmpty({ plan, key, ofArea });
  }, [emptyKey, pushToast]);

  const acceptEmpty = useCallback(() => {
    if (editingPausedRef.current || batchOpenRef.current || !pendingEmpty) return;
    const { plan, key, ofArea } = pendingEmpty;
    setPendingEmpty(null);
    if (key !== emptyKey(ofArea)) return;
    editGrid((prev) => writeEmptied(prev, plan));
    autofill.withdrawOffer();
    pushToast({ kind: 'info', message: emptiedMessage(plan) });
  }, [pendingEmpty, emptyKey, editGrid, autofill.withdrawOffer, pushToast]);

  // Whether emptying the marked area would change a square, leaving the theme set aside: only the CLI reads it.
  const areaCanEmpty = useMemo(() => Boolean(grid && area && planEmpty(grid, { rect: area })), [grid, area]);
  const emptyAreaProps = {
    onEmpty: () => askEmpty({ rect: area }),
    emptyDisabled: editingPaused || batchOpen || !areaCanEmpty,
  };

  const handleVerifyWords = useCallback(async () => {
    if (editingPausedRef.current) return;
    if (!grid) return;
    const requestEpoch = docEpochRef.current;
    const requestLists = listsKeyRef.current;

    try {
      const writing = writeThemeListNow();
      const themeList = writing && (await writing);
      // The guards below, for what changed while the theme list was being written.
      if (editingPausedRef.current) return;
      if (docEpochRef.current !== requestEpoch || listsKeyRef.current !== requestLists) return;

      const { invalid_words, invalid_count, total_checked, wordlist_size } = await api.verifyWords({
        grid: grid.map(row => row.map(cell => ({
          letter: cell.letter || '',
          isBlack: cell.isBlack || false
        }))),
        size: gridSize,
        wordlists: listsWithTheme(autofillWordlists, themeList)
      });

      // D1: a response that lands after Start writes nothing (no grid, no toast).
      if (editingPausedRef.current) return;
      // novice-readiness spec 0.2.7 §2.3 (PD-6-G12): a response for another document writes nothing.
      if (docEpochRef.current !== requestEpoch) return;
      // #102: a response checked against lists that are no longer the ticked ones, or a set since changed, writes nothing.
      if (listsKeyRef.current !== requestLists) return;

      // Build set of cells that belong to invalid words
      const errorCells = new Set();
      invalid_words.forEach(({ cells }) => {
        cells.forEach(([r, c]) => errorCells.add(`${r},${c}`));
      });

      // novice-readiness spec 0.2.7 §2.3 (S1): only isError changes, on the grid as it is now.
      setGrid(prev => applyVerifyErrors(prev, errorCells));

      if (invalid_count === 0) {
        pushToast({ kind: 'info', message: `All ${total_checked} words valid!` });
      } else {
        const invalid = invalid_words.filter(w => w.status === 'invalid');
        const unfillable = invalid_words.filter(w => w.status === 'unfillable');
        const parts = [];
        if (invalid.length > 0) {
          parts.push(`${invalid.length} invalid: ${invalid.map(w => w.word).join(', ')}`);
        }
        if (unfillable.length > 0) {
          parts.push(`${unfillable.length} unfillable: ${unfillable.map(w => w.word.replace(/\?/g, '_')).join(', ')}`);
        }
        pushToast({
          kind: 'error',
          message: `${invalid_count} of ${total_checked} words flagged — ${parts.join('; ')}`,
        });
      }
    } catch (error) {
      console.error('Verify words failed:', error);
      pushToast({ kind: 'error', message: 'Failed to verify words: ' + (error.message || error.code) });
    }
  }, [grid, gridSize, pushToast, autofillWordlists, writeThemeListNow]);

  const handleCleanGrid = useCallback(async () => {
    if (editingPausedRef.current) return;
    if (!grid) return;
    const requestEpoch = docEpochRef.current;
    const requestLists = listsKeyRef.current;
    const sent = grid.map(row => row.map(cell => ({
      letter: cell.letter || '',
      isBlack: cell.isBlack || false
    })));

    try {
      const writing = writeThemeListNow();
      const themeList = writing && (await writing);
      // The guards below, for what changed while the theme list was being written.
      if (editingPausedRef.current) return;
      if (docEpochRef.current !== requestEpoch || listsKeyRef.current !== requestLists) return;

      const { grid: cleanedGrid, removed_count } = await api.cleanGrid({
        grid: sent,
        size: gridSize,
        wordlists: listsWithTheme(autofillWordlists, themeList)
      });

      // D1: a response that lands after Start writes nothing (no grid, no toast).
      if (editingPausedRef.current) return;
      // novice-readiness spec 0.2.7 §2.3 (PD-6-G12): a response for another document writes nothing.
      if (docEpochRef.current !== requestEpoch) return;
      // #102: a response checked against lists that are no longer the ticked ones, or a set since changed, writes nothing.
      if (listsKeyRef.current !== requestLists) return;

      // The server echoes the cell shape it was sent ({ letter, isBlack }); a string cell
      // ('#', '.', a letter) is normalised once here so nothing below branches on shape.
      const cleaned = cleanedGrid.map(row => row.map(x =>
        typeof x === 'object'
          ? x
          : { letter: x === '#' || x === '.' ? '' : x, isBlack: x === '#' }
      ));
      const sentLetters = sent.map(row => row.map(x => (x.isBlack ? '' : x.letter)));
      const cleanedLetters = cleaned.map(row => row.map(x => (x.isBlack ? '' : x.letter || '')));
      // S1: planned against the grid as it is NOW, not the one the request was built from.
      const { blanks } = planClean(gridRef.current, sentLetters, cleanedLetters);

      if (blanks.length > 0) {
        // novice-readiness spec 0.2.7 §3.5 (G5 step 2, PD-6-G10): ask first; nothing is written yet.
        setPendingEmpty(null);
        setPendingClean({ blanks, cleaned, sig: liveSigRef.current, listsKey: requestLists });
        return;
      }

      // G5 step 3 / #63: nothing to blank, so the red flags clear and the toast says why.
      setGrid(prev => clearAllErrors(prev));
      pushToast({
        kind: 'info',
        message: removed_count === 0
          ? 'Grid is clean — all words are valid!'
          : 'Nothing removed: theme-locked letters are kept.',
      });
    } catch (error) {
      console.error('Clean grid failed:', error);
      pushToast({ kind: 'error', message: 'Failed to clean grid: ' + (error.message || error.code) });
    }
  }, [grid, gridSize, pushToast, autofillWordlists, writeThemeListNow]);

  const acceptClean = useCallback(() => {
    if (editingPausedRef.current || !pendingClean) return;
    const { blanks, cleaned } = pendingClean;
    setPendingClean(null);
    recordStep(gridRef.current, cluesRef.current);
    setGrid(prev => writeCleanedGrid(prev, cleaned, blanks));
    // spec 0.2.27 §3.5 step 2 (#78): the toast counts the same `blanks` the confirm did, not the
    // server's message, which also counts theme-locked letters the client keeps (step 1).
    pushToast({ kind: 'info', message: cleanedToast(blanks.length) });
  }, [pendingClean, pushToast, recordStep]);

  // novice-readiness spec 0.2.8 §3.8 (F1, F4, PD-6-G12): a reply for a replaced document is
  // dropped, as Verify and Clean do; the rest is merged against the grid it was sent from.
  // Returns { applied: true, addedBlackSquares, grid } when it wrote the grid, false when a gate
  // dropped the reply. addedBlackSquares (spec 0.2.24 §3.8, #104) counts the server's added
  // black squares this merge writes, so a listed cell the user changed in flight is left out.
  const handleThemeWordApplied = useCallback((updatedGrid, placement, { sentGrid, docEpoch: requestEpoch, addedBlackSquares = [] }) => {
    if (editingPausedRef.current) return false;
    if (requestEpoch !== docEpochRef.current) return false;
    const added = countAppliedThemeCells(gridRef.current, updatedGrid, sentGrid, addedBlackSquares);
    // Update grid with the applied theme word. Renumbering (if the placement
    // changed the structural layout) is handled by useNumbering.
    // One step for Apply This Placement; inside an Apply All batch the history folds the call
    // into the batch's single step, so the call is the same either way (§3.9).
    recordStep(gridRef.current, cluesRef.current);
    const merged = writeAppliedTheme(gridRef.current, updatedGrid, sentGrid);
    noteLetters(gridRef.current, merged);
    setGrid((prev) => writeAppliedTheme(prev, updatedGrid, sentGrid));
    if (!batchOpenRef.current) themeWordIn(placement);

    const addedText = added > 0 ? ` (added ${added} black square${added === 1 ? '' : 's'})` : '';
    pushToast({ kind: 'info', message: `Applied "${placement.word}" to grid!${addedText}` });
    // #111: the merged grid, as this call computes it from the live grid, so the panel judges the
    // short entries the reply reports against what App keeps (a square the user blacked out in
    // flight is no longer one to report).
    return { applied: true, addedBlackSquares: added, grid: merged };
  }, [pushToast, recordStep, noteLetters, themeWordIn]);

  const placingPartnerRef = useRef(false);
  const placePartner = useCallback(async ({ word, row, col, direction }) => {
    if (placingPartnerRef.current) return;
    placingPartnerRef.current = true;
    const placement = { word, row, col, direction };
    const sentGrid = gridRef.current;
    const requestEpoch = docEpochRef.current;
    try {
      const data = await api.themeApplyPlacement({ grid: sentGrid, placement });
      handleThemeWordApplied(data.grid, placement, {
        sentGrid,
        docEpoch: requestEpoch,
        addedBlackSquares: data.added_black_squares || [],
      });
      document.querySelector('.xw-grid-focus')?.focus();
    } catch (error) {
      pushToast({ kind: 'error', message: conflictText(error.details) || error.message || 'Failed to place the word' });
    } finally {
      placingPartnerRef.current = false;
    }
  }, [handleThemeWordApplied, pushToast]);

  const handleGridImport = useCallback((importedData) => {
    // Clue-authoring spec section 3.5 (ruled 2026-11-01) and novice-readiness spec 0.2.10 section
    // 3.4: `token` is `beginOpen()` as of the user's confirm. The clue check may have outlasted a
    // New grid or another import, which then wins; this import is dropped with no message.
    if (importedData.token !== undefined && importedData.token !== replacementsRef.current) return;
    if (editingPausedRef.current) return;
    replacementsRef.current += 1; // spec 0.2.10 §3.4: cancels a waiting Open
    clearHistory(); // history ends with the document (§3.9)
    // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.5: the file's checked clues, or
    // `{}` when it had no `clues` key.
    const importedClues = importedData.clues || {};
    cluesRef.current = importedClues;
    setClues(importedClues);
    // Decision 6 (milestone-1 spec, section 3): the file's theme set replaces the document's, or
    // none when the file has none; Decision 28 (milestone-1 spec, section 6): a malformed `theme` is no set.
    const importedTheme = themeSetOf(importedData.theme);
    setThemeSet(importedTheme);
    setSavedThemeSig(setKeyOf(importedTheme));
    replaceDocument();
    const { grid: importedGrid, size, symmetryEnabled: importedSymmetry } = importedData;

    // Update grid size if different (skip the re-init effect so the
    // imported grid isn't overwritten by a fresh empty grid)
    // Read through `gridSizeRef`, not the closed-over `gridSize`: the clue check made this call
    // land after a wait (clue-authoring spec section 3.5, ruled 2026-11-01: an Open during the
    // check does not drop the import), so the render that confirmed it can be stale. Same rule
    // as `adoptSavedEntry` (novice-readiness spec 0.2.10 section 3.4, An Open that waits).
    if (size !== gridSizeRef.current) {
      skipNextInitRef.current = true;
      setGridSize(size);
    }

    // novice-readiness spec 0.2.8 §3.2 Import (F3): the imported grid is born numbered.
    // ImportPanel builds every cell with `number: null`, and useNumbering fires only on a
    // structural-signature change (size + black layout), which an import over a grid with the
    // same size and layout does not cause. So the numbers are applied here, as New grid does;
    // the hook's server reconcile still runs on any real structural change. The imported
    // `numbering` field is intentionally not applied — numbers are computed from the grid.
    const normalisedGrid = localNumber(writeImportedGrid(importedGrid)).grid;
    setGrid(normalisedGrid);

    // Update symmetry setting if provided
    if (importedSymmetry !== undefined) {
      setSymmetryEnabled(importedSymmetry);
    }

    // A freshly imported grid is a new document (F10) and is born clean, so nothing saves it by itself; the save
    // machine reads it as unsaved all the same, since no saved grid holds it (novice-readiness spec 0.2.40 §3.4).
    setDocId(mintDocId());
    setSavedSig(docSigOf(size, normalisedGrid, importedClues));
    // The new docId commits a render later (this runs from ImportPanel's timer); marking the
    // replacement now keeps a save of the old document, granted in between, off the new one
    // (Phase 6R re-review N2). A fresh id has no stored entry, so no savedAt to expect.
    adoptSavedAt(null);

    // novice-readiness spec 0.2.8 §3.2 Import (M3): clear a finished run's result and
    // "Keep partial fill" offer, as New grid and Open saved do.
    autofill.discardRun();
    setSelectedCell(null);

    // Switch to edit tool to show the imported grid
    setCurrentTool('edit');
  }, [autofill.discardRun, adoptSavedAt, clearHistory, replaceDocument]);

  // Theme is an OVERLAY special-case, not a currentTool — it opens ThemeWordsPanel
  // rather than swapping the inspector. Every other rail id maps 1:1 to an inspector.
  // Spec 0.2.21 section 3.6: a rail click on another tool closes the panel by the same
  // path as its x (closeThemePanel), so the unmount-time stop of a running Apply All (0.2.19)
  // runs identically. The assistant is an overlay too, over the Theme panel if that is open: it covers that
  // panel and does not close it (plan of 2026-12-22, section A, point 9).
  const closeThemePanel = () => setShowThemePanel(false);
  const assistant = useAssistant({
    size: gridSize,
    grid,
    themeSet,
    wordlists: validationWordlists(autofillWordlists),
    minScore: checkMinScore,
    anyScoreUpTo: checkAnyScoreUpTo,
    verdictsEpoch,
    docEpoch,
    docId,
    selectedCell,
    area,
  });
  // Decisions 20, 31 and 35 (milestone-1 spec, section 6): the lines of typed text or of a file, or the entries of a
  // crossword file, are added to the document's set. The panel passes the `docId` it captured when the file was chosen; a read that
  // ends after `docId` changed (New grid, Open, import, a forking save) adds nothing, here and
  // not in the panel, which may be unmounted by then, and the return value `false` tells the panel so.
  // Typed text passes no id and is never checked.
  const addToThemeSet = useCallback(
    (add, added, fileDocId) => {
      if (fileDocId !== undefined && fileDocId !== docIdRef.current) {
        pushToast({
          kind: 'info',
          message: 'The theme list was not loaded because the grid changed while it loaded.',
        });
        return false;
      }
      setThemeSet((prev) => add(prev, added));
      return true;
    },
    [pushToast]
  );
  const addThemeText = useCallback((text, fileDocId) => addToThemeSet(addThemeLines, text, fileDocId), [addToThemeSet]);
  // Decision 36 (milestone-1 spec, section 6): the set before `Remove all`, kept here so that the offer to put its
  // entries back outlives the panel. It ends with the document and with the next entry.
  const [removedTheme, setRemovedTheme] = useState(null);
  const themeEntryCount = themeSet?.entries?.length ?? 0;
  useEffect(() => {
    if (themeEntryCount > 0) setRemovedTheme(null);
  }, [themeEntryCount]);
  const offeredBack = removedTheme && removedTheme.docEpoch === docEpoch && themeEntryCount === 0 ? removedTheme.set : null;
  const selectTool = (id) => {
    setShowAssistant(id === 'assistant');
    if (id === 'assistant') return;
    if (id === 'theme') {
      setShowThemePanel(true);
      return;
    }
    closeThemePanel();
    setCurrentTool(id);
  };

  // ToolRail GRID stats (module-level calculateGridStats), null-guarded so an uninitialized grid
  // renders zeros, not a crash. The word counts and the limits are the validation answer's (plan
  // of 2026-12-18, item A): one count, the CLI's, of entries of three letters or more. They are
  // shown only for the size they were asked for, and until they are in the words show a dash.
  // After a change of pattern the last counts stay, greyed (`outdated`), until the recount is in.
  const gridStats = grid ? calculateGridStats(grid) : null;
  const sizeCounts = validatedCounts && validatedCounts.size === gridSize ? validatedCounts : null;
  const railStats = gridStats
    ? {
        total: gridStats.totalCells,
        black: gridStats.blackSquares,
        blackPct: gridStats.blackSquarePercent,
        fillPct: gridStats.fillPercent,
        words: sizeCounts ? sizeCounts.words : null,
        threeLetter: sizeCounts ? sizeCounts.threeLetter : null,
        limits: sizeCounts ? sizeCounts.limits : null,
        outdated: Boolean(sizeCounts) && countsOutdated,
      }
    : { total: 0, black: 0, blackPct: 0, fillPct: 0, words: 0 };

  // The open entry with the fewest words left (the live fill check's `tightest`), under its clue
  // number, for the rail's line. A click selects it and gives the grid the keyboard.
  const tightestCell = fillCheck.tightest && grid?.[fillCheck.tightest.row]?.[fillCheck.tightest.col];
  const railTightest = tightestCell
    ? { number: tightestCell.number, direction: fillCheck.tightest.direction, count: fillCheck.tightest.count }
    : null;
  const selectTightest = () => {
    const { row, col, direction } = fillCheck.tightest;
    setSelectedCell({ row, col, direction });
    document.querySelector('.xw-grid-focus')?.focus();
  };

  return (
    <Panes>
      {/* react-hot-toast surface — KEPT: Autofill/Theme/BlackSquare panels still call
          toast.* directly. App's own toasts use the bench ToastProvider (pushToast). */}
      <Toaster
        position="top-right"
        toastOptions={{
          success: {
            duration: 3000,
            style: { background: '#4caf50', color: '#fff' },
          },
          error: {
            duration: 4000,
            style: { background: '#f44336', color: '#fff' },
          },
        }}
      />

      <TopBar
        status={health}
        savedLabel={savedLabel}
        onVerify={handleVerifyWords}
        onClean={handleCleanGrid}
        editingPaused={editingPaused}
        canUndo={canUndo}
        canRedo={canRedo}
        batchOpen={batchOpen}
        onUndo={undo}
        onRedo={redo}
        onSave={openSavePrompt}
        savePrompt={
          savePrompt && (
            <SaveNamePrompt
              initialName={savePrompt.initialName}
              entries={savePrompt.entries}
              currentId={savePrompt.currentId}
              onConfirm={confirmSaveName}
              onCancel={closeSavePrompt}
            />
          )
        }
        onToggleTheme={() => setDark((v) => !v)}
        dark={dark}
      />

      <div className="xw-body">
        <ToolRail
          tool={showAssistant ? 'assistant' : showThemePanel ? 'theme' : currentTool}
          onSelectTool={selectTool}
          viewToggles={{ symmetry: symmetryEnabled, fillCheck: fillCheckEnabled }}
          onToggleView={(which) =>
            which === 'fillCheck' ? setFillCheckEnabled((v) => !v) : setSymmetryEnabled((v) => !v)
          }
          stats={railStats}
          violations={violations}
          unverified={unverified}
          tightest={railTightest}
          onSelectTightest={selectTightest}
        />
        <PaneDivider side="left" />

        <main className="xw-canvas">
          {restoredBanner && (
            <RestoreBanner
              name={restoredBanner.name}
              savedAt={restoredBanner.savedAt}
              onStartBlank={() => {
                // PD-6-G9: opens the Grid tool, where New grid is; it creates nothing itself.
                setCurrentTool('edit');
                setRestoredBanner(null);
              }}
              onDismiss={() => setRestoredBanner(null)}
            />
          )}
          {pendingClean && (
            <InlineConfirm
              message={`Clean will remove ${pendingClean.blanks.length} letter${pendingClean.blanks.length === 1 ? '' : 's'}`}
              confirmLabel="Clean"
              cancelLabel="Cancel"
              onConfirm={acceptClean}
              onCancel={() => setPendingClean(null)}
            />
          )}
          {pendingEmpty && (
            <InlineConfirm
              message={emptyQuestion(pendingEmpty.plan)}
              confirmLabel="Empty"
              onConfirm={acceptEmpty}
              onCancel={() => setPendingEmpty(null)}
            />
          )}
          {grid ? (
            <>
            <CrosswordGrid
              grid={grid}
              focus={selectedCell ? { row: selectedCell.row, col: selectedCell.col } : null}
              selectedDir={selectedCell?.direction || 'across'}
              heatmap={null}
              onFocus={handleGridFocus}
              onMoveFocus={handleGridMoveFocus}
              onRotateDir={handleGridRotateDir}
              onSetLetter={setLetter}
              onToggleBlack={toggleBlackSquare}
              onToggleLock={toggleThemeLock}
              onToggleThemeWord={toggleThemeWord}
              editingPaused={editingPaused}
              deadCells={fillCheck.deadCells}
              redSquare={fillCheck.redSquare}
              entryCounts={fillCheck.counts}
              previewLetters={previewedFill?.letters ?? (areaFill.shown ? areaFill.preview : sharedLetters)}
              previewEmptied={previewedFill?.emptied}
              placementPreview={placementPreview ?? previewedFill?.placement}
              partnerSquares={partnerSlot.squares}
              area={area}
              onAreaChosen={areaOffered && choosingArea ? handleAreaChosen : null}
            />
            <ThemeWordButton
              grid={grid}
              selectedCell={selectedCell}
              paused={editingPaused || batchOpen}
              onToggle={(row, col, direction) => {
                toggleThemeWord(row, col, direction);
                document.querySelector('.xw-grid-focus')?.focus();
              }}
            />
            <PartnerSlotLine
              slot={partnerSlot.slot}
              onPlace={placePartner}
              onPreview={setPreviewedPlacement}
              onHide={partnerSlot.hide}
            />
            <ProcedureBlock line={procedure.line} current={procedure.current} />
            <FillCheckLine
              check={fillCheck}
              grid={grid}
              minScore={minScore}
              atMinScore={checksAtMinScore}
              onAtMinScoreChange={setChecksAtMinScore}
              anyScoreUpTo={anyScoreUpTo}
              onAnyScoreUpToChange={setAnyScoreUpTo}
              onEmptySquare={onEmptySquare}
              squareLetters={squareLetters}
            />
            <GridHintLine />
            </>
          ) : (
            <div className="grid-editor-loading">Initializing grid...</div>
          )}
        </main>

        <PaneDivider side="right" />
        <aside className="xw-inspector-shell">
          {currentTool === 'edit' && (
            <div className="xw-inspector">
              <GridPanel
                grid={grid}
                clues={clues}
                theme={themeSet}
                gridSize={gridSize}
                selectedCell={selectedCell}
                symmetryEnabled={symmetryEnabled}
                editingPaused={editingPaused}
                repairPaused={editingPaused || batchOpen}
                onToggleBlack={toggleBlackSquare}
                onSwapThemeWords={swapWords}
                onFlipGrid={flipWholeGrid}
                onEmpty={askEmpty}
                onNewGrid={createNewGrid}
                onOpenBegin={beginOpen}
                onOpenSaved={openSavedEntry}
                onDeleted={onEntryDeleted}
              />
            </div>
          )}

          {currentTool === 'search' && (
            <div className="xw-inspector">
              <section className="xw-insp-section xw-marked-area" aria-label="Marked area">
                <ChosenArea
                  area={area}
                  choosing={choosingArea}
                  onChoosing={setChoosingArea}
                  onClear={() => setChosenArea(null)}
                  clearLabel="Clear the area"
                  buttonClass="xw-ghost-btn"
                  {...emptyAreaProps}
                />
              </section>
              <RankedWords
                grid={grid}
                gridSize={gridSize}
                wordlists={validationWordlists(autofillWordlists)}
                minScore={checkMinScore}
                anyScoreUpTo={checkAnyScoreUpTo}
                selectedCell={selectedCell}
                themeSet={themeSet}
                editingPaused={editingPaused}
                areaWords={areaWords}
                onPreviewFill={previewFill}
                onSelectWord={handleRankedSelect}
                onVerdictsChanged={noteVerdictsChanged}
                verdictsEpoch={verdictsEpoch}
              />
              <WordPlaces
                grid={grid}
                gridSize={gridSize}
                themeSet={themeSet}
                wordlists={validationWordlists(autofillWordlists)}
                minScore={checkMinScore}
                anyScoreUpTo={checkAnyScoreUpTo}
                docEpoch={docEpoch}
                onApplyPlacement={handleThemeWordApplied}
                onWriteWord={handleRankedSelect}
                onPreviewPlacement={setPreviewedPlacement}
                editingPaused={editingPaused}
                verdictsEpoch={verdictsEpoch}
              />
              <PatternMatcher
                selectedCell={selectedCell}
                onSelectWord={handlePatternSelect}
                wordlists={autofillWordlists}
                onWordlistsChange={setAutofillWordlists}
                editingPaused={editingPaused}
              />
            </div>
          )}

          {currentTool === 'autofill' && (
            <div className="xw-inspector">
              <AutofillPanel
                machine={autofill}
                grid={grid}
                docId={docId}
                wordlists={autofillWordlists}
                onWordlistsChange={setAutofillWordlists}
                minScore={minScore}
                onMinScoreChange={setMinScore}
                areaFill={areaFill}
                area={area}
                choosingArea={choosingArea}
                onChoosingArea={setChoosingArea}
                onAcceptArea={handleAcceptArea}
                onEmptyArea={emptyAreaProps.onEmpty}
                emptyAreaDisabled={emptyAreaProps.emptyDisabled}
              />
            </div>
          )}

          {currentTool === 'clues' && grid && (
            <div className="xw-inspector">
              {/* Decision 3 (clue-authoring spec 0.1.4, section 1): clues are written here only. */}
              <CluesPanel
                key={docEpoch}
                grid={grid}
                clues={clues}
                displayStatuses={displayStatuses}
                checks={clueChecks}
                selectedCell={selectedCell}
                editingPaused={editingPaused}
                onCommit={(key, draft) => commitClue(key, draft, docEpoch)}
                commitDraftRef={commitClueDraftRef}
                onKeep={keepClue}
                onDelete={deleteClue}
                onSelect={(row, col, direction) => setSelectedCell({ row, col, direction })}
              />
            </div>
          )}

          {currentTool === 'review' && (
            <div className="xw-inspector">
              {/* docs/specs/CLI_SPEC.md, `review`: a click selects the entry, or the square of a crossing, and gives the grid the keyboard. */}
              <ReviewList
                grid={grid}
                gridSize={gridSize}
                wordlists={validationWordlists(autofillWordlists)}
                theme={themeSet}
                editingPaused={editingPaused}
                onVerdictsChanged={noteVerdictsChanged}
                verdictsEpoch={verdictsEpoch}
                onSelectEntry={(row, col, direction) => {
                  setSelectedCell({ row, col, direction });
                  document.querySelector('.xw-grid-focus')?.focus();
                }}
              />
            </div>
          )}

          {currentTool === 'lists' && (
            <div className="xw-inspector">
              <WordListPanel
                onVerdictsChanged={noteVerdictsChanged}
                verdictsEpoch={verdictsEpoch}
                wordlists={autofillWordlists}
                onWordlistsChange={setAutofillWordlists}
                onWordlistDeleted={(key) => setAutofillWordlists((prev) => prev.filter((k) => k !== key))}
                onWordlistImported={(key) =>
                  setAutofillWordlists((prev) => (prev.includes(key) ? prev : [...prev, key]))
                }
              />
            </div>
          )}

          {currentTool === 'import' && (
            <div className="xw-inspector">
              <ImportPanel
                onImport={handleGridImport}
                currentGridSize={gridSize}
                editingPaused={editingPaused}
                gridHasContent={documentHasContent(grid, clues, themeSet)}
                beginImport={beginOpen}
              />
            </div>
          )}

          {currentTool === 'export' && (
            <div className="xw-inspector">
              <ExportPanel
                grid={grid}
                gridSize={gridSize}
                clues={clues}
                theme={themeSet}
              />
            </div>
          )}
        </aside>
      </div>

      {/* Theme Words Panel — overlay (position:fixed), toggled independently of currentTool */}
      {showThemePanel && (
        <ThemeWordsPanel
          grid={grid}
          gridSize={gridSize}
          docId={docId}
          // Decision 19 and Decision 32 (milestone-1 spec, section 6): the panel takes the set and one
          // function per operation, each applied to the set App holds.
          themeSet={themeSet}
          wordlists={validationWordlists(autofillWordlists)}
          minScore={checkMinScore}
          anyScoreUpTo={checkAnyScoreUpTo}
          docEpoch={docEpoch}
          onAddLines={addThemeText}
          onAddEntries={(added, fileDocId) => addToThemeSet(addThemeEntries, added, fileDocId)}
          onRemoveAll={() => {
            setRemovedTheme({ set: themeSet, docEpoch });
            setThemeSet(removeAllThemeEntries);
          }}
          onPutBack={() => setThemeSet((prev) => putThemeEntriesBack(prev, offeredBack))}
          removedCount={offeredBack ? offeredBack.entries.length : null}
          onRemoveEntry={(index) => setThemeSet((prev) => removeThemeEntry(prev, index))}
          onSetEntryAside={(index) => setThemeSet((prev) => setThemeEntryAside(prev, index))}
          onBringEntryBack={(index) => setThemeSet((prev) => bringThemeEntryBack(prev, index))}
          onToggleMust={(index) => setThemeSet((prev) => toggleThemeMust(prev, index))}
          onToggleRevealer={(index) => setThemeSet((prev) => toggleThemeRevealer(prev, index))}
          onToggleCentre={(index) => setThemeSet((prev) => toggleThemeCentre(prev, index))}
          onSetTitle={(title) => setThemeSet((prev) => setThemeTitle(prev, title))}
          onApplyPlacement={handleThemeWordApplied}
          onPreviewPlacement={setPreviewedPlacement}
          onBatchBegin={beginBatch}
          onBatchEnd={commitBatch}
          editingPaused={editingPaused}
          onClose={closeThemePanel}
          covered={showAssistant}
        />
      )}

      {showAssistant && (
        <div className="assistant-panel">
          <div className="panel-header">
            <h2>Assistant</h2>
            <button className="close-btn" onClick={() => setShowAssistant(false)}>×</button>
          </div>
          <AssistantView
            chat={assistant}
            grid={grid}
            themeSet={themeSet}
            onAdd={addThemeText}
            onChangeSquares={changeTriedSquares}
            addDisabled={editingPaused || batchOpen}
            editingPaused={editingPaused}
            area={area}
            choosingArea={choosingArea}
            onChoosingArea={setChoosingArea}
            onClearArea={() => setChosenArea(null)}
            onShown={showAssistantArea}
            onPreviewFill={previewFill}
            onWriteFill={handleWriteFill}
            onTakeBack={handleTakeBack}
            onVerdictsChanged={noteVerdictsChanged}
            onPlaceWords={handlePlaceWords}
            verdictsEpoch={verdictsEpoch}
          />
        </div>
      )}
    </Panes>
  );
}

export function calculateGridStats(grid) {
  let blackSquares = 0;
  let filledCells = 0;
  let totalCells = grid.length * grid.length;

  grid.forEach(row => {
    row.forEach(cell => {
      if (cell.isBlack) blackSquares++;
      else if (cell.letter) filledCells++;
    });
  });

  return {
    totalCells,
    blackSquares,
    blackSquarePercent: ((blackSquares / totalCells) * 100).toFixed(1),
    filledCells,
    // #64: an all-black grid has no white cells, so 0/0 would render "NaN%".
    fillPercent: totalCells === blackSquares
      ? '0.0'
      : ((filledCells / (totalCells - blackSquares)) * 100).toFixed(1)
  };
}

/** spec 0.2.27 §3.5 step 2 (#78): Clean's toast, counted from the cells it actually blanked. */
export function cleanedToast(n) {
  return `Removed ${n} letter${n === 1 ? '' : 's'} from invalid words`;
}

export default App;