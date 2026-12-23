import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api/client';
import MyVerdicts from './MyVerdicts';
import './WordListPanel.scss';

// `onWordlistDeleted(key)` (optional) tells the owner of a list selection that `key` is gone, so
// it can stop sending it (#102, PR #129 review). `onWordlistImported(key)` (optional) tells it that
// an upload is stored under `key`, so it can tick it. `wordlists` / `onWordlistsChange(next)`: the
// ticks, held by the caller and shared with Search and Autofill; without the handler no ticks show.
// `onVerdictsChanged()` (optional) tells it that a line of `My verdicts` was added or removed, or may have been;
// `verdictsEpoch` counts those changes, made here or elsewhere.
const WordListPanel = ({ onWordlistDeleted, onWordlistImported, wordlists: ticked = [], onWordlistsChange, onVerdictsChanged, verdictsEpoch }) => {
  const [wordlists, setWordlists] = useState([]);
  const [categories, setCategories] = useState({});
  const [tags, setTags] = useState({});
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedWordlist, setSelectedWordlist] = useState(null);
  const [wordlistContent, setWordlistContent] = useState(null);
  const [wordlistStats, setWordlistStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showStats, setShowStats] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [newWords, setNewWords] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadReasons, setUploadReasons] = useState(null);
  const [preview, setPreview] = useState(null);
  // Bumped on every file pick: a dry-run response for an earlier pick is dropped,
  // or it would restore a preview of a file the user has already replaced.
  const selectionRef = useRef(0);
  const [error, setError] = useState(null);
  const [operationStatus, setOperationStatus] = useState(null);

  // Load wordlists on mount
  useEffect(() => {
    loadWordlists();
  }, []);

  const loadWordlists = async () => {
    try {
      setError(null);
      const response = await api.getWordlists();
      setWordlists(response.wordlists);
      setCategories(response.categories);
      setTags(response.tags);
      setLoading(false);
    } catch (error) {
      console.error('Failed to load wordlists:', error);
      setError('Failed to load wordlists. Please refresh the page.');
      setLoading(false);
    }
  };

  const loadWordlist = async (key) => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.getWordlist(key, { stats: showStats });
      setWordlistContent(response);
      setWordlistStats(response.stats);
      setSelectedWordlist(key);
      setLoading(false);
    } catch (error) {
      console.error('Failed to load wordlist:', error);
      setError(`Failed to load wordlist "${key}". Please try again.`);
      setLoading(false);
    }
  };

  // A tick changed here would make an upload's "is now ticked" message false, so it goes.
  const handleTick = (key, checked) => {
    onWordlistsChange(checked ? [...ticked, key] : ticked.filter((k) => k !== key));
    setOperationStatus(null);
  };

  const handleCategoryChange = (category) => {
    setSelectedCategory(category);
    setSelectedWordlist(null);
    setWordlistContent(null);
  };

  const filteredWordlists = selectedCategory === 'all'
    ? wordlists
    : wordlists.filter(wl => wl.category === selectedCategory);

  const handleAddWords = async () => {
    if (!newWords.trim() || !selectedWordlist) return;

    const wordsToAdd = newWords.split('\n')
      .map(w => w.trim().toUpperCase())
      .filter(w => w && !w.startsWith('#'));

    try {
      setError(null);
      setOperationStatus('Adding words...');
      await api.updateWordlist(selectedWordlist, {
        add_words: wordsToAdd
      });
      await loadWordlist(selectedWordlist);
      // After the read above: the backend counts a list's words only once it was read again.
      await loadWordlists();
      setNewWords('');
      setEditMode(false);
      setOperationStatus(`Successfully added ${wordsToAdd.length} word(s)!`);
      setTimeout(() => setOperationStatus(null), 3000);
    } catch (error) {
      console.error('Failed to add words:', error);
      setError(error.message || 'Failed to add words. Please try again.');
      setOperationStatus(null);
    }
  };

  const handleDeleteWordlist = async (key) => {
    if (!window.confirm(`Delete wordlist "${key}"? This cannot be undone.`)) return;

    try {
      setError(null);
      setOperationStatus('Deleting wordlist...');
      await api.deleteWordlist(key);
      if (onWordlistDeleted) onWordlistDeleted(key);
      await loadWordlists();
      if (selectedWordlist === key) {
        setSelectedWordlist(null);
        setWordlistContent(null);
      }
      setOperationStatus(`Successfully deleted "${key}"!`);
      setTimeout(() => setOperationStatus(null), 3000);
    } catch (error) {
      console.error('Failed to delete wordlist:', error);
      setError(error.message || 'Failed to delete wordlist. Please try again.');
      setOperationStatus(null);
    }
  };

  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    // Validate file size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('File size must be less than 10MB');
      return;
    }

    selectionRef.current += 1;
    setUploadFile(file);
    setUploadError('');
    setUploadReasons(null);

    setPreview(null);

    // Auto-populate name from filename (without its final extension)
    if (!uploadName) {
      setUploadName(file.name.replace(/\.[^.]*$/, ''));
    }
  };

  const resetUpload = () => {
    setShowUpload(false);
    setUploadFile(null);
    setUploadName('');
    setUploadError('');
    setUploadReasons(null);
    setPreview(null);
  };

  const buildImport = (content, extra) => ({
    name: uploadName.trim(),
    content,
    category: 'custom',
    metadata: {
      description: `Uploaded from ${uploadFile.name}`,
      tags: ['custom', 'uploaded']
    },
    ...extra
  });

  // Step 1: dry run. Nothing is stored; the server parses and we show the result.
  const handleUpload = async () => {
    if (!uploadFile || !uploadName.trim()) {
      setUploadError('Please provide a name and select a file');
      return;
    }

    const selection = selectionRef.current;
    try {
      setLoading(true);
      setUploadError('');
      setUploadReasons(null);
      setPreview(null);

      const content = await uploadFile.text();
      const response = await api.importWordlist(buildImport(content, { dryRun: true }));
      if (selection !== selectionRef.current) return;
      setPreview({ content, words: response.words || [], skipped: response.skipped || [] });
    } catch (error) {
      if (selection !== selectionRef.current) return;
      console.error('Failed to preview wordlist:', error);
      setUploadError(error.message || 'Failed to upload wordlist');
      const d = error.details;
      if (d && d.reasons) setUploadReasons({ skipped: d.skipped, reasons: d.reasons });
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Confirm sends the real import.
  const handleConfirm = async () => {
    if (!preview) return;
    try {
      setLoading(true);
      setUploadError('');
      const response = await api.importWordlist(buildImport(preview.content, { dryRun: false }));
      if (onWordlistImported) {
        onWordlistImported(response.name);
        setOperationStatus(
          `"${uploadName.trim()}" is now ticked for Search and Autofill. Lists that were ticked stay ticked.`
        );
      }
      await loadWordlists();
      resetUpload();
      setLoading(false);
      await loadWordlist(response.name);
    } catch (error) {
      console.error('Failed to upload wordlist:', error);
      setUploadError(error.message || 'Failed to upload wordlist');
      setLoading(false);
    }
  };

  const skippedReasonCounts = (skipped) => {
    const counts = {};
    for (const s of skipped) counts[s.reason] = (counts[s.reason] || 0) + 1;
    return counts;
  };

  return (
    <div className="wordlist-panel">
      <div className="panel-header">
        <h2>Word List Management</h2>
        <button
          className="upload-btn-header"
          onClick={() => setShowUpload(!showUpload)}
        >
          {showUpload ? 'Cancel Upload' : '📤 Upload Wordlist'}
        </button>
      </div>

      {error && (
        <div className="error-banner">
          <strong>Error:</strong> {error}
          <button className="dismiss-btn" onClick={() => setError(null)}>×</button>
        </div>
      )}

      {operationStatus && (
        <div className="status-banner">
          {operationStatus}
        </div>
      )}

      {showUpload && (
        <div className="upload-section">
          <h3>Upload Wordlist</h3>
          <div className="upload-form">
            <div className="form-group">
              <label>Wordlist Name:</label>
              <input
                type="text"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="Enter a name for this wordlist"
              />
            </div>

            <div className="form-group">
              <label>Select File:</label>
              <input
                type="file"
                onChange={handleFileSelect}
              />
              {uploadFile && (
                <div className="file-info">
                  Selected: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>

            {uploadError && (
              <div className="upload-error">{uploadError}</div>
            )}

            {uploadReasons && (
              <div className="upload-error upload-reasons">
                <p>{uploadReasons.skipped} skipped</p>
                <ul>
                  {Object.entries(uploadReasons.reasons).map(([reason, count]) => (
                    <li key={reason}>{reason}: {count}</li>
                  ))}
                </ul>
              </div>
            )}

            {preview && (
              <div className="upload-preview" data-testid="upload-preview">
                <h4>Preview</h4>
                <p>{preview.words.length} valid words</p>
                <p>{preview.skipped.length} skipped</p>
                {preview.skipped.length > 0 && (
                  <ul>
                    {Object.entries(skippedReasonCounts(preview.skipped)).map(([reason, count]) => (
                      <li key={reason}>{reason}: {count}</li>
                    ))}
                  </ul>
                )}
                <table>
                  <tbody>
                    {preview.words.slice(0, 20).map((w, i) => (
                      <tr key={i} data-testid="preview-word">
                        <td>{w.word}</td>
                        <td>{w.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="upload-actions">
                  <button className="upload-btn" onClick={handleConfirm} disabled={loading}>
                    Confirm
                  </button>
                  <button className="cancel-btn" onClick={() => setPreview(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="upload-actions">
              <button
                className="upload-btn"
                onClick={handleUpload}
                disabled={!uploadFile || !uploadName.trim() || loading}
              >
                {loading ? 'Working...' : 'Upload'}
              </button>
              <button
                className="cancel-btn"
                onClick={resetUpload}
              >
                Cancel
              </button>
            </div>

            <div className="upload-help">
              <p><strong>File Format:</strong> Plain text file with one word per line</p>
              <p><strong>Example:</strong></p>
              <pre>APPLE{'\n'}BANANA{'\n'}CHERRY</pre>
            </div>
          </div>
        </div>
      )}

      <MyVerdicts onChanged={onVerdictsChanged} verdictsEpoch={verdictsEpoch} />

      <div className="panel-layout">
        {/* Left sidebar - Categories and wordlists */}
        <div className="sidebar">
          <div className="categories">
            <h3>Categories</h3>
            <div className="category-list">
              <button
                className={`category-btn ${selectedCategory === 'all' ? 'active' : ''}`}
                onClick={() => handleCategoryChange('all')}
              >
                📋 All Wordlists
              </button>
              {Object.entries(categories).map(([key, cat]) => (
                <button
                  key={key}
                  className={`category-btn ${selectedCategory === key ? 'active' : ''}`}
                  onClick={() => handleCategoryChange(key)}
                >
                  {cat.icon} {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="wordlist-list">
            <h3>
              {selectedCategory === 'all' ? 'All Wordlists' : categories[selectedCategory]?.name}
              <span className="count">({filteredWordlists.length})</span>
            </h3>
            {filteredWordlists.map(wl => (
              <div
                key={wl.key}
                className={`wordlist-item ${selectedWordlist === wl.key ? 'selected' : ''} ${onWordlistsChange ? 'has-tick' : ''}`}
                onClick={() => loadWordlist(wl.key)}
              >
                {onWordlistsChange && (
                  // The row opens the list on click; a tick must not.
                  <label className="wordlist-tick" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={wl.name}
                      checked={ticked.includes(wl.key)}
                      onChange={(e) => handleTick(wl.key, e.target.checked)}
                    />
                  </label>
                )}
                <div className="wordlist-name">{wl.name}</div>
                <div className="wordlist-meta">
                  {wl.word_count && <span className="word-count">{wl.word_count} words</span>}
                  {wl.difficulty && <span className={`difficulty ${wl.difficulty}`}>{wl.difficulty}</span>}
                  {typeof wl.scored === 'number' && (
                    <span>{wl.scored > 0 ? 'scores of its own' : 'scored by its letters'}</span>
                  )}
                </div>
                {wl.tags && (
                  <div className="wordlist-tags">
                    {wl.tags.slice(0, 3).map(tag => (
                      <span key={tag} className="tag" style={{ backgroundColor: tags[tag]?.color }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right content - Selected wordlist details */}
        <div className="content">
          {loading ? (
            <div className="loading">
              <div className="spinner"></div>
              <p>Loading...</p>
            </div>
          ) : wordlistContent ? (
            <div className="wordlist-content">
              <div className="content-header">
                <h3>{wordlistContent.metadata.name}</h3>
                <div className="actions">
                  <button
                    className="stats-btn"
                    onClick={() => {
                      setShowStats(!showStats);
                      loadWordlist(selectedWordlist);
                    }}
                  >
                    {showStats ? 'Hide Stats' : 'Show Stats'}
                  </button>
                  <button
                    className="edit-btn"
                    onClick={() => setEditMode(!editMode)}
                  >
                    {editMode ? 'Cancel Edit' : 'Add Words'}
                  </button>
                  {wordlistContent.metadata.category === 'custom' && (
                    <button
                      className="delete-btn"
                      onClick={() => handleDeleteWordlist(selectedWordlist)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <div className="metadata">
                <p className="description">{wordlistContent.metadata.description}</p>
                <div className="meta-info">
                  <span>Category: {wordlistContent.metadata.category}</span>
                  <span>Words: {wordlistContent.words.length}</span>
                  {wordlistContent.metadata.difficulty && (
                    <span>Difficulty: {wordlistContent.metadata.difficulty}</span>
                  )}
                </div>
              </div>

              {editMode && (
                <div className="edit-section">
                  <h4>Add Words</h4>
                  <textarea
                    value={newWords}
                    onChange={(e) => setNewWords(e.target.value)}
                    placeholder="Enter words (one per line)"
                    rows={5}
                  />
                  <button className="save-btn" onClick={handleAddWords}>
                    Add Words to List
                  </button>
                </div>
              )}

              {wordlistStats && showStats && (
                <div className="stats-section">
                  <h4>Statistics</h4>
                  <div className="stats-grid">
                    <div className="stat">
                      <label>Total Words:</label>
                      <span>{wordlistStats.total_words}</span>
                    </div>
                    <div className="stat">
                      <label>Average Length:</label>
                      <span>{wordlistStats.average_length.toFixed(1)} letters</span>
                    </div>
                    <div className="stat">
                      <label>Unique Letters:</label>
                      <span>{wordlistStats.unique_letters}</span>
                    </div>
                  </div>

                  <div className="length-dist">
                    <h5>Length Distribution</h5>
                    <div className="dist-bars">
                      {Object.entries(wordlistStats.length_distribution)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .map(([length, count]) => (
                          <div key={length} className="bar-item">
                            <span className="length-label">{length}L</span>
                            <div className="bar-container">
                              <div
                                className="bar"
                                style={{
                                  width: `${(count / Math.max(...Object.values(wordlistStats.length_distribution))) * 100}%`
                                }}
                              />
                            </div>
                            <span className="count-label">{count}</span>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="letter-freq">
                    <h5>Most Common Letters</h5>
                    <div className="freq-list">
                      {Object.entries(wordlistStats.letter_frequency)
                        .slice(0, 10)
                        .map(([letter, count]) => (
                          <div key={letter} className="freq-item">
                            <span className="letter">{letter}</span>
                            <span className="freq-count">{count}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="word-grid">
                <h4>Words ({wordlistContent.words.length})</h4>
                <div className="words">
                  {wordlistContent.words.map((word, idx) => (
                    <span key={idx} className="word">
                      {word}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <p>Select a wordlist to view its contents</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WordListPanel;