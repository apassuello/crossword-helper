import React, { useState, useRef, useEffect } from 'react';
import { api } from '../api/client';
import toast from 'react-hot-toast';
import './ThemeWordsPanel.scss';

// novice-readiness spec 0.2.7 §3.8 (TH2b), plan default PD-6-G13: the spec says
// "debounced" and gives no value.
export const SUGGESTION_REFETCH_DEBOUNCE_MS = 400;

// apply-placement's 400 body carries the conflict reasons in `details` (client.js
// rule 5); `details` is polymorphic across endpoints, so guard the shape before
// reading it as a conflicts array. First detail, plus a count of the rest.
function conflictText(details) {
  if (!Array.isArray(details) || details.length === 0) return null;
  const [first, ...rest] = details;
  return rest.length > 0 ? `${first} (+${rest.length} more)` : first;
}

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
// out is accounted for. A failed check only loses the warning, never the apply.
async function shortEntriesFor(grid, blackSquares) {
  if (!grid || !blackSquares || blackSquares.length === 0) return '';
  try {
    const { short_entries: entries } = await api.themeShortEntries({ grid, blackSquares });
    return shortEntriesText(entries);
  } catch (error) {
    console.error('Error checking short entries:', error);
    return '';
  }
}

// novice-readiness spec 0.2.24 §3.8 (#80; TH3 ruled by owner 2026-10-31): true when every cell of
// `placement` already holds `word`'s letter and is theme-locked. Re-applying it changes nothing, so
// it is not "its own apply" for Apply All's count; the summary lists it as `WORD (already on grid)`.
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

/**
 * Decision 6 (milestone-1 spec, section 3): the panel's words are the document's theme set. App
 * passes it as `themeWords` (the set's words, `[]` for none) and takes a successfully loaded list
 * back through `onThemeLoad`; a refused load calls neither. Without `themeWords` the panel keeps
 * its own list, as it did before the set was document state.
 */
