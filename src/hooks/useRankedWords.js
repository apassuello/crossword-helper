/**
 * useRankedWords — the words that fit the selected entry, best first (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md).
 *
 * The list holds only words that were tried (Decision 7 (milestone-3 design)): each page is one question,
 * answered with the words the command tried and found no dead end for. It takes a trial per word and stops
 * at the command's time budget, so `more` goes on from where the trials stopped.
 *
 * An answer belongs to one entry, one grid and one set of ticked lists, by useFillCheck's rules: it is
 * stored with the signature of what was asked and shown only while that is still the question, and an
 * answer whose token is no longer the newest is dropped. Moving inside an entry changes nothing.
 *
 * A change of the verdicts changes the answer to the same question. `verdictsEpoch` counts those changes; the
 * question does not carry it, but its signature does, so the list starts again, or after the run while paused.
 * Where nothing counts them, the panel calls `again`: the pages shown go, and every answer still on its way is
 * dropped.
 *
 * While an autofill runs (`paused`) the question is held as it was: the list stays, about the grid as
 * it stood, and no other question is asked until the run ends.
 *
 * `status` is one of:
 *   'none'     no entry is selected
 *   'short'    the selected run is under three letters; the lists hold no such words
 *   'full'     every cell of the entry is filled
 *   'waiting'  no answer yet
 *   'dead'     the grid is a dead end; `deadEntry` is the entry to free first
 *   'list'     `words` (tried and kept), `leftOut` (tried, would block) and `notTried`; `total` is the number
 *              of words that fit. `checking` while more are tried; `failed` when that last question failed
 *              and the words are those shown before it
 *   'failed'   the first question failed: `message` says why
 *
 * `themeRefused` is the command's message when it left the theme set out, a set it refuses; the words are
 * then ranked without it. `themeTimedOut` is true when the set's trials ran out of time, so that set words
 * not tried are not put first. Both are '' and false otherwise.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { slotAt } from './useGridGeometry';
import { themeForCommands } from '../lib/gridEdits';

export const RANK_WAIT_MS = 250;
const MIN_ENTRY = 3;

function questionOf(grid, gridSize, wordlists, selectedCell, themeSet, minScore, anyScoreUpTo, verdictsEpoch) {
  if (!grid || !selectedCell) return { status: 'none', entry: null };
  const direction = selectedCell.direction || 'across';
  const slot = slotAt(grid, selectedCell.row, selectedCell.col, direction);
  if (slot.length === 0) return { status: 'none', entry: null };
  const [row, col] = slot.cells[0];
  const entry = { row, col, direction };
  if (slot.length < MIN_ENTRY) return { status: 'short', entry, length: slot.length };
  if (!slot.pattern.includes('?')) return { status: 'full', entry, length: slot.length };
  const payload = {
    grid: toCliStrings(grid),
    size: gridSize,
    wordlists,
    ...entry,
    ...(themeSet ? { theme: themeSet } : {}),
    ...(minScore !== null ? { minScore } : {}),
    ...(anyScoreUpTo !== null ? { anyScoreUpTo } : {}),
  };
  return { status: 'ask', entry, length: slot.length, payload, sig: JSON.stringify([payload, verdictsEpoch]) };
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], selectedCell: object|null,
 *   themeSet?: object|null, minScore?: number|null, anyScoreUpTo?: number|null, paused?: boolean,
 *   verdictsEpoch?: number}} params
 *   `themeSet` goes with each question: the set's words that fit the entry come first, marked `theme`.
 *   `minScore` goes with it when it is not null: only words scoring that or more are listed; `anyScoreUpTo`
 *   (when not null) lists every word in an entry of that many letters or fewer.
 * @returns {{status: string, entry: object|null, entryLength: number|null, deadEntry: object|null, words: object[],
 *   total: number|undefined, leftOut: number, notTried: number, checking: boolean, failed: boolean, message: string,
 *   themeRefused: string, themeTimedOut: boolean, more: (() => void)|null, again: () => void}}
 *   `again` asks for the first page again. `more` tries the next words, or asks again after a question that failed; null when every word is tried,
 *   or it cannot be asked for yet.
 */
