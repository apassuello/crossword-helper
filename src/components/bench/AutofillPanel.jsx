// AutofillPanel — Constructor's Bench autofill panel (Task 11B).
// Ported from the design bundle prototype (panels.jsx:359-462) — LAYOUT ONLY.
// The bundle's algorithm list (back/random), preferPersonal checkbox, preset
// cards, and progress-ticker are fiction; real fields/behavior come from the
// OLD `src/components/AutofillPanel.jsx` (options shape; getThemeEntries was
// rewritten over allSlots, spec 0.2.7 §2.3) minus everything pause/resume/black-square-modal related.
//
// Presentational / fully controlled for lifecycle: this component owns only
// the options FORM state + the one-time wordlist fetch on mount. All
// start/cancel/reset/progress state comes from `machine`, shaped exactly like
// `useAutofillMachine()`'s return value (Task 11A, binding contract):
//   { state, taskId, progress, message, errorCard, offer, startSnapshot, cancelPending,
//     start, cancel, reset, keepFill, discardRun }
// `start(options, docId)`: this panel passes its `docId` prop through (spec 0.2.6 section 2.3, M1).
// `state` is one of idle|submitting|running|done|failed|cancelled|paused.
// This component never touches SSE/EventSource/the API client directly,
// except for `api.getWordlists()` (read-only, display purposes).
//
// Dropped vs. the old panel (see task-11B-brief.md "What to DROP"):
//   - preferPersonalWords: removed entirely, not just hidden — the endpoint
//     rejects it (B5 deferred), so the field doesn't exist in options state.
//   - The OLD panel's pause/resume UI (resume-prompt banner, mount-time
//     localStorage read) and the black-square suggestion modal. Pause and
//     Resume are back as of #52, driven by the machine's pause()/resume()
//     (no localStorage; a paused run is resumable in the session that paused
//     it). Black squares were deferred to Task 20. The "Suggest Black
//     Square" button is not rendered at all (novice-readiness spec 0.2.7
//     §3.1 (#54); the issue stays open).
//   - ProgressIndicator: never imported. Global constraint — no spinners.
//     Progress is always a bar (`.xw-progress-bar`/`.xw-progress-fill`).
//
// Option defaults are passed EXPLICITLY on every start() call (never omitted)
// per the 11A review finding: the hook doesn't default options itself, so
// omitting minScore would let the backend's own default apply instead of the
// value shown. This panel's default is 30, the value the README's `fill`
// example uses (novice-readiness spec 0.2.7 §2.5 (#40)).
//
// themeList (owner decision, restored post-review): a per-custom-wordlist
// radio designating one selected custom wordlist as the priority theme list.
// It's a real backend field (`data["themeList"]`, backend/api/routes.py:470)
// and useAutofillMachine's start() whitelist now forwards it verbatim —
// ported behavior from the old panel: deselecting the designated wordlist
// clears the designation too.

import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { allSlots } from '../../hooks/useGridGeometry';
import { areaCellsOf } from '../../lib/areaFill';

// minScore 30: the value the README's `fill` example uses (novice-readiness spec 0.2.7
// §2.5 (#40)); it replaces the old panel's 50.
const DEFAULT_OPTIONS = {
  algorithm: 'repair',
  timeout: 300,
  minScore: 30,
  adaptiveMode: false,
  maxAdaptations: 3,
  partialFill: false,
  cleanup: false,
  wordlists: ['comprehensive'],
  themeList: null,
};

/** Count slots (across + down, length >= 2) that still have at least one empty cell. */
function countEmptySlots(grid) {
  if (!grid) return 0;
  const { across, down } = allSlots(grid);
  return across.concat(down).filter((slot) => slot.pattern.includes('?')).length;
}

/**
 * Theme entries for the CLI's `--theme-entries` flag, keyed `(row,col,direction)` -> word
 * (novice-readiness spec 0.2.7 section 2.3 Theme entries). An entry exists only for a full
 * slot of `allSlots(grid)` (length >= 2) whose every cell is white, theme-locked and lettered;
 * a partial theme-locked run yields none and goes only into the lock list
 * (`lockedCellsOf`, useAutofillMachine.js).
 */
export function getThemeEntries(grid) {
  if (!grid) return {};
  const { across, down } = allSlots(grid);
  const entries = {};
  const collect = (slots, direction) => {
    slots.forEach((slot) => {
      const full = slot.cells.every(([r, c]) => {
        const cell = grid[r][c];
        return !cell.isBlack && cell.isThemeLocked && cell.letter;
      });
      if (!full) return;
      const [r, c] = slot.cells[0];
      entries[`(${r},${c},${direction})`] = slot.cells.map(([rr, cc]) => grid[rr][cc].letter).join('');
    });
  };
  collect(across, 'across');
  collect(down, 'down');
  return entries;
}

