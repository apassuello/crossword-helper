/**
 * Audit S5-2 (docs/dev/audit/ledger.md): Enter in the pattern box must not
 * start a second search while one is running. The Search button is disabled
 * during a search, but handleKeyPress called searchPattern directly, so Enter
 * bypassed that guard and fired a second POST and a second SSE stream.
 * Uses the real useSSEProgress hook, as PatternMatcher.sse.test.jsx does.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PatternMatcher from '../../components/PatternMatcher';
import { api } from '../../api/client';

const sources = () => global.EventSource.instances;

describe('PatternMatcher Enter while a search is running (audit S5-2)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('does not start a second search on Enter while the first is loading', async () => {
    const spy = vi.spyOn(api, 'startPatternSearch');
    const user = userEvent.setup();
    render(<PatternMatcher selectedCell={null} onSelectWord={() => {}} />);

    const input = screen.getByPlaceholderText(/enter pattern/i);
    await user.type(input, 'C?T');
    const before = sources().length;
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sources().length).toBe(before + 1));
    expect(screen.getByRole('button', { name: /searching/i })).toBeDisabled();

    await user.keyboard('{Enter}');
    // Give a second POST, if one were sent, time to resolve and connect.
    await new Promise((r) => setTimeout(r, 50));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(sources().length).toBe(before + 1);
  });
});