export function useRankedWords({
  grid,
  gridSize,
  wordlists,
  selectedCell,
  themeSet: wholeSet = null,
  minScore = null,
  anyScoreUpTo = null,
  paused = false,
  verdictsEpoch = 0,
}) {
  const themeSet = themeForCommands(wholeSet);
  const [answer, setAnswer] = useState(null); // { sig, status, pages, checking, failed, deadEntry, message }
  const tokenRef = useRef(0);

  const themeSig = JSON.stringify(themeSet ?? null);
  const live = useMemo(
    () => questionOf(grid, gridSize, wordlists, selectedCell, themeSet, minScore, anyScoreUpTo, verdictsEpoch),
    // `wordlists` and `themeSet` are compared by value, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, gridSize, wordlists.join('\n'), selectedCell?.row, selectedCell?.col, selectedCell?.direction, themeSig, minScore, anyScoreUpTo, verdictsEpoch]
  );
  const held = useRef(live);
  if (!paused) held.current = live;
  const question = held.current;
  const sig = question.sig || null;

  const ask = useCallback((asked, offset, before) => {
    const token = tokenRef.current;
    const current = () => token === tokenRef.current;
    const show = (pages, state = {}) => setAnswer({ sig: asked.sig, status: 'list', pages, ...state });
    const page = (resp) => ({
      words: resp.words,
      total: resp.total,
      next: resp.next ?? null,
      leftOut: resp.left_out || 0,
      notTried: resp.not_tried || 0,
      themeRefused: resp.theme_refused || '',
      themeTimedOut: Boolean(resp.theme_timed_out),
    });

    if (before.length > 0) show(before, { checking: true });
    else setAnswer(null); // a first question asked again: back to waiting
    api.rankWords({ ...asked.payload, offset, dropBlocking: true }).then(
      (resp) => {
        if (!current()) return;
        if (resp.refuted) {
          setAnswer({ sig: asked.sig, status: 'dead', deadEntry: resp.dead_entry, themeRefused: resp.theme_refused || '' });
          return;
        }
        show([...before, page(resp)]);
      },
      (error) => {
        if (!current()) return;
        if (before.length > 0) show(before, { failed: true });
        else setAnswer({ sig: asked.sig, status: 'failed', message: error?.message || '' });
      }
    );
  }, []);

  // The question when the wait ends. Equal signatures have equal payloads.
  const questionRef = useRef(question);
  questionRef.current = question;

  useEffect(() => {
    tokenRef.current += 1; // outdates every answer still on its way
    setAnswer(null); // a changed question starts again from the first word, also when it changes back
    if (sig === null) return undefined;
    const wait = setTimeout(() => ask(questionRef.current, 0, []), RANK_WAIT_MS);
    return () => clearTimeout(wait);
  }, [sig, ask]);

  const again = useCallback(() => {
    tokenRef.current += 1;
    setAnswer(null);
    if (questionRef.current.sig) ask(questionRef.current, 0, []);
  }, [ask]);

  const shown = sig !== null && answer && answer.sig === sig ? answer : null;
  let status = question.status;
  if (status === 'ask') status = shown ? shown.status : 'waiting';

  const pages = (shown && shown.pages) || [];
  const last = pages[pages.length - 1];
  const next = last ? last.next : null;
  let more = null;
  if (!paused && shown) {
    if (shown.status === 'failed') more = () => ask(question, 0, []);
    else if (next !== null && !shown.checking) more = () => ask(question, next, pages);
  }
  return {
    status,
    entry: question.entry,
    entryLength: question.length ?? null,
    deadEntry: (shown && shown.deadEntry) || null,
    words: pages.flatMap((p) => p.words),
    total: last?.total,
    leftOut: pages.reduce((sum, p) => sum + p.leftOut, 0),
    notTried: last ? last.notTried : 0,
    checking: Boolean(shown && shown.checking),
    failed: Boolean(shown && shown.failed),
    message: (shown && shown.message) || '',
    themeRefused: (shown && shown.themeRefused) || pages.map((p) => p.themeRefused).find(Boolean) || '',
    themeTimedOut: pages.some((p) => p.themeTimedOut),
    more,
    again,
  };
}

export default useRankedWords;
