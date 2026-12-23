/**
 * The number of changes of the verdicts there had been when a turn was sent, kept on the turn
 * (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md, section C, point 40).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAssistant } from '../hooks/useAssistant';
import { sendAssistantTurn } from '../api/assistant';
import { fromCliStrings } from '../api/gridCodec';

vi.mock('../api/assistant', () => ({ sendAssistantTurn: vi.fn() }));

// Each sent turn, for the test to drive: `say(event)`, then `end()`.
let sent;
beforeEach(() => {
  sent = [];
  sendAssistantTurn.mockReset();
  sendAssistantTurn.mockImplementation(
    (body, onEvent) =>
      new Promise((resolve) => {
        sent.push({ say: (event) => act(() => onEvent(event)), end: () => act(async () => resolve()) });
      })
  );
});

const PROPS = {
  size: 15,
  grid: fromCliStrings([['.', '.'], ['.', '.']]),
  themeSet: { entries: [] },
  wordlists: ['comprehensive'],
  docEpoch: 0,
};
const mount = (over = {}) => renderHook((props) => useAssistant(props), { initialProps: { ...PROPS, ...over } });
const ask = (result, message) => {
  act(() => result.current.setDraft(message));
  act(() => {
    result.current.send();
  });
};
const answer = async (turn) => {
  turn.say({ type: 'text', text: 'Here.' });
  turn.say({ type: 'done', stop: 'end', conversation: [] });
  await turn.end();
};

describe('useAssistant and the changes of the verdicts', () => {
  it('a turn keeps the number it was sent with when the number then changes', async () => {
    const { result, rerender } = mount({ verdictsEpoch: 2 });
    ask(result, 'One');
    await answer(sent[0]);

    rerender({ ...PROPS, verdictsEpoch: 5 });

    expect(result.current.turns[0].verdictsEpoch).toBe(2);
  });

  it('a turn still running keeps it too, and after its answer has ended', async () => {
    const { result, rerender } = mount({ verdictsEpoch: 2 });
    ask(result, 'One');

    rerender({ ...PROPS, verdictsEpoch: 5 });
    expect(result.current.running).toBe(true);
    expect(result.current.turns[0].verdictsEpoch).toBe(2);

    await answer(sent[0]);
    expect(result.current.running).toBe(false);
    expect(result.current.turns[0].verdictsEpoch).toBe(2);
  });

  it('the next turn has the new number, when nothing else changed', async () => {
    const { result, rerender } = mount({ verdictsEpoch: 2 });
    act(() => result.current.setDraft('One'));
    act(() => {
      result.current.send();
    });
    await answer(sent[0]);
    act(() => result.current.setDraft('Two'));

    // Changed with the message already typed: a send built before the change would still hold the old number.
    rerender({ ...PROPS, verdictsEpoch: 5 });
    act(() => {
      result.current.send();
    });

    expect(result.current.turns.map((turn) => turn.verdictsEpoch)).toEqual([2, 5]);
  });

  it('a turn sent with no number given has 0', () => {
    const { result } = mount();
    ask(result, 'One');

    expect(result.current.turns[0].verdictsEpoch).toBe(0);
  });
});
