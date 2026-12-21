/**
 * useRankedWords — the words that fit the selected entry, best first (milestone 3 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-3-core.md).
 *
 * Each page is asked for twice. The first answer is the list, shown at once; the second is the same
 * page without the words that would block the grid, which takes a trial per word.
 *
 * An answer belongs to one entry, one grid and one set of ticked lists, by useFillCheck's rules: it is
 * stored with the signature of what was asked and shown only while that is still the question, and an
 * answer whose token is no longer the newest is dropped. Moving inside an entry changes nothing.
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
 *   'list'     `words`, `leftOut`; `checking` until the second answer is in; `timedOut` when words
 *              shown were not tried, for want of time or because the second question failed
 *   'failed'   `message` says why
 *
 * `themeRefused` is the command's message when it left the theme set out, a set it refuses; the words are
 * then ranked without it. `themeTimedOut` is true when the set's trials ran out of time, so that set words
 * not tried are not put first. Both are '' and false otherwise.
 *
 * Each word carries `checked`: false from the first answer until the second one to its page. It turns
 * true when that answer fails or runs out of time too, because no other is coming. `checking` is not
 * the same: it is also true while a next page is asked for, over words that are already checked.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';
import { slotAt } from './useGridGeometry';
import { themeForCommands } from '../lib/gridEdits';

export const RANK_WAIT_MS = 250;
const MIN_ENTRY = 3;

function questionOf(grid, gridSize, wordlists, selectedCell, themeSet, minScore, anyScoreUpTo) {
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
  return { status: 'ask', entry, length: slot.length, payload, sig: JSON.stringify(payload) };
}

/**
 * @param {{grid: object[][]|null, gridSize: number, wordlists: string[], selectedCell: object|null,
 *   themeSet?: object|null, minScore?: number|null, anyScoreUpTo?: number|null, paused?: boolean}} params
 *   `themeSet` goes with each question: the set's words that fit the entry come first, marked `theme`.
 *   `minScore` goes with it when it is not null: only words scoring that or more are listed; `anyScoreUpTo`
 *   (when not null) lists every word in an entry of that many letters or fewer.
 * @returns {{status: string, entry: object|null, entryLength: number|null, deadEntry: object|null, words: object[], leftOut: number,
 *   timedOut: boolean, checking: boolean, message: string, themeRefused: string, themeTimedOut: boolean,
 *   more: (() => void)|null}}
 *   `more` asks for the next page; null when there is none, or it cannot be asked for yet.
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
}) {
  const themeSet = themeForCommands(wholeSet);
  const [answer, setAnswer] = useState(null); // { sig, status, pages, checking, deadEntry, message }
  const tokenRef = useRef(0);

  const themeSig = JSON.stringify(themeSet ?? null);
  const live = useMemo(
    () => questionOf(grid, gridSize, wordlists, selectedCell, themeSet, minScore, anyScoreUpTo),
    // `wordlists` and `themeSet` are compared by value, never by identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grid, gridSize, wordlists.join('\n'), selectedCell?.row, selectedCell?.col, selectedCell?.direction, themeSig, minScore, anyScoreUpTo]
  );
  const held = useRef(live);
  if (!paused) held.current = live;
  const question = held.current;
  const sig = question.sig || null;

  const ask = useCallback((asked, offset, before) => {
    const token = tokenRef.current;
    const current = () => token === tokenRef.current;
    const show = (pages, checking) => setAnswer({ sig: asked.sig, status: 'list', pages, checking });
    const page = (resp, checked) => ({
      words: resp.words.map((w) => ({ ...w, checked })),
      next: resp.next ?? null,
      leftOut: resp.left_out || 0,
      timedOut: Boolean(resp.timed_out),
      themeRefused: resp.theme_refused || '',
      themeTimedOut: Boolean(resp.theme_timed_out),
    });

    if (before.length > 0) show(before, true);
    api.rankWords({ ...asked.payload, offset }).then(
      (resp) => {
        if (!current()) return;
        if (resp.refuted) {
          setAnswer({ sig: asked.sig, status: 'dead', deadEntry: resp.dead_entry, themeRefused: resp.theme_refused || '' });
          return;
        }
        const first = [...before, page(resp, false)];
        show(first, true);
        api.rankWords({ ...asked.payload, offset, dropBlocking: true }).then(
          (checked) => {
            if (current()) show([...before, page(checked, true)], false);
          },
          () => {
            // The list stays, and says that it was not checked.
            if (current()) show([...before, { ...page(resp, true), timedOut: true }], false);
          }
        );
      },
      (error) => {
        if (!current()) return;
        if (before.length > 0) show(before, false);
        else setAnswer({ sig: asked.sig, status: 'failed', message: error?.message || '' });
      }
    );
  }, []);

  // The question when the wait ends. Equal signatures have equal payloads.
  const questionRef = useRef(question);
  questionRef.current = question;

  useEffect(() => {
    tokenRef.current += 1; // outdates every answer still on its way
    if (sig === null) return undefined;
    const wait = setTimeout(() => ask(questionRef.current, 0, []), RANK_WAIT_MS);
    return () => clearTimeout(wait);
  }, [sig, ask]);

  const shown = sig !== null && answer && answer.sig === sig ? answer : null;
  let status = question.status;
  if (status === 'ask') status = shown ? shown.status : 'waiting';

  const pages = (shown && shown.pages) || [];
  const next = pages.length > 0 ? pages[pages.length - 1].next : null;
  const canAskMore = next !== null && !shown.checking && !paused;
  return {
    status,
    entry: question.entry,
    entryLength: question.length ?? null,
    deadEntry: (shown && shown.deadEntry) || null,
    words: pages.flatMap((p) => p.words),
    leftOut: pages.reduce((sum, p) => sum + p.leftOut, 0),
    timedOut: pages.some((p) => p.timedOut),
    checking: Boolean(shown && shown.checking),
    message: (shown && shown.message) || '',
    themeRefused: (shown && shown.themeRefused) || pages.map((p) => p.themeRefused).find(Boolean) || '',
    themeTimedOut: pages.some((p) => p.themeTimedOut),
    more: canAskMore ? () => ask(question, next, pages) : null,
  };
}

export default useRankedWords;
