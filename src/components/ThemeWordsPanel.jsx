import React, { useState, useRef, useEffect } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import toast from 'react-hot-toast';
import { conflictText } from '../lib/conflictText';
import { themeFileIsJson, themeFileLines, themeForCommands, themeSetOf } from '../lib/gridEdits';
import { STATUS_TEXT } from '../lib/themeStatus';
import { useThemePlaced } from '../hooks/useThemePlaced';
import InlineConfirm from './bench/InlineConfirm';
import ThemeFitList from './ThemeFitList';
import './ThemeWordsPanel.scss';

// novice-readiness spec 0.2.7 §3.8 (TH2b), plan default PD-6-G13: the spec says
// "debounced" and gives no value.
export const SUGGESTION_REFETCH_DEBOUNCE_MS = 400;

// novice-readiness spec 0.2.7 §3.8 (TH3, PD-6-G17): the reason Apply All gives for
// one word whose apply request failed. "skipped due to conflicts" only for a real
// conflicts array; status 0 (no response arrived) is "could not reach the server"; anything else is the
// error's own message. The synthesised HTTP_<status> code never reaches the user.
function describeApplyFailure(error) {
  const conflicts = conflictText(error.details);
  if (conflicts) return `skipped due to conflicts: ${conflicts}`;
  if (error.status === 0) return 'Could not reach the server';
  return error.message || 'Failed to apply placement';
}

// novice-readiness spec 0.2.8 §3.8 (PD-6-G12), 0.2.24 (#104): what onApplyPlacement returned,
// read once for both apply paths. Only `{ applied: true }` means App wrote the grid; it then
// carries the black squares it wrote. Anything else is a dropped reply: null.
function appliedBlackSquares(result) {
  if (!result || result.applied !== true) return null;
  return result.addedBlackSquares || 0;
}

// #111 (option A, the default ruled 2026-11-30): the empty 1-2 cell entries an apply's black
// squares left, from the reply's `short_entries`. The apply allows them (owner ruling 2026-10-29)
// but `validate` and fill reject them, so the toast names each one, 1-based like the conflict
// messages (spec 0.2.23 §3.8). '' when there are none.
export function shortEntriesText(entries) {
  if (!entries || entries.length === 0) return '';
  const at = ([r, c]) => `(${r + 1}, ${c + 1})`;
  const where = entries
    .map((cells) => (cells.length === 1 ? at(cells[0]) : `${at(cells[0])}-${at(cells[cells.length - 1])}`))
    .join(', ');
  const n = entries.length;
  return ` Left ${n} entr${n === 1 ? 'y' : 'ies'} shorter than 3 letters at ${where}: black ${n === 1 ? 'it' : 'them'} out before filling.`;
}

// #111 (Greptile, PR #137): the short entries are recomputed by the server on the grid the panel
// kept, never read off an apply reply, so a square the user blacked or typed while a request was
// out is accounted for. A failed check gives null: it loses the warning, never the apply.
async function shortEntriesFor(grid, blackSquares) {
  if (!grid || !blackSquares || blackSquares.length === 0) return '';
  try {
    const { short_entries: entries } = await api.themeShortEntries({ grid, blackSquares });
    return shortEntriesText(entries);
  } catch (error) {
    console.error('Error checking short entries:', error);
    return null;
  }
}

// novice-readiness spec 0.2.24 §3.8 (#80; TH3 ruled by owner 2026-10-31): true when every cell of
// `placement` already holds `word`'s letter and is theme-locked. Re-applying it changes nothing, so
// it is not "its own apply" for Apply All's count; the summary lists it under `Already on the grid`.
// A matching word that is not locked (typed by hand) still needs the apply that locks it.
// String cells ('#', '.', a letter) are never locked.
function isPlacedAndLocked(grid, word, { row, col, direction }) {
  return [...word].every((letter, i) => {
    const r = direction === 'across' ? row : row + i;
    const c = direction === 'across' ? col + i : col;
    const cell = Array.isArray(grid) && Array.isArray(grid[r]) ? grid[r][c] : null;
    return (
      !!cell &&
      typeof cell === 'object' &&
      cell.isThemeLocked === true &&
      (cell.letter || '').toUpperCase() === letter.toUpperCase()
    );
  });
}

// novice-readiness spec 0.2.7 §3.8 (TH2b): the per-cell [letter, isBlack] plus
// gridSize. Deliberately local: isError, number, isHighlighted, isThemeLocked and
// isAutofilled must not trigger a refetch, so lib/contentSig's contentSigOf is not reused.
function gridSigOf(grid, gridSize) {
  if (!Array.isArray(grid)) return JSON.stringify([gridSize, null]);
  return JSON.stringify([
    gridSize,
    grid.map((row) =>
      Array.isArray(row)
        ? row.map((cell) => {
            if (typeof cell === 'string') return cell === '#' ? ['', true] : [cell === '.' ? '' : cell, false];
            return [(cell && cell.letter) || '', !!(cell && cell.isBlack)];
          })
        : row
    ),
  ]);
}