function ThemeWordsPanel({
  grid,
  gridSize,
  docId,
  themeWords: documentWords,
  onThemeLoad,
  onApplyPlacement,
  onBatchBegin,
  onBatchEnd,
  onClose,
  editingPaused = false,
}) {
  const [file, setFile] = useState(null);
  const [ownWords, setOwnWords] = useState([]);
  const fromDocument = Array.isArray(documentWords);
  const themeWords = fromDocument ? documentWords : ownWords;
  // The showing suggestions are kept with the words they were computed for, and show only while
  // those are the panel's words: a set replaced from outside leaves none of the old set's on show.
  const wordsKey = JSON.stringify(themeWords);
  const wordsKeyRef = useRef(wordsKey);
  wordsKeyRef.current = wordsKey;
  const [suggestionState, setSuggestionState] = useState(null); // { key, list } | null
  const suggestions = suggestionState && suggestionState.key === wordsKey ? suggestionState.list : null;
  // The words key the latest suggestion request was made for, so a set arriving from outside is
  // analysed once, and not again when a load of it has just asked.
  const requestedKeyRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);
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

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    // Validate file size (max 1MB)
    if (selectedFile.size > 1024 * 1024) {
      toast.error('File too large (max 1MB)');
      return;
    }

    setFile(selectedFile);

    // Read file content
    const reader = new FileReader();
    reader.onload = (event) => {
      handleFileContent(event.target.result);
    };
    reader.onerror = () => {
      toast.error('Failed to read file');
    };
    reader.readAsText(selectedFile);
  };

  const handleFileContent = async (content) => {
    // The document this load starts on: App drops the list when the document has been replaced by
    // the time it is answered (the panel may be unmounted by then, so the guard is App's).
    const loadDocId = docIdRef.current;
    setLoading(true);
    setValidationErrors([]);

    try {
      // Upload to backend for parsing and validation
      const data = await api.themeUpload({
        content: content,
        gridSize: gridSize
      });

      // Check validation
      if (!data.validation.valid) {
        setValidationErrors(data.validation.errors);
        toast.error(`Invalid theme words: ${data.validation.errors[0]}`);
        setLoading(false);
        return;
      }

      // Show warnings if any
      if (data.validation.warnings.length > 0) {
        data.validation.warnings.forEach(warning => {
          toast(warning, { icon: '⚠️', duration: 4000 });
        });
      }

      if (fromDocument) {
        // `false` is App refusing a list that answered for a replaced document: no toast, no analysis.
        if (onThemeLoad?.(data.words, loadDocId) === false) return;
      } else setOwnWords(data.words);
      toast.success(`Loaded ${data.count} theme words`);

      // Auto-analyze placements
      await analyzePlacements(data.words);

    } catch (error) {
      console.error('Error uploading theme words:', error);
      toast.error('Failed to upload theme words');
    } finally {
      setLoading(false);
    }
  };

  // `silent` is the grid-change refetch (PD-6-G16): no loading overlay, no success toast.
  const analyzePlacements = async (words, { silent = false } = {}) => {
    // novice-readiness spec 0.2.8 §3.8 (G#77-ThemeWordsPanel.jsx:133): the signature
    // comes from the grid this request sends, not from a ref read after an await.
    const requestSig = gridSigOf(grid, gridSize);
    const token = ++requestTokenRef.current;
    const requestKey = JSON.stringify(words || themeWords);
    requestedKeyRef.current = requestKey;
    if (!silent) setLoading(true);

    // Convert frontend grid format to backend format if needed
    const convertGrid = (frontendGrid) => {
      if (!frontendGrid) return null;

      // If grid is already in the right format (array of arrays of strings), use it
      if (Array.isArray(frontendGrid) && Array.isArray(frontendGrid[0])) {
        if (typeof frontendGrid[0][0] === 'string') {
          return frontendGrid;
        }

        // Convert from object format to string format
        return frontendGrid.map(row =>
          row.map(cell => {
            if (!cell) return '.';
            if (cell === '#' || cell.isBlack) return '#';
            if (cell.letter) return cell.letter;
            return '.';
          })
        );
      }
      return frontendGrid;
    };

    try {
      const data = await api.themeSuggestPlacements({
        themeWords: words || themeWords,
        gridSize: gridSize,
        existingGrid: convertGrid(grid),
        maxSuggestions: 3
      });

      // A response that is not for the latest request, or (refetch) not for the
      // latest grid signature, is dropped (novice-readiness spec 0.2.7 §3.8 (TH2b)).
      if (token !== requestTokenRef.current) return;
      if (silent && requestSig !== gridSigRef.current) return;
      // The words changed under the request (another set arrived from outside): not its answer.
      if (fromDocument && requestKey !== wordsKeyRef.current) return;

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
      const errorMsg = error.message || 'Failed to analyze placements';
      toast.error(errorMsg);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Decision 6 (milestone-1 spec, section 3): a set that arrives from outside (the panel opened on
  // a document that holds one, or New grid, Open saved or an import replacing it while the panel
  // is open) is shown at once, and its placement suggestions are fetched without a file being
  // chosen. Only for a document-held set: a standalone panel keeps its own list as before.
  useEffect(() => {
    if (!fromDocument) return;
    setSuggestionState((prev) => (prev && prev.key !== wordsKey ? null : prev));
    if (requestedKeyRef.current === wordsKey) return;
    if (themeWords.length > 0) {
      analyzePlacements(themeWords, { silent: true });
    } else {
      requestedKeyRef.current = wordsKey;
      requestTokenRef.current += 1; // an answer for the set that went is dropped
    }
    // analyzePlacements reads the grid at fire time; the trigger is the set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordsKey, fromDocument]);

  // A list is superseded while the grid signature differs from the one it was
  // fetched with (derived, not a timer flag): novice-readiness spec 0.2.7 §3.8 (TH2b).
  const isSuperseded = () => listSigRef.current !== gridSigRef.current;

  // novice-readiness spec 0.2.7 §3.8 (TH2b, PD-6-G13/G15): while suggestions show,
  // a grid change refetches for the same words after the debounce; suspended while
  // Apply All runs, then one refetch if the grid differs from the list's.
  useEffect(() => {
    if (!suggestions || applyingAll) return undefined;
    if (listSigRef.current === gridSig) return undefined;
    const timer = setTimeout(() => {
      analyzePlacements(themeWords, { silent: true });
    }, SUGGESTION_REFETCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // analyzePlacements and themeWords are read at fire time; the triggers are these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridSig, suggestions, applyingAll]);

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
      let currentGrid = grid; // Track grid state through applications
      const requestDocId = docId;

      runningRef.current = true;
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
          skipped.push(`${wordData.word} (already on grid)`);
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

      // Show results: novice-readiness spec 0.2.7 §3.8 (TH3, PD-6-G19). N counts only
      // the words this action applied; every skipped word is listed with its reason.
      // 0.2.24 (#104): the black squares App wrote for them, when there are any.
      const skippedText = skipped.length > 0 ? ` Skipped: ${skipped.join('; ')}` : '';
      const addedText =
        addedBlackSquares > 0
          ? ` (added ${addedBlackSquares} black square${addedBlackSquares === 1 ? '' : 's'})`
          : '';
      // runningRef stays set across this check: the loading toast is still showing, and a close
      // now must dismiss it (#111).
      const checked = successCount > 0 ? await shortEntriesFor(keptGrid, batchBlacks) : '';
      if (!mountedRef.current) return; // the unmount dismissed the loading toast
      const shortText = checked && warningStillFits(keptGrid, requestDocId) ? checked : '';
      setApplyingAll(false);
      runningRef.current = false;
      if (successCount > 0) {
        toast.success(`Applied ${successCount} theme words successfully${addedText}!${shortText}${skippedText}`, {
          id: 'apply-all',
        });
      } else {
        toast.error(`Could not apply any theme words${skippedText}`, { id: 'apply-all' });
      }
    } finally {
      endBatch();
    }
  };

  return (
    <div className="theme-words-panel">
      <div className="panel-header">
        <h2>🎯 Theme Words</h2>
        <button className="close-btn" onClick={onClose}>×</button>
      </div>

      <div className="panel-content">
        {/* File Upload Section */}
        <div className="upload-section">
          <h3>Upload Theme Words</h3>
          <p className="help-text">
            Upload a text file with one word per line (e.g., partner's name, special dates)
          </p>

          <div className="file-upload">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileSelect}
              style={{ display: 'none' }}
            />
            <button
              className="upload-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
            >
              📤 Choose File
            </button>
            {file && <span className="file-name">{file.name}</span>}
          </div>

          {validationErrors.length > 0 && (
            <div className="validation-errors">
              {validationErrors.map((error, i) => (
                <div key={i} className="error">{error}</div>
              ))}
            </div>
          )}
        </div>

        {/* Theme Words List */}
        {themeWords.length > 0 && (
          <div className="words-list">
            <h3>Loaded Words ({themeWords.length})</h3>
            <div className="words-chips">
              {themeWords.map((word, i) => (
                <span key={i} className="word-chip">
                  {word} <small>({word.length})</small>
                </span>
              ))}
            </div>
            {/* Manual analyze button if no suggestions yet */}
            {!suggestions && (
              <button
                className="analyze-btn"
                onClick={() => analyzePlacements(themeWords)}
                disabled={loading}
                style={{ marginTop: '10px', padding: '8px 16px' }}
              >
                📍 Analyze Placements
              </button>
            )}
          </div>
        )}

        {/* Placement Suggestions */}
        {suggestions && suggestions.length > 0 && (
          <div className="suggestions-section">
            <h3>Placement Suggestions</h3>
            <p className="help-text">
              Click "Apply This Placement" to place a word and lock it.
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
                  <div key={sugIdx} className="suggestion-card">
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
                    >
                      ✓ Apply This Placement
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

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
