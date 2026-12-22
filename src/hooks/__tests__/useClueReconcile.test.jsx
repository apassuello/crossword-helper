/**
 * useClueReconcile (clue-authoring spec 0.1.4, Task 10): section 5.6 "Status display and
 * reconciliation" and section 6.2 "Reconciliation". The hook sends `api.checkClues` when `active`
 * (panel open and no run live) becomes true and 300 ms after the document signature last changed, and
 * shows the server's status only for a reply whose signature equals the current one.
 *
 * Implements Decision 6 (clue-authoring spec 0.1.4, section 1): the CLI owns the authoritative status.
 *
 * `renderHook` with the inputs as props; fake timers; `api.checkClues` stubbed so each call returns a
 * promise the test releases by hand.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useClueReconcile } from '../useClueReconcile';
import { fromCliStrings, toCliStrings } from '../../api/gridCodec';
import { clueStatuses } from '../../lib/clues';
import { ApiError } from '../../api/client';
import { deferred, stubCheckClues } from '../../__tests__/importExportHelpers';

const KEY = '0,0,across';
const KEY2 = '1,0,across';

// Rows are arrays of single characters.
const CAT = fromCliStrings([
  ['C', 'A', 'T'],
  ['.', '.', '.'],
  ['.', '.', '.'],
]);
const CAR = fromCliStrings([
  ['C', 'A', 'R'],
  ['.', '.', '.'],
  ['.', '.', '.'],
]);
const COT = fromCliStrings([
  ['C', 'O', 'T'],
  ['.', '.', '.'],
  ['.', '.', '.'],
]);

const clue = (text, answer) => ({ text, answer });
const ONE = { [KEY]: clue('Feline', 'CAT') };
const TWO = { [KEY]: clue('Feline', 'CAT'), [KEY2]: clue('Blank row', 'ABC') };

let stub;
let pending; // one deferred per api.checkClues call, in call order

beforeEach(() => {
  vi.useFakeTimers();
  pending = [];
  stub = stubCheckClues(() => {
    const d = deferred();
    pending.push(d);
    return d.promise;
  });
});
afterEach(() => {
  stub.restore();
  vi.useRealTimers();
});

const props = (over = {}) => ({ grid: CAT, gridSize: 3, clues: ONE, active: true, ...over });
const mount = (over) => renderHook((p) => useClueReconcile(p), { initialProps: props(over) });
const calls = () => stub.fn.mock.calls.length;
const body = (n) => stub.fn.mock.calls[n][0];
const advance = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const reply = (n, statuses) =>
  act(async () => {
    pending[n].resolve({ success: true, statuses });
  });
const fail = (n) =>
  act(async () => {
    pending[n].reject(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'boom' }));
  });
const change = (view, over) => act(() => view.rerender(props(over)));

describe('no grid (App starts with grid null; allSlots(null) throws)', () => {
  it('shows {} and sends nothing', async () => {
    const view = mount({ grid: null, clues: {} });
    await advance(1000);
    expect(view.result.current.statuses).toStrictEqual({});
    expect(view.result.current.checks).toBeNull();
    expect(calls()).toBe(0);
  });
});

describe('a request when the panel opens (spec 5.6)', () => {
  it('sends exactly one request with {size, grid as CLI strings, the full clue map}', async () => {
    mount({ clues: TWO });
    expect(calls()).toBe(1);
    expect(body(0)).toStrictEqual({
      size: 3,
      grid: [
        ['C', 'A', 'T'],
        ['.', '.', '.'],
        ['.', '.', '.'],
      ],
      clues: TWO,
    });
    expect(body(0).grid).toStrictEqual(toCliStrings(CAT));
    await advance(1000);
    expect(calls()).toBe(1);
  });

  it('shows the browser statuses while the reply is outstanding', () => {
    const view = mount();
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAT, ONE));
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });
});

describe('no request while active is false (spec 5.6, 6.2 "no request during a run")', () => {
  it('(a) steady state: nothing is sent and the statuses are the browser\'s', async () => {
    const view = mount({ active: false });
    await advance(1000);
    expect(calls()).toBe(0);
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAT, ONE));
  });

  it('(b) a letter change while inactive, then 300 ms: nothing is sent', async () => {
    const view = mount({ active: false });
    change(view, { active: false, grid: CAR });
    await advance(300);
    expect(calls()).toBe(0);
    await advance(1000);
    expect(calls()).toBe(0);
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAR, ONE));
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
  });

  it('(c) active goes false 100 ms after a change: the pending request is dropped and the statuses are the browser\'s even after an earlier matching reply', async () => {
    const view = mount();
    expect(calls()).toBe(1);
    await reply(0, { [KEY]: 'orphaned' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'orphaned' }); // the reply applied
    change(view, { grid: CAR });
    await advance(100);
    change(view, { grid: CAR, active: false });
    await advance(200); // 300 ms after the change
    expect(calls()).toBe(1);
    await advance(1000);
    expect(calls()).toBe(1);
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAR, ONE));
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
  });

  it('going inactive with an unchanged signature after a matching reply shows the browser statuses', async () => {
    const view = mount();
    await reply(0, { [KEY]: 'stale' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    change(view, { active: false });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });

  it('a reply that lands after active went false is not shown', async () => {
    const view = mount();
    change(view, { active: false });
    await reply(0, { [KEY]: 'stale' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });
});

describe('one request 300 ms after the last change (spec 5.6; CA-3)', () => {
  it('two changes 100 ms apart give one request, 300 ms after the second, and none at 299 ms', async () => {
    const view = mount();
    expect(calls()).toBe(1); // the open request
    change(view, { grid: CAR });
    await advance(100);
    change(view, { grid: COT });
    await advance(299);
    expect(calls()).toBe(1);
    await advance(1);
    expect(calls()).toBe(2);
    expect(body(1)).toStrictEqual({ size: 3, grid: toCliStrings(COT), clues: ONE });
    await advance(2000);
    expect(calls()).toBe(2);
  });

  it('a change of the letters a clue was written for sends a request', async () => {
    const view = mount();
    change(view, { clues: { [KEY]: clue('Feline', '???') } });
    await advance(300);
    expect(calls()).toBe(2);
    expect(body(1).clues).toStrictEqual({ [KEY]: clue('Feline', '???') });
  });

  it('a text-only change sends one request, 300 ms after it', async () => {
    const view = mount();
    expect(calls()).toBe(1);
    change(view, { clues: { [KEY]: clue('Cat, say', 'CAT') } });
    await advance(299);
    expect(calls()).toBe(1);
    await advance(1);
    expect(calls()).toBe(2);
    expect(body(1).clues).toStrictEqual({ [KEY]: clue('Cat, say', 'CAT') });
    await advance(1000);
    expect(calls()).toBe(2);
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });
});

describe('a reply is applied only on an exact signature match (spec 5.6)', () => {
  it('a reply for the current signature shows the server status where it differs from the browser\'s', async () => {
    const view = mount();
    expect(clueStatuses(CAT, ONE)).toStrictEqual({ [KEY]: 'ok' });
    await reply(0, { [KEY]: 'stale' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
  });

  it('(6.3 target) a reply for an older document signature is not applied', async () => {
    const view = mount();
    change(view, { grid: CAR }); // the signature moves on; the request for CAT is still out
    await advance(100);
    await reply(0, { [KEY]: 'orphaned' }); // the old reply lands, 200 ms before the new request
    expect(calls()).toBe(1);
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAR, ONE));
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
  });

  it('an older reply that lands after the newer request has gone out is still not applied', async () => {
    const view = mount();
    change(view, { grid: CAR });
    await advance(300);
    expect(calls()).toBe(2);
    await reply(0, { [KEY]: 'orphaned' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    await reply(1, { [KEY]: 'ok' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' }); // the matching one applies
  });

  it('a newer reply released before an older one is not overwritten by the older', async () => {
    const view = mount();
    change(view, { grid: CAR });
    await advance(300);
    expect(calls()).toBe(2); // request 0 for CAT, request 1 for CAR (the panel ends on CAR)
    expect(clueStatuses(CAR, ONE)).toStrictEqual({ [KEY]: 'stale' });
    await reply(1, { [KEY]: 'ok' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' }); // differs from the browser's
    await reply(0, { [KEY]: 'orphaned' }); // the stale older reply lands last
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });

  it('a key missing from the reply shows the browser\'s status; a reply key that is no current clue is dropped', async () => {
    const view = mount({ clues: TWO });
    expect(clueStatuses(CAT, TWO)).toStrictEqual({ [KEY]: 'ok', [KEY2]: 'stale' });
    await reply(0, { [KEY]: 'orphaned', '9,9,down': 'stale' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'orphaned', [KEY2]: 'stale' });
  });

  it('after the signature moves on the browser statuses show until a new matching reply lands', async () => {
    const view = mount();
    await reply(0, { [KEY]: 'orphaned' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'orphaned' });
    change(view, { grid: CAR });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    await advance(300);
    expect(calls()).toBe(2);
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' }); // still the browser's
    await reply(1, { [KEY]: 'ok' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });
});

describe('a failed request (spec 5.6: every displayed status is the browser\'s)', () => {
  it('shows the browser statuses and nothing else', async () => {
    const view = mount();
    await fail(0);
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
    expect(view.result.error).toBeUndefined();
  });

  it('shows the browser statuses after an earlier applied reply for the same signature', async () => {
    const view = mount();
    await reply(0, { [KEY]: 'stale' });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    change(view, { active: false });
    change(view, { active: true }); // reopened, same signature: a new request
    expect(calls()).toBe(2);
    await fail(1);
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });

  it('a failure after an applied reply, reached without leaving active, clears the applied reply', async () => {
    const view = mount();
    await reply(0, { [KEY]: 'stale' }); // applied at signature S (CAT)
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    change(view, { grid: CAR }); // signature T
    await advance(100);
    change(view, { grid: CAT }); // back to S within 300 ms; active never toggles
    await advance(300);
    expect(calls()).toBe(2); // the request for S went out
    // Control: the applied reply for S re-matches while request 1 is outstanding.
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
    await fail(1);
    expect(view.result.current.statuses).toStrictEqual(clueStatuses(CAT, ONE));
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok' });
  });
});

describe('a run ending with the panel open (spec 5.6)', () => {
  it('active going true again sends one request', async () => {
    const view = mount();
    expect(calls()).toBe(1);
    change(view, { active: false }); // a run starts
    await advance(1000);
    expect(calls()).toBe(1);
    change(view, { active: true }); // the run ends, panel still open
    expect(calls()).toBe(2);
    expect(body(1)).toStrictEqual({ size: 3, grid: toCliStrings(CAT), clues: ONE });
    await advance(1000);
    expect(calls()).toBe(2);
  });
});

// ---------- plan 2026-12-22-clue-checks, points 8 to 11 and "Names" ----------

const KEY3 = '2,0,across';
const BOTH = { [KEY]: clue('A cat', 'CAT'), [KEY2]: clue('Abc again', 'ABC') };
const BOTH_FLAGGED = { [KEY]: ['cat'], [KEY2]: ['Abc'] };
const rows = (first, second = ['.', '.', '.']) => fromCliStrings([first, second, ['.', '.', '.']]);
const FULL = rows(['C', 'A', 'T'], ['A', 'B', 'C']);

// What the CLI answers for BOTH on FULL, and the hook's shape of it.
const ANSWER = {
  statuses: { [KEY]: 'ok', [KEY2]: 'ok' },
  unclued: [KEY3],
  contains_answer: BOTH_FLAGGED,
  not_compared: ['0,0,down'],
};
const CHECKS = { unclued: [KEY3], containsAnswer: BOTH_FLAGGED, notCompared: ['0,0,down'], marks: BOTH_FLAGGED };

const answer = (n, over = {}) =>
  act(async () => {
    pending[n].resolve({ success: true, ...ANSWER, ...over });
  });
const flagged = async (over = {}) => {
  const view = mount({ grid: FULL, clues: BOTH, ...over });
  await answer(0);
  return view;
};
const checksOf = (view) => view.result.current.checks;
const edit = (view, over) => change(view, { grid: FULL, clues: BOTH, ...over });

describe('checks: the last answer, whole', () => {
  it('is null before the first answer, then holds the answer with every mark', async () => {
    const view = mount({ grid: FULL, clues: BOTH });
    expect(checksOf(view)).toBeNull();
    await answer(0);
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });

  it('is null for an answer without unclued, whose statuses still apply', async () => {
    const view = mount();
    await reply(0, { [KEY]: 'stale' });
    expect(view.result.current.checks).toBeNull();
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'stale' });
  });

  it('keeps the figures of the last answer until a new one, while the statuses are the browser\'s', async () => {
    const view = mount({ grid: FULL, clues: BOTH });
    await answer(0, { statuses: { [KEY]: 'orphaned', [KEY2]: 'ok' } });
    edit(view, { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } });
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok', [KEY2]: 'ok' });
    expect(checksOf(view)).toStrictEqual({ ...CHECKS, marks: { [KEY2]: ['Abc'] } });
    await advance(300);
    expect(checksOf(view)).toStrictEqual({ ...CHECKS, marks: { [KEY2]: ['Abc'] } });
    await answer(1, { unclued: [], contains_answer: {}, not_compared: [] });
    expect(checksOf(view)).toStrictEqual({ unclued: [], containsAnswer: {}, notCompared: [], marks: {} });
  });
});

describe('an answer counts only for the document it was asked for (point 9)', () => {
  it('a text change before the first answer leaves that answer unused', async () => {
    const view = mount({ grid: FULL, clues: BOTH });
    edit(view, { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } });
    await answer(0, { statuses: { [KEY]: 'orphaned', [KEY2]: 'ok' } });
    expect(checksOf(view)).toBeNull();
    expect(view.result.current.statuses).toStrictEqual({ [KEY]: 'ok', [KEY2]: 'ok' });
  });

  it('a later answer for an older text does not replace the figures', async () => {
    const view = await flagged();
    edit(view, { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } });
    await advance(300);
    edit(view, { clues: { ...BOTH, [KEY]: clue('A cow', 'CAT') } });
    await answer(1, { unclued: [], contains_answer: {}, not_compared: [] });
    expect(checksOf(view)).toStrictEqual({ ...CHECKS, marks: { [KEY2]: ['Abc'] } });
  });

  it.each([
    ['a failure', (n) => fail(n)],
    ['an answer', (n) => answer(n, { unclued: [], contains_answer: {}, not_compared: [] })],
  ])('%s of an older request for the same document does not replace a newer answer', async (_what, land) => {
    const view = mount({ grid: FULL, clues: BOTH });
    edit(view, { active: false });
    edit(view); // reopened: request 1, for the same document
    await answer(1);
    await land(0);
    expect(checksOf(view)).toStrictEqual(CHECKS);
    expect(view.result.current.statuses).toStrictEqual(ANSWER.statuses);
  });

  it('after a new answer the marks are compared with what that one was asked with', async () => {
    const view = await flagged();
    const reworded = { ...BOTH, [KEY]: clue('The cat', 'CAT') };
    edit(view, { clues: reworded });
    await advance(300);
    await answer(1);
    expect(checksOf(view).marks).toStrictEqual(BOTH_FLAGGED);
    edit(view);
    expect(checksOf(view).marks).toStrictEqual({ [KEY2]: ['Abc'] });
  });
});

describe('a mark shows only while its row is as it was asked (point 9)', () => {
  const both = { [KEY2]: ['Abc'] };

  it.each([
    ['its clue text changes', { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } }],
    ['one of its letters changes', { grid: rows(['C', 'A', 'R'], ['A', 'B', 'C']) }],
    ['one of its letters is erased', { grid: rows(['C', 'A', '.'], ['A', 'B', 'C']) }],
    ['a black square shortens its entry', { grid: rows(['C', 'A', '#'], ['A', 'B', 'C']) }],
    ['its clue is deleted', { clues: { [KEY2]: BOTH[KEY2] } }],
  ])('goes at once when %s, and is back when it is put back', async (_why, over) => {
    const view = await flagged();
    edit(view, over);
    expect(checksOf(view)).toStrictEqual({ ...CHECKS, marks: both });
    edit(view);
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });

  it('stays when only another row\'s letters change', async () => {
    const view = await flagged();
    edit(view, { grid: rows(['C', 'A', 'T'], ['A', 'B', 'D']) });
    expect(checksOf(view).marks).toStrictEqual({ [KEY]: ['cat'] });
  });

  it('stays when only the letters its clue was written for change, as Keep does', async () => {
    const view = await flagged({ clues: { ...BOTH, [KEY]: clue('A cat', 'C?T') } });
    edit(view);
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });
});

describe('a black square is sent 300 ms later (point 8)', () => {
  it('asks with the new grid', async () => {
    const view = await flagged();
    const blacked = fromCliStrings([
      ['C', 'A', 'T'],
      ['A', 'B', 'C'],
      ['.', '.', '#'],
    ]);
    edit(view, { grid: blacked });
    await advance(299);
    expect(calls()).toBe(1);
    await advance(1);
    expect(calls()).toBe(2);
    expect(body(1).grid).toStrictEqual(toCliStrings(blacked));
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });
});

describe('a failed check (point 10)', () => {
  it('gives { failed: true } and nothing else, after an earlier answer too', async () => {
    const view = await flagged();
    edit(view, { grid: rows(['C', 'A', 'R'], ['A', 'B', 'C']) });
    await advance(300);
    await fail(1);
    expect(checksOf(view)).toStrictEqual({ failed: true });
  });

  it('stays through further edits until the next answer', async () => {
    const view = mount({ grid: FULL, clues: BOTH });
    await fail(0);
    expect(checksOf(view)).toStrictEqual({ failed: true });
    edit(view, { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } });
    expect(checksOf(view)).toStrictEqual({ failed: true });
    await advance(300);
    expect(calls()).toBe(2);
    expect(checksOf(view)).toStrictEqual({ failed: true });
    edit(view);
    await advance(300);
    await answer(1); // asked for the reworded text, which is gone
    expect(checksOf(view)).toStrictEqual({ failed: true });
    await answer(2);
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });

  it('a failure for an older document changes nothing', async () => {
    const view = await flagged();
    edit(view, { clues: { ...BOTH, [KEY]: clue('A dog', 'CAT') } });
    await advance(300);
    edit(view, { clues: { ...BOTH, [KEY]: clue('A cow', 'CAT') } });
    await fail(1);
    expect(checksOf(view)).toStrictEqual({ ...CHECKS, marks: { [KEY2]: ['Abc'] } });
  });
});

describe('no checks during a run, or before the first answer after it or after an opening (point 11)', () => {
  it('is null while inactive and stays null until the new answer', async () => {
    const view = await flagged();
    expect(checksOf(view)).toStrictEqual(CHECKS);
    edit(view, { active: false });
    expect(checksOf(view)).toBeNull();
    edit(view);
    expect(calls()).toBe(2);
    expect(checksOf(view)).toBeNull();
    await answer(1);
    expect(checksOf(view)).toStrictEqual(CHECKS);
  });

  it('a failure before the run is not shown after it', async () => {
    const view = mount({ grid: FULL, clues: BOTH });
    await fail(0);
    expect(checksOf(view)).toStrictEqual({ failed: true });
    edit(view, { active: false });
    expect(checksOf(view)).toBeNull();
    edit(view);
    expect(checksOf(view)).toBeNull();
  });

  it.each([
    ['an answer', (n) => answer(n)],
    ['a failure', (n) => fail(n)],
  ])('%s that lands while inactive is not shown, then or after', async (_what, land) => {
    const view = mount({ grid: FULL, clues: BOTH });
    edit(view, { active: false });
    await land(0);
    expect(checksOf(view)).toBeNull();
    edit(view);
    expect(checksOf(view)).toBeNull();
  });
});