const SUPERSEDED_MSG = 'Suggestions updated for the changed grid.';

// Decision 26 (milestone-1 spec, section 6): the statuses whose grid forms go to placement.
const PLACEABLE_STATUSES = ['paired', 'orphan', 'centre'];

function statusText(entry, report) {
  if (entry.status === 'centre') return report.centre && report.centre.fits === false ? 'centre, does not fit' : 'centre, fits';
  return STATUS_TEXT[entry.status] ?? entry.status;
}

// Decision 26 (milestone-1 spec, section 6): the entries that are paired, orphans or the centre, in the order
// of `entries`, each as its grid form and whether it is the centre: what the suggestions depend on.
const placeableOf = (report) =>
  report.entries
    .filter((e) => PLACEABLE_STATUSES.includes(e.status))
    .map((e) => ({ word: e.normalized, centre: e.status === 'centre' }));

const countOf = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

// Decision 36 (milestone-1 spec, section 6)
function removeAllQuestion(entries) {
  if (entries.length === 1) return 'Remove the only entry?';
  const aside = entries.filter((e) => e.aside === true).length;
  return `Remove all ${entries.length} entries${aside > 0 ? `, ${aside} of them set aside` : ''}?`;
}

// Decision 25 (milestone-1 spec, section 6): the summary line of a report that has answered, with the
// ` · ` joins and the left-out parts of the 0.4 defaults (section 6.2). Decision 34 (section 4) adds the
// theme letters.
function summaryOf(report) {
  const inSet = report.entries.filter((e) => !e.aside).length;
  const parts = [`${inSet} in the set`];
  const lengths = [...(report.lengths || [])]
    .sort((a, b) => a.length - b.length)
    .map((l) => `${l.indexes.length}×${l.length}`);
  if (lengths.length > 0) parts.push(lengths.join(', '));
  if (report.theme_size.letters > 0) parts.push(`${report.theme_size.letters} theme letters`);
  const orphans = (report.orphans || []).length;
  if (orphans > 0) parts.push(`${orphans} without a partner`);
  return parts.join(' · ');
}

