import React, { useState, useRef } from 'react';
import './ImportPanel.scss';
import ProgressIndicator from './ProgressIndicator';
import InlineConfirm from './bench/InlineConfirm';
import { api } from '../api/client';

// novice-readiness spec 0.2.8 §3.2 Import (Q2): same text as New grid and Open saved.
const REPLACE_MESSAGE = 'Replace the current grid? Unsaved changes are lost.';

function ImportPanel({
  onImport,
  currentGridSize,
  editingPaused = false,
  gridHasContent = false,
  beginImport,
}) {
  const [importMethod, setImportMethod] = useState('file'); // 'file' or 'paste'
  const [jsonInput, setJsonInput] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const fileInputRef = useRef(null);
  // Counts file checks, from the moment the user picks a file or presses Validate: a read or a
  // reply that is not the latest check's is dropped, so an older, slower check can never replace a
  // newer preview or error, even while the newer file is still being read.
  const checkSeq = useRef(0);

  /**
   * Convert CLI grid format to frontend format
   * CLI: ["A", "B", "#", "."]
   * Frontend: {letter: "A", isBlack: false, isThemeLocked: false, number: null, isError: false, isHighlighted: false}
   * `themeCells` are the squares with a theme mark (novice-readiness spec 0.2.35, section 3.10).
   */
  const convertGridFormat = (cliGrid, size, themeCells = []) => {
    const marked = new Set(themeCells.map(([row, col]) => `${row},${col}`));
    const frontendGrid = [];

    for (let row = 0; row < size; row++) {
      const frontendRow = [];
      for (let col = 0; col < size; col++) {
        const cliCell = cliGrid[row][col];
        const cell = {
          letter: '',
          isBlack: false,
          isThemeLocked: marked.has(`${row},${col}`),
          number: null,
          isError: false,
          isHighlighted: false
        };

        if (cliCell === '#') {
          cell.isBlack = true;
        } else if (cliCell !== '.' && cliCell !== '') {
          cell.letter = cliCell;
        }

        frontendRow.push(cell);
      }
      frontendGrid.push(frontendRow);
    }

    return frontendGrid;
  };

  /**
   * Check a grid file's text with the CLI and show its preview (#114). The browser parses and
   * validates nothing: `api.importGrid` returns the CLI's normalized `{size, grid}` and, when the
   * file has the key, its `clues` unchecked; those are checked after the confirm (spec 3.5).
   */
  const checkFileText = async (text, seq) => {
    try {
      const reply = await api.importGrid({ text });
      if (seq !== checkSeq.current) return;
      const data = { size: reply.size, grid: reply.grid, numbering: {} };
      // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.5 "browser import": `clues` is
      // carried only when the file had the key, with the raw value (`null` included), so
      // `'clues' in data` tells a checked import from one with no clues. The CLI validates it.
      if ('clues' in reply) data.clues = reply.clues;
      // Decision 6 (milestone-1 spec, section 3): the file's `theme`, as the CLI returned it, rides
      // along when the reply has the key; the document decides what counts as a set (Decision 28,
      // milestone-1 spec, section 6).
      if ('theme' in reply) data.theme = reply.theme;
      if ('theme_cells' in reply) data.themeCells = reply.theme_cells;
      const previewText = `Size: ${data.size}×${data.size}\nCells: ${data.size * data.size}\nFilled: ${countFilledCells(data.grid)}`;
      setPreview({ text: previewText, data });
    } catch (err) {
      if (seq !== checkSeq.current) return;
      const message = err && err.message;
      setError(err && err.status === 400 ? message : `Could not check the file: ${message}.`);
      setPreview(null);
    }
    setIsProcessing(false);
  };

  /**
   * Handle file upload
   */
  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    // Check file extension
    if (!file.name.endsWith('.json')) {
      setError('Invalid file type. Please select a .json file.');
      return;
    }

    const seq = ++checkSeq.current;
    setIsProcessing(true);
    setError(null);
    setPreview(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      if (seq === checkSeq.current) checkFileText(e.target.result, seq);
    };

    reader.onerror = () => {
      if (seq !== checkSeq.current) return;
      setError('Failed to read file');
      setIsProcessing(false);
    };

    reader.readAsText(file);
  };

  /**
   * Handle JSON paste
   */
  const handlePasteValidation = () => {
    if (!jsonInput.trim()) {
      setError('Please paste JSON data');
      return;
    }

    const seq = ++checkSeq.current;
    setIsProcessing(true);
    setError(null);
    setPreview(null);

    checkFileText(jsonInput, seq);
  };

  /**
   * Count filled cells for preview
   */
  const countFilledCells = (grid) => {
    let count = 0;
    for (const row of grid) {
      for (const cell of row) {
        if (cell !== '#' && cell !== '.' && cell !== '') {
          count++;
        }
      }
    }
    return count;
  };

  /**
   * Handle import action
   */
  const handleImportClick = () => {
    if (!preview || !preview.data) {
      setError('No valid data to import. Please validate first.');
      return;
    }

    // Q2: over a grid with any letter or black square, the button only opens the confirm.
    // The import itself (`performImport`) is reached from the confirm's Replace alone, so a
    // second press of this button can never replace the grid. Cancel keeps the preview.
    if (gridHasContent) {
      setConfirmingReplace(true);
      return;
    }
    performImport();
  };

  const performImport = async () => {
    if (!preview || !preview.data) {
      setError('No valid data to import. Please validate first.');
      return;
    }
    setConfirmingReplace(false);

    // Spec section 3.5 (ruled 2026-11-01) and novice-readiness spec 0.2.10 section 3.4: the
    // replacement count is captured here, at the confirm's Replace (or at the click when no
    // confirm shows), because the clue check below may outlast a New grid.
    const token = beginImport ? beginImport() : undefined;

    setIsProcessing(true);
    setError(null);

    const { size, grid, numbering, themeCells } = preview.data;
    let clues = {};
    // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.5 "browser import": after the
    // confirm and before apply, a file with a `clues` key (`{}` and `null` included) is checked by
    // the CLI. A 400 shows its message; any other failure refuses. Nothing is applied on either.
    if ('clues' in preview.data) {
      try {
        const sentGrid = grid.map((row) => row.map((cell) => (cell === '' ? '.' : cell)));
        await api.checkClues({ size, grid: sentGrid, clues: preview.data.clues });
        clues = preview.data.clues;
      } catch (err) {
        const message = err && err.message;
        setError(
          err && err.status === 400
            ? message
            : `Could not check the clues: ${message}.`
        );
        setIsProcessing(false);
        return;
      }
    }

    // Small delay to show processing state
    setTimeout(() => {
      try {
        // Convert to frontend format
        const frontendGrid = convertGridFormat(grid, size, themeCells);

        // Call the onImport callback
        onImport({
          grid: frontendGrid,
          size: size,
          numbering: numbering,
          clues,
          ...('theme' in preview.data ? { theme: preview.data.theme } : {}),
          ...(token !== undefined ? { token } : {})
        });

        // Reset state
        setPreview(null);
        setJsonInput('');
        setError(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        setIsProcessing(false);
      } catch (err) {
        setError(`Import failed: ${err.message}`);
        setIsProcessing(false);
      }
    }, 300);
  };

  /**
   * Clear all state
   */
  const handleClear = () => {
    setConfirmingReplace(false);
    setJsonInput('');
    setPreview(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="import-panel">
      <h2>Import Grid</h2>

      <div className="import-options">
        <div className="method-selector">
          <label>Import Method</label>
          <div className="method-tabs">
            <button
              className={`method-tab ${importMethod === 'file' ? 'active' : ''}`}
              onClick={() => setImportMethod('file')}
            >
              Upload File
            </button>
            <button
              className={`method-tab ${importMethod === 'paste' ? 'active' : ''}`}
              onClick={() => setImportMethod('paste')}
            >
              Paste JSON
            </button>
          </div>
        </div>

        {importMethod === 'file' && (
          <div className="file-upload-section">
            <label htmlFor="file-upload" className="file-upload-label">
              Choose JSON file
            </label>
            <input
              id="file-upload"
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileUpload}
              className="file-upload-input"
            />
            <p className="file-upload-hint">
              Select a .json file exported from this tool
            </p>
          </div>
        )}

        {importMethod === 'paste' && (
          <div className="paste-section">
            <label htmlFor="json-paste">Paste JSON Data</label>
            <textarea
              id="json-paste"
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"size": 11, "grid": [["A","B","#",...], ...]}'
              rows={8}
              className="json-textarea"
            />
            <button
              onClick={handlePasteValidation}
              className="validate-btn"
              disabled={!jsonInput.trim() || isProcessing}
            >
              Validate JSON
            </button>
          </div>
        )}

        {error && (
          <div className="error-message">
            <strong>Error:</strong> {error}
          </div>
        )}

        {isProcessing && (
          <div style={{ marginTop: '1rem' }}>
            <ProgressIndicator
              type="spinner"
              message="Processing..."
              size="medium"
              color="primary"
            />
          </div>
        )}

        {preview && (
          <div className="preview-section">
            <h3>Preview</h3>
            <pre className="preview-content">
              {preview.text}
            </pre>
            {confirmingReplace && (
              <InlineConfirm
                message={REPLACE_MESSAGE}
                confirmLabel="Replace"
                cancelLabel="Cancel"
                confirmDisabled={editingPaused}
                onConfirm={performImport}
                onCancel={() => setConfirmingReplace(false)}
              />
            )}
            <div className="import-actions">
              <button onClick={handleClear} className="clear-btn">
                Clear
              </button>
              <button
                onClick={handleImportClick}
                className="import-btn"
                disabled={isProcessing || editingPaused || confirmingReplace}
              >
                {isProcessing ? 'Importing...' : 'Import Grid'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="import-info">
        <h3>Import Instructions</h3>
        <dl>
          <dt>File Upload</dt>
          <dd>Select a .json file exported from this tool using "Export → JSON"</dd>

          <dt>Paste JSON</dt>
          <dd>Copy and paste JSON data directly from another source</dd>

          <dt>Format Requirements</dt>
          <dd>
            JSON must include "size" (number) and "grid" (2D array of strings).
            Cells should be: "#" (black), "." (empty), or A-Z (letter).
          </dd>

          <dt>Validation</dt>
          <dd>
            The tool validates grid dimensions, cell values, and format before import.
            Preview shows grid statistics before confirming import.
          </dd>
        </dl>
      </div>
    </div>
  );
}

export default ImportPanel;
