import React, { useState, useRef } from 'react';
// PDF, .puz and Include-clues are not rendered (novice-readiness spec 0.2.7 §3.1 (G10)).
import './ExportPanel.scss';
import ProgressIndicator from './ProgressIndicator';
import { api } from '../api/client';
import { numberingMapFromGrid } from '../hooks/useNumbering';

function ExportPanel({ grid, gridSize, clues, theme }) {
  const [exportFormat, setExportFormat] = useState('json');
  const [preview, setPreview] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState(null);

  const buildGridData = () => ({
    size: gridSize,
    grid: grid.map(row => row.map(cell =>
      cell.isBlack ? '#' : (cell.letter || '.')
    )),
    // From the grid's own cell numbers, which are what the editor shows: useNumbering's map
    // moves only on a successful server reconcile, so it can name an older layout (audit S5-4).
    numbering: numberingMapFromGrid(grid),
    // Decision 7 (clue-authoring spec 0.1.4, section 1), section 3.5 "browser export": the file
    // always carries the clues, `{}` when there are none.
    clues: clues || {},
    // Decision 6 (milestone-1 spec, section 3): the JSON export holds the theme set when the
    // document has one, and no `theme` key otherwise. Only the JSON request reads it: the printable
    // and text exports print the grid alone.
    ...(theme ? { theme } : {})
  });

  // Counts preview requests: a JSON preview that answers after a newer Preview press, of any
  // format, is dropped, success or failure alike.
  const previewSeq = useRef(0);

  /**
   * The JSON grid file's text, written by the CLI (#114): the browser does not serialize the
   * format. Resolves to `{ content }`, or to `{ error }` with the message to show.
   */
  const fetchJsonFile = async (gridData) => {
    try {
      const { content } = await api.exportGrid({
        size: gridData.size,
        grid: gridData.grid,
        clues: gridData.clues,
        theme: gridData.theme,
      });
      return { content };
    } catch (err) {
      const message = err && err.message;
      return { error: err && err.status === 400 ? message : `Could not export the grid: ${message}.` };
    }
  };

  const handleExport = async () => {
    if (!grid || isExporting) return;

    setIsExporting(true);
    setError(null);
    const gridData = buildGridData();

    if (exportFormat === 'json') {
      const { content, error: refusal } = await fetchJsonFile(gridData);
      if (refusal !== undefined) setError(refusal);
      else downloadFile('crossword.json', content, 'application/json');
      setIsExporting(false);
      return;
    }

    // Add a small delay to show the progress indicator
    setTimeout(() => {
      if (exportFormat === 'html') {
        const html = generateHTML(gridData);
        downloadFile('crossword.html', html, 'text/html');
      } else if (exportFormat === 'text') {
        const text = generateText(gridData);
        downloadFile('crossword.txt', text, 'text/plain');
      }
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

  const generateHTML = (gridData) => {
    let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Crossword Puzzle</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    .grid { border-collapse: collapse; margin: 20px auto; }
    .grid td {
      width: 30px; height: 30px; border: 1px solid #333; text-align: center;
      position: relative; font-size: 18px; font-weight: bold;
    }
    .grid td.black { background: #333; }
    .grid td .number {
      position: absolute; top: 2px; left: 2px; font-size: 10px; font-weight: normal;
    }
    h1 { text-align: center; }
  </style>
</head>
<body>
  <h1>Crossword Puzzle</h1>
  <table class="grid">`;

    for (let row = 0; row < gridData.size; row++) {
      html += '<tr>';
      for (let col = 0; col < gridData.size; col++) {
        const cell = gridData.grid[row][col];
        const number = gridData.numbering[`${row},${col}`];

        if (cell === '#') {
          html += '<td class="black"></td>';
        } else {
          html += '<td>';
          if (number) {
            html += `<span class="number">${number}</span>`;
          }
          if (cell !== '.') {
            html += cell;
          }
          html += '</td>';
        }
      }
      html += '</tr>';
    }

    html += '</table></body></html>';
    return html;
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
      const { content, error: refusal } = await fetchJsonFile(gridData);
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
      setPreview('HTML preview not available - use Export to download');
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
            <option value="html">HTML (printable)</option>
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
            message={`Generating ${exportFormat.toUpperCase()} file...`}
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

          <dt>HTML</dt>
          <dd>Printable webpage with styled grid</dd>

          <dt>Text</dt>
          <dd>Simple text representation using ■ for black squares</dd>
        </dl>
      </div>
    </div>
  );
}

export default ExportPanel;