// `wordlists` / `onWordlistsChange` (#102) lift the word-list selection into the caller so
// Verify and Clean can use it and it survives the panel closing. Without `wordlists` the
// panel keeps its own selection, as before. `minScore` / `onMinScoreChange` lift the slider the
// same way, so the live checks can count at that score and it is remembered across reloads.
//
// Fill an area (plan of 2026-12-18, item B): `areaFill` is `useAreaFill()`'s return value and
// `onAcceptArea` writes the fill shown in grey into the grid. `area` is the rectangle dragged on the
// grid, or null; `onChoosingArea(true)` asks the grid for a new one and `choosingArea` says it is
// being drawn. The fills take this panel's minimum score, algorithm and lists. Without `areaFill`
// nothing of it is drawn. With `onEmptyArea` the block has `Empty the area` too.
export function AutofillPanel({
  machine,
  grid,
  docId,
  wordlists,
  onWordlistsChange,
  minScore,
  onMinScoreChange,
  areaFill,
  area,
  choosingArea,
  onChoosingArea,
  onAcceptArea,
  onEmptyArea,
  emptyAreaDisabled,
}) {
  const [ownOptions, setOptions] = useState(DEFAULT_OPTIONS);
  const controlled = wordlists !== undefined;
  const minScoreControlled = minScore !== undefined;
  const options = {
    ...ownOptions,
    ...(controlled ? { wordlists } : {}),
    ...(minScoreControlled ? { minScore } : {}),
  };
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const onChangeRef = useRef(onWordlistsChange);
  onChangeRef.current = onWordlistsChange;
  const [availableWordlists, setAvailableWordlists] = useState({ built_in: [], custom: [] });
  const [wordlistsLoading, setWordlistsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.getWordlists().then(
      (res) => {
        if (cancelled) return;
        const lists = (res && res.wordlists) || [];
        setAvailableWordlists({
          built_in: lists.filter((wl) => wl.category !== 'custom'),
          custom: lists.filter((wl) => wl.category === 'custom'),
        });
        // A selection can outlive a list deleted elsewhere; drop ids the server no longer
        // lists so they cannot fail every request. Nothing is pruned on an empty response.
        if (lists.length > 0) {
          const known = new Set(lists.map((wl) => wl.key || wl.name));
          const current = optionsRef.current.wordlists;
          const kept = current.filter((id) => known.has(id));
          if (kept.length !== current.length) {
            if (controlled) {
              if (onChangeRef.current) onChangeRef.current(kept);
              setOptions((prev) => (prev.themeList && !known.has(prev.themeList) ? { ...prev, themeList: null } : prev));
            } else {
              setOptions((prev) => ({
                ...prev,
                wordlists: prev.wordlists.filter((id) => known.has(id)),
                themeList: prev.themeList && !known.has(prev.themeList) ? null : prev.themeList,
              }));
            }
          }
        }
        setWordlistsLoading(false);
      },
      () => {
        if (cancelled) return;
        setWordlistsLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOptionChange = (key, value) => {
    if (key === 'minScore' && minScoreControlled) {
      if (onMinScoreChange) onMinScoreChange(value);
      return;
    }
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const toggleWordlist = (id, checked) => {
    if (controlled) {
      const next = checked ? [...wordlists, id] : wordlists.filter((l) => l !== id);
      if (onWordlistsChange) onWordlistsChange(next);
      // Same rule as below: unticking the theme list clears the designation.
      if (!checked) setOptions((prev) => (prev.themeList === id ? { ...prev, themeList: null } : prev));
      return;
    }
    setOptions((prev) => {
      const wordlists = checked ? [...prev.wordlists, id] : prev.wordlists.filter((l) => l !== id);
      // Mirrors the old panel: deselecting the wordlist currently designated
      // as the theme list clears the designation too, rather than leaving a
      // themeList value that points at a wordlist no longer in the request.
      const themeList = !checked && prev.themeList === id ? null : prev.themeList;
      return { ...prev, wordlists, themeList };
    });
  };

  const emptySlots = countEmptySlots(grid);
  const themeCount = Object.keys(getThemeEntries(grid)).length;

  const noWordlists = options.wordlists.length === 0;
  const noEmptySlots = emptySlots === 0;

  const handleStart = () => {
    machine.start({ ...options, themeEntries: getThemeEntries(grid) }, docId);
  };

  const areaCells = areaFill ? areaCellsOf(grid, area) : [];
  const handleFillArea = () => {
    areaFill.start({
      cells: areaCells,
      wordlists: options.wordlists,
      minScore: options.minScore,
      algorithm: options.algorithm,
    });
  };

  // #52: Resume reuses the options form as it stands; the saved state supplies the grid.
  const handleResume = () => {
    machine.resume({ ...options, themeEntries: getThemeEntries(grid) }, docId);
  };

  const { state } = machine;
  const inProgress = state === 'submitting' || state === 'running';
  const isTerminal = state === 'done' || state === 'failed' || state === 'cancelled';

  // novice-readiness spec 0.2.7 §2.3 (Keep offer): the label follows the offer's kind and counts.
  const offer = machine.offer;
  const keepButton = offer ? (
    <button className="xw-primary-btn" onClick={() => machine.keepFill(docId)}>
      {offer.kind === 'keepPartialFill'
        ? offer.slotsFilled != null && offer.totalSlots != null
          ? `Keep partial fill (${offer.slotsFilled}/${offer.totalSlots} slots)`
          : 'Keep partial fill'
        : 'Keep fill'}
    </button>
  ) : null;

  return (
    <div className="xw-autofill">
      <div className="xw-af-head">
        <h3>
          Autofill
          <em>
            {' '}
            · {emptySlots} empty slots{themeCount > 0 ? `, ${themeCount} theme words` : ''}
          </em>
        </h3>
      </div>

      {areaFill && state === 'idle' && (
        <AreaFillBlock
          areaFill={areaFill}
          cells={areaCells}
          hasArea={Boolean(area)}
          choosing={Boolean(choosingArea)}
          onChoosing={onChoosingArea}
          noWordlists={noWordlists}
          onFill={handleFillArea}
          onAccept={onAcceptArea}
          onEmpty={onEmptyArea}
          emptyDisabled={emptyAreaDisabled}
        />
      )}

      {state === 'paused' && (
        <div className="xw-af-progress-panel">
          <div className="xw-af-progress-label">{machine.message}</div>
          {machine.gridChangedSincePause ? (
            <p className="xw-af-hint" role="note">
              You changed the grid since the pause. Resume would ignore those changes, so discard this run and
              start a new fill to include them.
            </p>
          ) : (
            // #52: `fill --resume` continues a CSP state (Classic CSP) at its saved position under
            // classic Autofill whatever --algorithm says; any other saved state goes through the
            // --algorithm dispatch from its saved grid (`resume_exact` in cli/src/cli.py).
            <p className="xw-af-hint">
              Resume continues from where the fill stopped. A run paused under Classic CSP carries on as Classic CSP,
              whatever Algorithm says; any other run restarts the selected algorithm from the paused grid.
            </p>
          )}
          <div className="xw-af-actions-row">
            <button
              className="xw-primary-btn"
              onClick={handleResume}
              disabled={Boolean(machine.gridChangedSincePause) || noWordlists}
            >
              Resume
            </button>
            {keepButton}
            <button className="xw-ghost-btn" onClick={machine.reset}>
              Discard
            </button>
          </div>
        </div>
      )}

      {inProgress && (
        <div className="xw-af-progress-panel">
          <div className="xw-af-progress-label">{machine.message}</div>
          <div className="xw-progress-bar">
            <div className="xw-progress-fill" style={{ width: `${machine.progress}%` }} />
          </div>
          <div className="xw-progress-meta">
            <span>{machine.progress}%</span>
          </div>
          <div className="xw-af-actions-row">
            <button
              className="xw-ghost-btn"
              onClick={machine.pause}
              disabled={
                state !== 'running' || !machine.pausable || Boolean(machine.pausePending) || Boolean(machine.cancelPending)
              }
              title={machine.pausable ? undefined : 'A run in adaptive mode cannot be paused'}
            >
              {machine.pausePending ? 'Pausing…' : 'Pause'}
            </button>
            {/* #52: cancel() is refused while a pause is pending, so the button says so. */}
            <button
              className="xw-danger-btn"
              onClick={machine.cancel}
              disabled={Boolean(machine.cancelPending) || Boolean(machine.pausePending)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isTerminal && (
        <div className={`xw-af-progress-panel${state === 'failed' ? ' xw-af-failed' : ''}`}>
          <div className="xw-af-done-msg">
            {/* Tone tracks errorCard presence (brief: "color/tone via errorCard
                presence"). Per spec 08's four error surfaces, the autofill
                error card is a DIFFERENT surface from the red toast
                (.xw-toast-error, --danger) — failed reads the orange --warn
                token, banded via .xw-af-failed (mirrors .xw-toast-error's
                left-border pattern). done/cancelled read the neutral "good"
                token. Inline style, not a new class, for the text color:
                matches the design bundle's own approach for the equivalent
                done-state accent. */}
            <strong style={{ color: state === 'failed' ? 'var(--warn)' : 'var(--good)' }}>
              {state === 'failed' ? machine.errorCard && machine.errorCard.message : machine.message}
            </strong>
          </div>
          <div className="xw-af-actions-row">
            {keepButton}
            <button className="xw-ghost-btn" onClick={machine.reset}>
              Reset
            </button>
          </div>
        </div>
      )}

      <div className="xw-af-opts">
        <div className="xw-af-section-head">Options</div>
        <div className="xw-form-grid">
          <label className="xw-form-row">
            <span>Algorithm</span>
            <select value={options.algorithm} onChange={(e) => handleOptionChange('algorithm', e.target.value)}>
              <option value="repair">Repair (Recommended)</option>
              <option value="hybrid">Hybrid (Beam + Repair)</option>
              <option value="beam">Beam Search</option>
              <option value="trie">Classic CSP</option>
            </select>
          </label>
          <label className="xw-form-row">
            <span>Timeout</span>
            <select
              value={options.timeout}
              onChange={(e) => handleOptionChange('timeout', parseInt(e.target.value, 10))}
            >
              <option value="60">1 min</option>
              <option value="120">2 min</option>
              <option value="300">5 min</option>
              <option value="600">10 min</option>
              <option value="1800">30 min</option>
            </select>
          </label>
          <label className="xw-form-row">
            <span>
              Min Score: <b>{options.minScore}</b>
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step="10"
              value={options.minScore}
              onChange={(e) => handleOptionChange('minScore', parseInt(e.target.value, 10))}
            />
          </label>
        </div>

        <div className="xw-af-checkgrid">
          <label className="xw-check">
            <input
              type="checkbox"
              checked={options.adaptiveMode}
              onChange={(e) => handleOptionChange('adaptiveMode', e.target.checked)}
            />
            <span>Adaptive mode</span>
          </label>
          <label className="xw-check">
            <input
              type="checkbox"
              checked={options.partialFill}
              onChange={(e) => handleOptionChange('partialFill', e.target.checked)}
            />
            <span>Partial fill</span>
          </label>
          <label className="xw-check">
            <input
              type="checkbox"
              checked={options.cleanup}
              onChange={(e) => handleOptionChange('cleanup', e.target.checked)}
            />
            <span>Cleanup invalid words</span>
          </label>
        </div>

        {options.adaptiveMode && (
          <div className="xw-form-grid xw-form-grid-condit">
            <label className="xw-form-row">
              <span>
                Max adaptations: <b>{options.maxAdaptations}</b>
              </span>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={options.maxAdaptations}
                onChange={(e) => handleOptionChange('maxAdaptations', parseInt(e.target.value, 10))}
              />
            </label>
          </div>
        )}

        <div className="xw-af-section-head">Word Lists</div>
        {wordlistsLoading ? (
          <div>Loading…</div>
        ) : (
          <>
            {availableWordlists.built_in.length > 0 && (
              <>
                <div className="xw-af-section-head">Built-in</div>
                <div className="xw-af-checkgrid">
                  {availableWordlists.built_in.map((wl) => {
                    const id = wl.key || wl.name;
                    return (
                      <label className="xw-check" key={id}>
                        <input
                          type="checkbox"
                          checked={options.wordlists.includes(id)}
                          onChange={(e) => toggleWordlist(id, e.target.checked)}
                        />
                        <span>
                          {wl.name}
                          {wl.word_count ? ` (${wl.word_count.toLocaleString()})` : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
            {availableWordlists.custom.length > 0 && (
              <>
                <div className="xw-af-section-head">Custom</div>
                <div className="xw-af-checkgrid">
                  {availableWordlists.custom.map((wl) => {
                    const id = wl.key || wl.name;
                    const selected = options.wordlists.includes(id);
                    return (
                      <div className="xw-ctrl-row" key={id}>
                        <label className="xw-check">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={(e) => toggleWordlist(id, e.target.checked)}
                          />
                          <span>
                            {wl.name}
                            {wl.word_count ? ` (${wl.word_count.toLocaleString()})` : ''}
                          </span>
                        </label>
                        {selected && (
                          <label className="xw-check">
                            <input
                              type="radio"
                              name="themeList"
                              checked={options.themeList === id}
                              onChange={() => handleOptionChange('themeList', id)}
                            />
                            <span>Priority theme list</span>
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
                {options.themeList && (
                  <div className="xw-insp-mini">
                    Theme List Active:{' '}
                    {availableWordlists.custom.find((wl) => (wl.key || wl.name) === options.themeList)?.name}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {state === 'idle' && (
        <div className="xw-af-footer">
          <button className="xw-primary-btn" onClick={handleStart} disabled={noEmptySlots || noWordlists}>
            Start Autofill
          </button>
          {noWordlists && <div className="xw-insp-mini">Select at least one word list</div>}
          {noEmptySlots && <div className="xw-insp-mini">The grid is full. Empty the fill or an area to run autofill again.</div>}
        </div>
      )}
    </div>
  );
}

/**
 * Fill an area: choose a rectangle, fill it, and step through the fills found. The first is shown in
 * grey in the grid as soon as it is in, while the others are still looked for; Accept writes the one
 * shown, Discard drops them all, Cancel stops the search and keeps those found.
 */
function AreaFillBlock({
  areaFill,
  cells,
  hasArea,
  choosing,
  noWordlists,
  onChoosing,
  onFill,
  onAccept,
  onEmpty,
  emptyDisabled,
}) {
  const { status, alternatives, shown, index, refuted, message } = areaFill;
  const found = alternatives.length;
  const looking = status === 'running';
  const asking = !shown && !looking;

  let line;
  if (shown) {
    line = `Fill ${index + 1} of ${found}, shown in grey.${looking ? ' Still looking for more.' : ''}`;
  } else if (looking) {
    line = 'Looking for a first fill…';
  } else if (choosing) {
    line = 'Drag a rectangle on the grid. Its empty cells are the area.';
  } else if (status === 'done') {
    line = refuted
      ? 'The grid is a dead end as it stands, so there is nothing to start a fill from.'
      : 'No fill found for this area.';
  } else if (!hasArea) {
    line = 'See up to three ways to fill one part of the grid, and pick one.';
  } else if (cells.length === 0) {
    line = 'The area has no empty cell.';
  } else {
    line = `The area has ${cells.length} empty ${cells.length === 1 ? 'cell' : 'cells'}.`;
  }

  return (
    <div className="xw-af-area" data-area-fill={status}>
      <div className="xw-af-section-head">Fill an area</div>
      {status === 'failed' && (
        <p className="xw-af-hint xw-af-area-failed" role="alert">
          {message}
        </p>
      )}
      {(status !== 'failed' || shown || choosing) && <p className="xw-af-hint">{line}</p>}
      {shown && (
        <div className="xw-af-actions-row">
          <button className="xw-ghost-btn" onClick={areaFill.previous} disabled={index === 0}>
            Previous
          </button>
          <button className="xw-ghost-btn" onClick={areaFill.next} disabled={index === found - 1}>
            Next
          </button>
        </div>
      )}
      <div className="xw-af-actions-row">
        {shown && (
          <>
            <button className="xw-primary-btn" onClick={onAccept}>
              Accept
            </button>
            <button className="xw-ghost-btn" onClick={areaFill.discard}>
              Discard
            </button>
          </>
        )}
        {looking && (
          <button className="xw-danger-btn" onClick={areaFill.cancel}>
            Cancel
          </button>
        )}
        {asking && choosing && (
          <button className="xw-ghost-btn" onClick={() => onChoosing(false)}>
            Cancel
          </button>
        )}
        {asking && !choosing && hasArea && (
          <button className="xw-primary-btn" onClick={onFill} disabled={cells.length === 0 || noWordlists}>
            Fill this area
          </button>
        )}
        {asking && !choosing && (
          <button className={hasArea ? 'xw-ghost-btn' : 'xw-primary-btn'} onClick={() => onChoosing(true)}>
            {hasArea ? 'Choose another' : 'Choose an area'}
          </button>
        )}
        {hasArea && !choosing && onEmpty && (
          <button className="xw-ghost-btn" onClick={onEmpty} disabled={emptyDisabled}>
            Empty the area
          </button>
        )}
      </div>
    </div>
  );
}

export default AutofillPanel;
