/**
 * `My verdicts` in the Lists tab when an answer is late or does not come (word verdicts, source page, AJ and AB).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { answerOf, mockVerdictApi } from '../verdictsApi';

const ARONI = { word: 'ARONI', score: 0 };
const PRETTY = { word: 'PRETTY', score: 95 };

let verdicts;

beforeEach(() => {
  verdicts = mockVerdictApi([ARONI]);
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

async function show() {
  const user = userEvent.setup();
  render(<WordListPanel />);
  const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
  return { user, mine, field: mine.getByRole('textbox', { name: 'Word and score' }) };
}

describe('My verdicts, late and failed answers', () => {
  it('a first reading that arrives after a change does not replace the newer lines', async () => {
    let answerFirst;
    verdicts.getVerdicts.mockReturnValue(new Promise((resolve) => { answerFirst = resolve; }));
    verdicts.setVerdict.mockResolvedValue(answerOf([ARONI, PRETTY]));
    const { user, mine, field } = await show();
    await user.type(field, 'PRETTY;95{Enter}');
    await mine.findByText('PRETTY;95');

    await act(async () => answerFirst(answerOf([ARONI])));

    expect(mine.getByText('PRETTY;95')).toBeInTheDocument();
  });

  it('a typed line whose request fails stays in the field', async () => {
    verdicts.setVerdict.mockRejectedValue(new ApiError({ status: 500, message: 'disk full' }));
    const { user, mine, field } = await show();
    await mine.findByText('ARONI;0');

    await user.type(field, 'CROCI;50{Enter}');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('disk full'));

    expect(field).toHaveValue('CROCI;50');
  });
});