// Decision 34 (milestone-1 spec, section 4): the figures as the CLI gives them, side by side, with no verdict.
function ThemeGuides({ size, guides }) {
  if (guides.length === 0) return <p className="theme-guides">No guide gives a theme size for {size} wide.</p>;
  return (
    <details className="theme-guides">
      <summary>What the guides say for {size} wide</summary>
      <ul>
        {guides.map(({ source, says }) => (
          <li key={source}>
            <strong>{source}</strong>: {says}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Decisions 19 to 26, 31, 33, 35 and 36 (milestone-1 spec, section 6): the theme workbench above the placement
 * block. App holds the document's set and passes it, with `docEpoch` and one function per operation
 * (Decision 32: all required; the panel has no list of its own). `docEpoch` changes exactly when App
 * replaces the document. `covered`: the assistant's panel lies over this one, which is hidden and not
 * unmounted, so that text typed here and a running Apply All go on.
 * `wordlists` is the ticked lists, for the list of the words not on the grid (`ThemeFitList`).
 * `removedCount` is how many entries `onPutBack` would bring back, null for none.
 */
function ThemeWordsPanel({
  grid,
  gridSize,
  docId,
  themeSet,
  wordlists,
  // The minimum score and short-entry cut-off the checks are asked with (null: none), for ThemeFitList.
  minScore = null,
  anyScoreUpTo = null,
  docEpoch,
  onAddLines,
  onAddEntries,
  onRemoveEntry,
  onRemoveAll,
  onPutBack,
  removedCount,
  onSetEntryAside,
  onBringEntryBack,
  onToggleMust,
  onToggleRevealer,
  onToggleCentre,
  onSetTitle,
  onApplyPlacement,
  onPreviewPlacement,
  onBatchBegin,
  onBatchEnd,
  onClose,
  editingPaused = false,
  covered = false,
}) {
  const entries = (themeSet && themeSet.entries) || [];
  const [addText, setAddText] = useState('');
  const [askingRemoveAll, setAskingRemoveAll] = useState(false);
  const entriesKey = JSON.stringify(entries);
  useEffect(() => setAskingRemoveAll(false), [entriesKey, docEpoch]);

  // Decision 25 (milestone-1 spec, section 6): what a report is for is the pair (the size, the entries).
  // The title is not part of it, so a title change neither asks nor makes a shown report stale
  // (Decision 23).
  const reportKey = JSON.stringify([gridSize, entries]);
  const reportKeyRef = useRef(reportKey);
  reportKeyRef.current = reportKey;
  const themeSetRef = useRef(themeSet);
  themeSetRef.current = themeSet;
  const entryCountRef = useRef(entries.length);
  entryCountRef.current = entries.length;
  const docEpochRef = useRef(docEpoch);
  docEpochRef.current = docEpoch;
  // { key, report } | { key, error } | null: shown only while `key` is what is on screen.
  const [reportState, setReportState] = useState(null);
  const shownReport = reportState && reportState.key === reportKey ? reportState : null;
  const report = shownReport && shownReport.report ? shownReport.report : null;
  const reportError = shownReport && shownReport.error ? shownReport.error : null;
  // The guides hang on the size alone, so those of the last report stay while a changed set is checked:
  // the rows below them would jump otherwise.
  const lastReport = reportState && reportState.report;
  const guides = lastReport && lastReport.size === gridSize ? lastReport.theme_size.guides : null;

  const onGrid = useThemePlaced({
    grid,
    gridSize,
    entries,
    docEpoch,
    enabled: !covered,
    waitMs: SUGGESTION_REFETCH_DEBOUNCE_MS,
  });

  // Decision 26 (milestone-1 spec, section 6): the placeable list, known only from a report for what is
  // on screen. Between a change of the entries and that report's answer it is `null` (ruling K,
  // milestone-1 spec, section 6.6): the suggestions are hidden and Find placements is disabled.
  const placeable = report ? placeableOf(report) : null;
  const placeableKey = placeable ? JSON.stringify(placeable) : null;
  const placeableKeyRef = useRef(placeableKey);
  placeableKeyRef.current = placeableKey;
  const placeableRef = useRef(placeable);
  placeableRef.current = placeable;

  // Decision 32 (milestone-1 spec, section 6): the showing suggestions are kept with the placeable list
  // they were asked for, and show only while that is the list on screen.
  const [suggestionState, setSuggestionState] = useState(null); // { key, list } | null
  const suggestions =
    placeableKey !== null && suggestionState && suggestionState.key === placeableKey ? suggestionState.list : null;
  // Decision 26 and ruling E (milestone-1 spec, sections 6.2 and 6.6): a refused or failed placement
  // request is a line in the placement block, for the list it was asked for.
  const [placementFailure, setPlacementFailure] = useState(null); // { key, message } | null
  const placementError =
    placementFailure && placementFailure.key === placeableKey ? placementFailure.message : null;
  const [loading, setLoading] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);
  const fileInputRef = useRef(null);

  // novice-readiness spec 0.2.7 §3.8 (TH2b): the signature the showing list was
  // fetched with, the latest request's token, and the live grid signature.
  const gridSig = gridSigOf(grid, gridSize);
  const gridSigRef = useRef(gridSig);
  gridSigRef.current = gridSig;
  // The live grid, for Apply All's already-in-place check (#80): the loop's `grid` is the one
  // it started from, and gridSig leaves out isThemeLocked.
  const liveGridRef = useRef(grid);
  liveGridRef.current = grid;
  const listSigRef = useRef(null);
  // #111: the document showing now, so a short-entries warning that lands after a switch to
  // another document is dropped rather than shown with the old grid's coordinates.
  const docIdRef = useRef(docId);
  docIdRef.current = docId;
  // The warning names cells of the grid it was computed on. If the user switched documents or
  // edited the grid (Undo included) while the check was out, its advice may already be wrong:
  // blacking a named square the user already blacked would turn it white (Greptile, PR #137).
  const warningStillFits = (checkedGrid, requestDocId) =>
    docIdRef.current === requestDocId && gridSigOf(checkedGrid, gridSize) === gridSigRef.current;
  const requestTokenRef = useRef(0);

  // novice-readiness spec 0.2.8 §3.8 (F1), 0.2.19: Apply All stops sending once the panel
  // is closed (unmounted), drops a reply that lands after the close, and shows no summary for
  // the closed run. Its loading toast is dismissed at unmount (not at reply time, when a
  // reopened panel's run could own the shared 'apply-all' id); runningRef gates that so a
  // finished run's summary is left alone.
  const mountedRef = useRef(true);
  const runningRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (runningRef.current) toast.dismiss('apply-all');
    };
  }, []);

  // Decision 20 (milestone-1 spec, section 6): "From file" reads the file here, in the browser, and
  // adds its lines as typed text is added. Decision 31: the document is the one open when the file was
  // chosen; App compares it with the one open when the read ends and refuses a replaced one. The add is
  // not gated on this panel still being mounted.
  const handleFileSelect = (e) => {
    const selectedFile = e.target.files[0];
    const chosenDocId = docId;
    // Decision 20: reset so the same file can be chosen again in a browser.
    e.target.value = '';
    if (!selectedFile) return;

    // Validate file size (max 1MB)
    if (selectedFile.size > 1024 * 1024) {
      toast.error('File too large (max 1MB)');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      handleFileContent(event.target.result, chosenDocId);
    };
    reader.onerror = () => {
      toast.error('Failed to read file');
    };
    reader.readAsText(selectedFile);
  };

  // Decision 35 (milestone-1 spec, section 6). An add that answers `false` is App refusing what was read for a
  // document that has been replaced: it said so itself.
  const handleFileContent = async (content, chosenDocId) => {
    if (!themeFileIsJson(content)) {
      const lines = themeFileLines(content);
      if (lines.length === 0) toast('No entries in the file');
      else if (onAddLines(lines.join('\n'), chosenDocId) !== false) toast.success(`Added ${countOf(lines.length)}`);
      return;
    }
    let answer;
    try {
      answer = await api.importGrid({ text: content });
    } catch (error) {
      const reason = error.status === 0 ? 'Could not reach the server' : error.message;
      toast.error(`${error.code === 'INVALID_GRID' ? 'Not a crossword file' : 'Could not read the file'}: ${reason}`);
      return;
    }
    const fileEntries = themeSetOf(answer.theme)?.entries ?? [];
    if (fileEntries.length === 0) toast('No theme entries in the file');
    else if (onAddEntries(fileEntries, chosenDocId) !== false) toast.success(`Added ${countOf(fileEntries.length)}`);
  };

  // Decision 20 (milestone-1 spec, section 6): Add takes the box's lines and empties the box.
  const handleAdd = () => {
    onAddLines(addText);
    setAddText('');
  };

  // `silent` is the unasked fetch and the grid-change refetch (PD-6-G16): no loading overlay, no success toast.
  const analyzePlacements = async (entries, { silent = false } = {}) => {
    // novice-readiness spec 0.2.8 §3.8 (G#77-ThemeWordsPanel.jsx:133): the signature
    // comes from the grid this request sends, not from a ref read after an await.
    const requestSig = gridSigOf(grid, gridSize);
    const token = ++requestTokenRef.current;
    const requestKey = JSON.stringify(entries);
    setPlacementFailure(null);
    if (!silent) setLoading(true);

    try {
      const data = await api.themeSuggestPlacements({
        grid: toCliStrings(grid),
        size: gridSize,
        theme: themeForCommands(themeSetRef.current),
      });

      // A response that is not for the latest request, or (refetch) not for the
      // latest grid signature, is dropped (novice-readiness spec 0.2.7 §3.8 (TH2b)).
      if (token !== requestTokenRef.current) return;
      if (silent && requestSig !== gridSigRef.current) return;
      // Decision 32 (milestone-1 spec, section 6): the placeable list changed under the request, or is
      // unknown while a report is awaited: not its answer, and it shows nothing, its toast included.
      if (requestKey !== placeableKeyRef.current) return;

      // Ensure suggestions are in correct format
      if (data.suggestions && Array.isArray(data.suggestions)) {
        listSigRef.current = requestSig;
        setSuggestionState({ key: requestKey, list: data.suggestions });
        if (!silent) {
          toast.success(`Found placement suggestions for ${data.suggestions.length} words!`);
        }
      } else {
        console.error('Invalid suggestions format:', data.suggestions);
        toast.error('Received invalid placement data');
      }

    } catch (error) {
      if (token !== requestTokenRef.current) return;
      console.error('Error analyzing placements:', error);
      if (requestKey !== placeableKeyRef.current) return;
      // Decision 26 and ruling E (milestone-1 spec, sections 6 and 6.6; ruling J for the refetch): the
      // message is a line in the placement block for an asked, an unasked and a refetch request alike,
      // and no toast.
      setPlacementFailure({ key: requestKey, message: error.message || 'Placement suggestions failed' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Decision 26 (milestone-1 spec, section 6): the unasked fetch is armed when the panel opens on a
  // document with an entry, or the document is replaced; ruling G (milestone-1 spec, section 6.6): the
  // first report asked for that document alone decides whether it goes.
  const unaskedArmedRef = useRef(false);
  // The unasked fetch reads the grid at fire time, as the refetch does.
  const analyzePlacementsRef = useRef(analyzePlacements);
  analyzePlacementsRef.current = analyzePlacements;
  useEffect(() => {
    unaskedArmedRef.current = entryCountRef.current > 0;
  }, [docEpoch]);

  const askReport = (key) => {
    const first = unaskedArmedRef.current;
    unaskedArmedRef.current = false;
    const epoch = docEpochRef.current;
    // An answer is used only when the entries and the size, and the document, are still the ones on screen.
    const stale = () => !mountedRef.current || key !== reportKeyRef.current || epoch !== docEpochRef.current;
    api
      .themeReport({ size: gridSize, theme: themeSetRef.current })
      .then((answer) => {
        if (stale()) return;
        if (!answer || !Array.isArray(answer.entries)) throw new Error('');
        setReportState({ key, report: answer });
        if (!first) return;
        const list = placeableOf(answer);
        // The list is known from now on, before React renders it: the request below may answer first.
        placeableKeyRef.current = JSON.stringify(list);
        if (list.length > 0) analyzePlacementsRef.current(list, { silent: true });
      })
      .catch((error) => {
        if (stale()) return;
        setReportState({ key, error: (error && error.message) || 'The theme report failed' });
      });
  };
  // Decision 25 (milestone-1 spec, section 6): ask 400 ms after the last change of the entries or the
  // size, and when the document is replaced; with no entry nothing is asked.
  useEffect(() => {
    if (entryCountRef.current === 0) {
      unaskedArmedRef.current = false; // Decision 26: a document with no entry gets no unasked fetch (ruling D)
      return undefined;
    }
    const timer = setTimeout(() => askReport(reportKey), SUGGESTION_REFETCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // askReport reads the set at fire time; the triggers are the key and the document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportKey, docEpoch]);

  // Decision 26 (milestone-1 spec, section 6): when the placeable list changes, suggestions for the old
  // one are dropped. While it is unknown they are only hidden (they may show again).
  useEffect(() => {
    if (placeableKey === null) return;
    setSuggestionState((prev) => (prev && prev.key !== placeableKey ? null : prev));
  }, [placeableKey]);

  // A list is superseded while the grid signature differs from the one it was
  // fetched with (derived, not a timer flag): novice-readiness spec 0.2.7 §3.8 (TH2b).
  const isSuperseded = () => listSigRef.current !== gridSigRef.current;

  // novice-readiness spec 0.2.7 §3.8 (TH2b, PD-6-G13/G15): while suggestions show,
  // a grid change refetches for the same list after the debounce; suspended while
  // Apply All runs, then one refetch if the grid differs from the list's.
  useEffect(() => {
    if (!suggestions || applyingAll) return undefined;
    if (listSigRef.current === gridSig) return undefined;
    const timer = setTimeout(() => {
      // Unknown while a report is awaited: the list shows again, and this effect runs again, then.
      if (placeableRef.current) analyzePlacements(placeableRef.current, { silent: true });
    }, SUGGESTION_REFETCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // analyzePlacements is read at fire time; the triggers are these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridSig, suggestions, applyingAll]);

  // The card the pointer or the Tab key came to last, by its place in the list: a refetch puts
  // another suggestion under a pointer that has not moved, and no event says so.
  const [previewCard, setPreviewCard] = useState(null); // { wordIdx, sugIdx } | null
  const previewed =
    previewCard && suggestions && !editingPaused && !isSuperseded()
      ? suggestions[previewCard.wordIdx]?.suggestions[previewCard.sugIdx] || null
      : null;
  useEffect(() => {
    if (!previewed) return undefined;
    onPreviewPlacement?.(previewed);
    return () => onPreviewPlacement?.(null);
  }, [previewed, onPreviewPlacement]);

  // Cards that go away send no leave or blur event.
  const listShowing = !!suggestions;
  useEffect(() => {
    if (!listShowing) setPreviewCard(null);
  }, [listShowing]);

  const handleApplyPlacement = async (wordData, suggestionIndex) => {
    const suggestion = wordData.suggestions[suggestionIndex];

    if (isSuperseded()) {
      toast(SUPERSEDED_MSG);
      return;
    }

    // novice-readiness spec 0.2.8 §3.8 (F1, F4): the grid and document this request is sent under.
    const sentGrid = grid;
    const requestDocId = docId;
    try {
      // Apply placement to grid
      const data = await api.themeApplyPlacement({
        grid: sentGrid,
        placement: {
          word: suggestion.word,
          row: suggestion.row,
          col: suggestion.col,
          direction: suggestion.direction
        }
      });

      // Update parent grid. App counts and toasts the black squares it wrote (#104); this
      // panel's own toast stays as it is.
      const applied = onApplyPlacement?.(data.grid, suggestion, {
        sentGrid,
        docId: requestDocId,
        addedBlackSquares: data.added_black_squares || [],
      });
      if (appliedBlackSquares(applied) === null) return;

      const checkedGrid = applied.grid || data.grid;
      const shortText = await shortEntriesFor(checkedGrid, data.added_black_squares);
      const showShort = shortText && warningStillFits(checkedGrid, requestDocId);
      toast.success(`Applied ${suggestion.word} to grid${showShort ? `.${shortText}` : ''}`);

    } catch (error) {
      console.error('Error applying placement:', error);
      toast.error(conflictText(error.details) || error.message || 'Failed to apply placement');
    }
  };

  // Apply all best placements at once
  const handleApplyAllPlacements = async () => {
    if (!suggestions || suggestions.length === 0) {
      toast.error('No placement suggestions available. Please analyze placements first.');
      return;
    }

    if (isSuperseded()) {
      toast(SUPERSEDED_MSG);
      return;
    }

    // Apply All is one undo step (novice-readiness spec 0.2.18 §3.9): the host opens its batch
    // before the first request and it closes on every path out, the early returns included.
    // The batch covers grid writes only, so it closes before the read-only short-entries check
    // (#111): endBatch runs once, there or in `finally` on every earlier exit.
    const batchToken = onBatchBegin?.();
    let batchOpen = true;
    const endBatch = () => {
      if (!batchOpen) return;
      batchOpen = false;
      onBatchEnd?.(batchToken);
    };
    try {
      setApplyingAll(true);
      let successCount = 0;
      let addedBlackSquares = 0; // written by App across the words (spec 0.2.24 §3.8, #104)
      const batchBlacks = []; // #111: every black square the applied words added
      let keptGrid = grid; // #111: the newest grid the panel knows, checked when the batch ends
      const skipped = []; // `WORD (reason)`, in suggestion order
      const alreadyOnGrid = [];
      let currentGrid = grid; // Track grid state through applications
      const requestDocId = docId;

      runningRef.current = true;
      toast.dismiss('apply-all-notice');
      toast.loading('Applying all theme words...', { id: 'apply-all' });

      for (const wordData of suggestions) {
        if (!mountedRef.current) break; // panel closed: send nothing further (F1)
        // Skip words with no valid placements
        if (!wordData.suggestions || wordData.suggestions.length === 0) {
          skipped.push(`${wordData.word} (no valid placement)`);
          continue;
        }

        // Get the best (first) suggestion
        const bestSuggestion = wordData.suggestions[0];

        // Already locked in place: no request, not counted (spec 0.2.24 §3.8, #80). Either grid
        // decides: in the chain, the reply would equal what was sent there, so App writes none
        // of it; on the live grid only, the user locked it while an earlier request was out, and
        // App keeps the user's cells (PR #112 review).
        if (
          isPlacedAndLocked(currentGrid, wordData.word, bestSuggestion) ||
          isPlacedAndLocked(liveGridRef.current, wordData.word, bestSuggestion)
        ) {
          alreadyOnGrid.push(wordData.word);
          continue;
        }

        // Skip if it has conflicts (WARNING in reasoning)
        if (bestSuggestion.reasoning && bestSuggestion.reasoning.includes('WARNING')) {
          skipped.push(
            `${wordData.word} (skipped due to conflicts: ${bestSuggestion.reasoning})`
          );
          continue;
        }

        try {
          // Apply this placement (word comes from wordData, not suggestion)
          const response = await api.themeApplyPlacement({
            grid: currentGrid,
            placement: {
              word: wordData.word,  // Use the actual word
              row: bestSuggestion.row,
              col: bestSuggestion.col,
              direction: bestSuggestion.direction
            }
          });
          if (!mountedRef.current) break; // panel closed while this request was out: drop its reply (F1)

          if (response && response.grid) {
            const sentGrid = currentGrid; // the grid this word's request was built from
            currentGrid = response.grid; // Update grid for next placement

            // Update parent grid. A dropped reply means the document the summary would
            // describe is gone, so stop and say nothing (spec 0.2.8 §3.8, PD-6-G12).
            const result = onApplyPlacement?.(currentGrid, bestSuggestion, {
              sentGrid,
              docId: requestDocId,
              addedBlackSquares: response.added_black_squares || [],
            });
            const added = appliedBlackSquares(result);
            if (added === null) {
              toast.dismiss('apply-all');
              runningRef.current = false;
              setApplyingAll(false);
              return;
            }
            successCount++;
            addedBlackSquares += added;
            batchBlacks.push(...(response.added_black_squares || []));
            keptGrid = result.grid || currentGrid;
          }
        } catch (error) {
          skipped.push(`${wordData.word} (${describeApplyFailure(error)})`);
          // the request was out while the user could edit: the live grid is now the newest
          keptGrid = liveGridRef.current;
        }
      }

      if (!mountedRef.current) return; // panel closed: no summary for a run the user closed (F1); the unmount dismissed its toast
      endBatch();

      // Show results: novice-readiness spec 0.2.7 §3.8 (TH3, PD-6-G19), reworded by the owner's
      // ruling of 2026-12-19: green only when every word went in and nothing short was left.
      // The first number counts only the words this action applied, the second leaves out those
      // already on the grid; every skipped word is listed with its reason.
      // 0.2.24 (#104): the black squares App wrote for them, when there are any.
      const total = suggestions.length - alreadyOnGrid.length;
      const skippedText = skipped.length > 0 ? ` Skipped: ${skipped.join('; ')}.` : '';
      const onGridText = alreadyOnGrid.length > 0 ? ` Already on the grid: ${alreadyOnGrid.join(', ')}.` : '';
      const addedText =
        addedBlackSquares > 0
          ? ` (added ${addedBlackSquares} black square${addedBlackSquares === 1 ? '' : 's'})`
          : '';
      // runningRef stays set across this check: the loading toast is still showing, and a close
      // now must dismiss it (#111).
      const checked = successCount > 0 ? await shortEntriesFor(keptGrid, batchBlacks) : '';
      if (!mountedRef.current) return; // the unmount dismissed the loading toast
      const shortText =
        checked === null || (checked && !warningStillFits(keptGrid, requestDocId))
          ? ' Entries shorter than 3 letters were not checked.'
          : checked;
      setApplyingAll(false);
      runningRef.current = false;
      const summary =
        total === 0
          ? 'Every theme word is already on the grid.'
          : `Placed ${successCount} of ${total} theme word${total === 1 ? '' : 's'}${addedText}.${skippedText}${shortText}${onGridText}`;
      if (total > 0 && successCount === total && !shortText) {
        toast.success(summary, { id: 'apply-all' });
      } else {
        // An id of its own: react-hot-toast keeps a toast's options when its id is used again, so a
        // later green summary would inherit this one's icon and duration.
        toast.dismiss('apply-all');
        const show = total > 0 && successCount === 0 ? toast.error : toast;
        show(summary, { id: 'apply-all-notice', icon: successCount > 0 ? '⚠️' : undefined, duration: 10000 });
      }
    } finally {
      endBatch();
    }
  };


  const hasSuggestions = !!suggestions && suggestions.length > 0;
  const hasAddable = addText.trim() !== '';
  // Decision 33 and ruling L (milestone-1 spec, sections 6.2 and 6.6): the add box, From file, the title,
  // the marks, Set aside, Bring back and Remove are disabled while editing is paused and while Apply All
  // runs, because the run places the list it started with. Used by those controls and no other: Find
  // placements, Apply This Placement, Apply All's own button and the close button keep their own conditions.
  const setControlsDisabled = editingPaused || applyingAll;
  const inSetRows = [];
  const asideRows = [];

  // Decision 21 (milestone-1 spec, section 6): the text as typed, then the grid form, the length and
  // the status, shown only from a report for what is on screen, and whether the grid holds it; Decision 22: a set-aside row has no
  // status and two controls; Decision 23: Revealer and Centre toggle a mark, as Must go in does; Decision 24: Remove deletes
  // at once; Decision 33 and ruling L: every control of the set is disabled while editing is paused or
  // Apply All runs.
  const renderRow = (entry, index, aside) => {
    const fact = report && report.entries[index];
    return (
      <li key={index} className="theme-entry">
        <span className="theme-entry-text">{entry.text}</span>
        {fact && (
          <>
            <span className="theme-entry-form">{fact.normalized}</span>
            <span className="theme-entry-length">{fact.length}</span>
            {!aside && <span className="theme-entry-status">{statusText(fact, report)}</span>}
          </>
        )}
        {onGrid.has(entry.text) && <span className="theme-entry-on-grid">on the grid</span>}
        <span className="theme-entry-controls">
          {aside ? (
            <button type="button" disabled={setControlsDisabled} onClick={() => onBringEntryBack(index)}>
              Bring back
            </button>
          ) : (
            <>
              <button
                type="button"
                aria-pressed={entry.must === true ? 'true' : 'false'}
                disabled={setControlsDisabled}
                onClick={() => onToggleMust(index)}
              >
                Must go in
              </button>
              <button
                type="button"
                aria-pressed={entry.revealer === true ? 'true' : 'false'}
                disabled={setControlsDisabled}
                onClick={() => onToggleRevealer(index)}
              >
                Revealer
              </button>
              <button
                type="button"
                aria-pressed={entry.centre === true ? 'true' : 'false'}
                disabled={setControlsDisabled}
                onClick={() => onToggleCentre(index)}
              >
                Centre
              </button>
              <button type="button" disabled={setControlsDisabled} onClick={() => onSetEntryAside(index)}>
                Set aside
              </button>
            </>
          )}
          <button type="button" disabled={setControlsDisabled} onClick={() => onRemoveEntry(index)}>
            Remove
          </button>
        </span>
      </li>
    );
  };
  entries.forEach((entry, index) => {
    if (entry.aside === true) asideRows.push(renderRow(entry, index, true));
    else inSetRows.push(renderRow(entry, index, false));
  });

  return (
    <div className="theme-words-panel" hidden={covered}>
      <div className="panel-header">
        <h2>Theme</h2>
        <button className="close-btn" onClick={onClose}>×</button>
      </div>

      <div className="panel-content">
        {/* Decision 19 (milestone-1 spec, section 6): the workbench, top to bottom */}
        <div className="theme-workbench">
          <div className="theme-field">
            <label htmlFor="theme-title-field">Title</label>
            {/* Decision 23: written as typed; Decision 33 and ruling L: disabled while a fill or Apply All runs */}
            <input
              id="theme-title-field"
              type="text"
              value={(themeSet && themeSet.title) || ''}
              disabled={setControlsDisabled}
              onChange={(e) => onSetTitle(e.target.value)}
            />
          </div>

          <div className="theme-add">
            <span className="theme-add-label">Add</span>
            <textarea
              aria-label="Add entries"
              placeholder="one entry per line, typed or pasted"
              rows={3}
              value={addText}
              disabled={setControlsDisabled}
              onChange={(e) => setAddText(e.target.value)}
            />
            <div className="theme-add-buttons">
              <button type="button" disabled={setControlsDisabled || !hasAddable} onClick={handleAdd}>
                Add
              </button>
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                disabled={setControlsDisabled}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                disabled={setControlsDisabled}
                onClick={() => fileInputRef.current?.click()}
              >
                From file
              </button>
            </div>
          </div>

          {/* Decision 25 and ruling I (milestone-1 spec, sections 6 and 6.6): a failed report is one line with its message, and no summary line */}
          {reportError && <div className="theme-report-error">{reportError}</div>}
          {entries.length > 0 && !reportError && (
            <div className="theme-summary">{report ? summaryOf(report) : 'Checking…'}</div>
          )}
          {entries.length > 0 && guides && <ThemeGuides size={gridSize} guides={guides} />}

          {entries.length > 0 && !askingRemoveAll && (
            <button
              type="button"
              className="theme-remove-all"
              disabled={setControlsDisabled}
              onClick={() => setAskingRemoveAll(true)}
            >
              Remove all
            </button>
          )}
          {entries.length > 0 && askingRemoveAll && (
            <InlineConfirm
              message={removeAllQuestion(entries)}
              confirmLabel="Remove all entries"
              confirmDisabled={setControlsDisabled}
              onConfirm={() => {
                setAskingRemoveAll(false);
                onRemoveAll();
              }}
              onCancel={() => setAskingRemoveAll(false)}
            />
          )}
          {removedCount !== null && (
            <div className="theme-removed">
              <span>Removed {countOf(removedCount)}</span>
              <button type="button" disabled={setControlsDisabled} onClick={onPutBack}>
                Put them back
              </button>
            </div>
          )}

          {inSetRows.length > 0 && <ul className="theme-set">{inSetRows}</ul>}
          {asideRows.length > 0 && (
            <div className="theme-aside">
              <h3>Set aside ({asideRows.length})</h3>
              <ul>{asideRows}</ul>
            </div>
          )}
        </div>

        {/* Placement block (Decision 26): Find placements, the failure line, the suggestions */}
        <div className="theme-placement">
          {!hasSuggestions && (
            <button
              className="analyze-btn"
              onClick={() => analyzePlacements(placeable)}
              // ruling H (milestone-1 spec, section 6.6): not disabled by a fill, as Analyze was not
              disabled={loading || !placeable || placeable.length === 0}
            >
              Find placements
            </button>
          )}
          {placementError && <div className="theme-placement-error">{placementError}</div>}
        </div>

        {/* Placement Suggestions */}
        {hasSuggestions && (

          <div className="suggestions-section">
            <h3>Placement Suggestions</h3>
            <p className="help-text">
              Point at a suggestion to see it on the grid. Click "Apply This Placement" to place a word and lock it.
            </p>

            {/* Apply All Button */}
            <div className="apply-all-section">
              <button
                className="apply-all-btn"
                onClick={handleApplyAllPlacements}
                disabled={applyingAll || loading || editingPaused}
              >
                {applyingAll ? '⏳ Applying...' : '🚀 Apply All Best Placements'}
              </button>
              <p className="apply-all-hint">
                Automatically place all theme words with their best non-conflicting positions
              </p>
            </div>

            {suggestions.map((wordData, wordIdx) => (
              <div key={wordIdx} className="word-suggestions">
                <h4>{wordData.word} <small>({wordData.length} letters)</small></h4>

                {wordData.suggestions.length === 0 && (
                  <div className="no-suggestions">
                    ⚠️ No valid placements found for this word
                  </div>
                )}

                {wordData.suggestions.map((suggestion, sugIdx) => (
                  <div
                    key={sugIdx}
                    className="suggestion-card"
                    onMouseEnter={() => setPreviewCard({ wordIdx, sugIdx })}
                    onMouseLeave={() => setPreviewCard(null)}
                  >
                    <div className="suggestion-header">
                      <span className="placement-info">
                        Row {suggestion.row + 1}, Col {suggestion.col + 1} ({suggestion.direction})
                      </span>
                      <span className={`score score-${Math.floor(suggestion.score / 20)}`}>
                        {suggestion.score}/100
                      </span>
                    </div>

                    <div className="reasoning">
                      {suggestion.reasoning}
                    </div>

                    <button
                      className="apply-btn"
                      disabled={editingPaused}
                      onClick={() => handleApplyPlacement(wordData, sugIdx)}
                      // Not onFocus: a clicked button keeps the focus after the pointer has left its card,
                      // and gets it again when the window does.
                      onKeyUp={(e) => e.key === 'Tab' && setPreviewCard({ wordIdx, sugIdx })}
                      // The pointer may be on another card by now.
                      onBlur={() =>
                        setPreviewCard((c) => (c && c.wordIdx === wordIdx && c.sugIdx === sugIdx ? null : c))
                      }
                    >
                      ✓ Apply This Placement
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* The words not on the grid, each with its places: read once the black squares are in */}
        <ThemeFitList
          grid={grid}
          gridSize={gridSize}
          themeSet={themeSet}
          wordlists={wordlists}
          minScore={minScore}
          anyScoreUpTo={anyScoreUpTo}
          docId={docId}
          onApplyPlacement={onApplyPlacement}
          onPreviewPlacement={onPreviewPlacement}
          editingPaused={editingPaused}
          disabled={applyingAll}
        />

        {/* Loading State */}
        {loading && (
          <div className="loading-overlay">
            <div className="spinner"></div>
            <p>Analyzing placements...</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default ThemeWordsPanel;
