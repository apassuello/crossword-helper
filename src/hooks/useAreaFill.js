/**
 * useAreaFill — one area of the grid filled a few ways, to choose from (plan of 2026-12-18,
 * item B, docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md).
 *
 * `start` sends the grid as it is: the command holds every letter in it, an autofilled one
 * included, so nothing is sent as "locked" (the plan's trap; whole-grid autofill sends only the
 * theme's and the typed letters as held). The alternatives then arrive one at a time on the task's
 * progress stream (the owner's ruling of 2026-12-18 15:01, the plan's last section), and the first
 * is `shown` as soon as it is in. `previous` and `next` step through them, stopping at both ends; one
 * that arrives later never changes which is shown.
 *
 * The alternatives are this hook's own state, never cell fields: the grid, its counts, the fill
 * check, saving and undo do not see them. `preview` is what the grid draws over its empty cells.
 *
 * They belong to the grid they were asked for, and to nothing else:
 *   - What the command read is the SIGNATURE: size, black squares and letters. Any change of it
 *     (an edit, an undo, another document, an autofill run) discards the alternatives and ends a
 *     command still running. A rewrite that changes none of them (renumbering, a red mark) does not.
 *   - Each run holds a token; an event or a reply whose token is no longer the newest is dropped,
 *     and a task whose id arrives after its run was left is cancelled then.
 *
 * Cancel ends the command and keeps the alternatives already shown, or goes back to 'idle' with none:
 * 'done' with none means the search ran to its end. Discard drops them.
 *
 * `status` is one of:
 *   'idle'     nothing asked, or what was asked is discarded
 *   'running'  the command is looking; `alternatives` grows
 *   'done'     the command answered or was cancelled; `refuted` is true when the grid was already
 *              a dead end, which leaves nothing to start from
 *   'failed'   the command refused, could not be started or was lost; `message` says why, and the
 *              alternatives that came before stay
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';

const NONE = [];
const NO_PREVIEW = new Map();
export const LOST_CONTACT = 'Lost contact with the fill.';
export const NOT_STARTED = 'The fill could not be started.';

/**
 * @param {{grid: object[][]|null, gridSize: number, enabled?: boolean}} params
 * @returns {{status: string, alternatives: object[], shown: object|null, index: number,
 *   preview: Map<string, string>, refuted: boolean, message: string|null, start: Function,
 *   cancel: Function, discard: Function, previous: Function, next: Function}}
 *   `preview` maps "row-col" keys, the form CrosswordGrid uses, to the shown alternative's letters.
 *   `start` takes `{ cells, wordlists, minScore, algorithm }`.
 */
export function useAreaFill({ grid, gridSize, enabled = true }) {
  const [run, setRun] = useState(null); // { sig, status, alternatives, index, refuted, message } | null
  const tokenRef = useRef(0);
  const streamRef = useRef(null);
  const taskIdRef = useRef(null);

  const question = useMemo(() => {
    if (!enabled || !grid) return null;
    const payload = { grid: toCliStrings(grid), size: gridSize };
    return { payload, sig: JSON.stringify(payload) };
  }, [enabled, grid, gridSize]);
  const sig = question ? question.sig : null;
  const questionRef = useRef(question);
  questionRef.current = question;

  /** Leave the run: later events are dropped, the stream is closed, a live command is ended. */
  const leave = useCallback((endCommand) => {
    tokenRef.current += 1;
    if (streamRef.current) streamRef.current.close();
    streamRef.current = null;
    if (endCommand && taskIdRef.current) api.cancelFill(taskIdRef.current).catch(() => {});
    taskIdRef.current = null;
  }, []);

  // A change of the signature, switching off and unmounting all end the run it belonged to.
  useEffect(
    () => () => {
      leave(true);
      setRun(null);
    },
    [sig, leave]
  );

  const start = useCallback(
    ({ cells, wordlists, minScore, algorithm }) => {
      const asked = questionRef.current;
      if (!asked) return;
      leave(true);
      const token = tokenRef.current;
      const mine = () => token === tokenRef.current;
      // Callers check `mine()` first: the updater itself runs later, after `leave` has moved the token.
      const settle = (changes) => setRun((prev) => (prev ? { ...prev, ...changes(prev) } : prev));
      setRun({ sig: asked.sig, status: 'running', alternatives: NONE, index: 0, refuted: false, message: null });

      const onEvent = (event) => {
        if (!mine() || !event) return;
        const data = event.data || {};
        if (event.status === 'complete') {
          settle((prev) => ({
            status: 'done',
            alternatives: Array.isArray(data.alternatives) ? data.alternatives : prev.alternatives,
            refuted: data.refuted === true,
          }));
          leave(false);
        } else if (event.status === 'error') {
          settle(() => ({ status: 'failed', message: event.message || LOST_CONTACT }));
          leave(false);
        } else if (data.alternative) {
          settle((prev) => ({ alternatives: [...prev.alternatives, data.alternative] }));
        }
      };
      const onError = () => {
        if (!mine()) return;
        settle(() => ({ status: 'failed', message: LOST_CONTACT }));
        leave(true);
      };

      api.startAreaFill({ ...asked.payload, cells, wordlists, minScore, algorithm }).then(
        (reply) => {
          if (!mine()) {
            api.cancelFill(reply.task_id).catch(() => {});
            return;
          }
          taskIdRef.current = reply.task_id;
          streamRef.current = api.openProgress(reply.task_id, { onEvent, onError });
        },
        (err) => {
          if (!mine()) return;
          settle(() => ({ status: 'failed', message: (err && err.message) || NOT_STARTED }));
          leave(false);
        }
      );
    },
    [leave]
  );

  const cancel = useCallback(() => {
    leave(true);
    setRun((prev) => {
      if (!prev || prev.status !== 'running') return prev;
      return prev.alternatives.length > 0 ? { ...prev, status: 'done' } : null;
    });
  }, [leave]);

  const discard = useCallback(() => {
    leave(true);
    setRun(null);
  }, [leave]);

  const step = (by) =>
    setRun((prev) => {
      const to = prev ? prev.index + by : -1;
      return to >= 0 && to < prev.alternatives.length ? { ...prev, index: to } : prev;
    });

  const current = sig !== null && run && run.sig === sig ? run : null;
  const alternatives = current ? current.alternatives : NONE;
  const index = current ? current.index : 0;
  const shown = alternatives[index] || null;
  const preview = useMemo(
    () => (shown ? new Map(shown.letters.map(({ row, col, letter }) => [`${row}-${col}`, letter])) : NO_PREVIEW),
    [shown]
  );

  return {
    status: current ? current.status : 'idle',
    alternatives,
    shown,
    index,
    preview,
    refuted: current ? current.refuted : false,
    message: current ? current.message : null,
    start,
    cancel,
    discard,
    previous: () => step(-1),
    next: () => step(1),
  };
}

export default useAreaFill;
