import React, { useState, useRef } from 'react';
// PDF, .puz and Include-clues are not rendered (novice-readiness spec 0.2.7 §3.1 (G10)).
import './ExportPanel.scss';
import ProgressIndicator from './ProgressIndicator';
import { api } from '../api/client';

// The formats the CLI writes: what the request adds, and the downloaded file. Text is the browser's own.
const CLI_FORMATS = {
  json: { request: {}, filename: 'crossword.json', mimeType: 'application/json' },
  puzzle: {
    request: { format: 'html', solution: false },
    filename: 'crossword-puzzle.html',
    mimeType: 'text/html',
  },
  solution: {
    request: { format: 'html', solution: true },
    filename: 'crossword-solution.html',
    mimeType: 'text/html',
  },
};

function ExportPanel({ grid, gridSize, clues, theme }) {
  const [exportFormat, setExportFormat] = useState('json');
  const [preview, setPreview] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);

  // Novice-readiness spec 0.2.35, section 3.10: only a mark on a letter goes into the file; the CLI
  // refuses one on an empty square, which a right-click can set.
  const themeCells = grid
    ? grid.flatMap((row, r) =>
        row.flatMap((cell, c) => (cell.isThemeLocked && cell.letter && !cell.isBlack ? [[r, c]] : []))
      )
    : [];

  const buildGridData = () => ({
    size: gridSize,
    grid: grid.map(row => row.map(cell =>
      cell.isBlack ? '#' : (cell.letter || '.')
    )),
    // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.5 "browser export": the file
    // always carries the clues, `{}` when there are none.
    clues: clues || {},
    // Decision 6 (milestone-1 spec, section 3): the JSON export holds the theme set when the
    // document has one, and no `theme` key otherwise. The printable pages take their heading from
    // its title; the text export prints the grid alone.
    ...(theme ? { theme } : {}),
    ...(themeCells.length ? { theme_cells: themeCells } : {})
  });

  // Counts preview requests: a JSON preview that answers after a newer Preview press, of any
  // format, is dropped, success or failure alike.
  const previewSeq = useRef(0);

  /**
   * The file's text, written by the CLI (#114): the browser serializes neither the grid file nor
   * the printable pages. Resolves to `{ content, warnings }`, or to `{ error }` with the message
   * to show.
   */
  const fetchFile = async (gridData) => {
    try {
      const { content, warnings: found = [] } = await api.exportGrid({
        ...gridData,
        ...CLI_FORMATS[exportFormat].request,
      });
      return { content, warnings: found };
    } catch (err) {
      const message = err && err.message;
      return { error: err && err.status === 400 ? message : `Could not export the grid: ${message}.` };
    }
  };

  const handleExport = async () => {
    if (!grid || isExporting) return;

    setIsExporting(true);
    setError(null);
    setWarnings([]);
    const gridData = buildGridData();

    if (CLI_FORMATS[exportFormat]) {
      const { filename, mimeType } = CLI_FORMATS[exportFormat];
      const { content, warnings: found, error: refusal } = await fetchFile(gridData);
      if (refusal !== undefined) {
        setError(refusal);
      } else {
        downloadFile(filename, content, mimeType);
        setWarnings(found);
      }
      setIsExporting(false);
      return;
    }

    // Add a small delay to show the progress indicator
    setTimeout(() => {
      downloadFile('crossword.txt', generateText(gridData), 'text/plain');
      setIsExporting(false);
    }, 500);
  };

  const downloadFile = (filename, content, mimeType) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const generateText = (gridData) => {
    let text = `Crossword Puzzle (${gridData.size}×${gridData.size})\n\n`;

    for (let row = 0; row < gridData.size; row++) {
      for (let col = 0; col < gridData.size; col++) {
        const cell = gridData.grid[row][col];
        if (cell === '#') {
          text += '■ ';
        } else if (cell === '.') {
          text += '_ ';
        } else {
          text += cell + ' ';
        }
      }
      text += '\n';
    }

    return text;
  };

  const handlePreview = async () => {
    if (!grid) return;

    const seq = ++previewSeq.current;
    setError(null);
    const gridData = buildGridData();

    if (exportFormat === 'json') {
      const { content, error: refusal } = await fetchFile(gridData);
      if (seq !== previewSeq.current) return;
      if (refusal !== undefined) {
        setError(refusal);
        setPreview(null);
      } else {
        setPreview(content);
      }
    } else if (exportFormat === 'text') {
      setPreview(generateText(gridData));
    } else {
      setPreview('No preview for a printable page: use Export, then open the file.');
    }
  };

  return (
    <div className="export-panel">
      <h2>Export Grid</h2>

      <div className="export-options">
        <div className="format-selector">
          <label htmlFor="export-format">Export Format</label>
          <select
            id="export-format"
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value)}
          >
            <option value="json">JSON (for reimport)</option>
            <option value="puzzle">Puzzle (printable)</option>
            <option value="solution">Solution (printable)</option>
            <option value="text">Text (simple)</option>
          </select>
        </div>

        <div className="export-actions">
          <button onClick={handlePreview} className="preview-btn">
            Preview
          </button>
          <button onClick={handleExport} className="export-btn" disabled={isExporting}>
            {isExporting ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>

      {isExporting && (
        <div style={{marginTop: '1rem'}}>
          <ProgressIndicator
            type="spinner"
            message="Writing the file..."
            size="medium"
            color="primary"
          />
        </div>
      )}

      {error && (
        <div className="error-message" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="export-warnings" role="status">
          <strong>Exported. Before you share it:</strong>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {preview && (
        <div className="preview-section">
          <h3>Preview</h3>
          <pre className="preview-content">
            {preview}
          </pre>
        </div>
      )}

      <div className="export-info">
        <h3>Format Information</h3>
        <dl>
          <dt>JSON</dt>
          <dd>Complete grid data that can be reimported into this tool</dd>

          <dt>Puzzle</dt>
          <dd>
            The empty numbered grid with its clues, under your theme set's title. Open the file and print it,
            or save it as PDF from the print window
          </dd>

          <dt>Solution</dt>
          <dd>The same grid with its letters, to keep or send apart from the puzzle</dd>

          <dt>Text</dt>
          <dd>Simple text representation using ■ for black squares</dd>
        </dl>
      </div>
    </div>
  );
}

export default ExportPanel;