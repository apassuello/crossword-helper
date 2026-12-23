/**
 * A mouse press on `never` does not take the focus, in each of the three places: its default is prevented
 * (word verdicts, source page, AJ).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import RankedWords from '../../components/bench/RankedWords';
import ReviewList from '../../components/bench/ReviewList';
import { api } from '../../api/client';
import { fromCliStrings } from '../../api/gridCodec';
import { gridFromRows } from '../../hooks/__tests__/gridFixtures';
import { mockVerdictApi } from '../verdictsApi';

const ROWS = ['..O.I', '.....', '.....', '.....', '.....'];
let verdicts;

beforeEach(() => {
  verdicts = mockVerdictApi();
  server.use(
    http.get('*/api/assistant/status', () => HttpResponse.json({ available: true, missing: [], commands: [] }))
  );
  vi.spyOn(api, 'rankWords').mockResolvedValue({
    success: true, refuted: false, dead_entry: null, total: 1, next: null, left_out: 0, timed_out: false, not_tried: 0,
    words: [{ word: 'ARONI', score: 60, room: 3 }],
  });
  vi.spyOn(api, 'reviewGrid').mockResolvedValue({
    success: true,
    open: 0,
    entries: [
      { number: 1, direction: 'across', row: 0, col: 0, word: 'ARONI', score: 60, in_lists: true, theme: false, rejected: false },
    ],
    repeats: [],
  });
});
afterEach(() => {
  verdicts.restore();
  vi.restoreAllMocks();
});

const fill = { number: 1, row: 1, col: 1, direction: 'across', word: 'ARONI', score: 60 };
const turn = {
  message: 'Fill it', setLength: 0, failure: null, rows: ROWS, wordlists: ['comprehensive'], minScore: null,
  anyScoreUpTo: null,
  parts: [
    {
      type: 'tool', name: 'search_area', summary: 'Searched it: 1 fill found', failed: false,
      result: { success: true, fills: [{ words: [fill] }], ended: 'found', outcome: '1 fill found', counted: 'words of any score' },
    },
  ],
};
const chat = {
  turns: [turn], running: false, draft: '', setDraft: () => {}, send: () => {}, sendCommand: () => {}, stop: () => {},
  startOver: () => {}, wordlists: ['comprehensive'], minScore: null, anyScoreUpTo: null,
};

describe('a mouse press on never does not take the focus', () => {
  it.each([
    [
      'beside the words for an entry',
      <RankedWords
        grid={gridFromRows(ROWS)} gridSize={5} wordlists={['comprehensive']}
        selectedCell={{ row: 0, col: 0, direction: 'across' }} onSelectWord={() => {}}
      />,
    ],
    [
      'in the Review list',
      <ReviewList
        grid={gridFromRows(ROWS)} gridSize={5} wordlists={['comprehensive']} theme={null} onSelectEntry={() => {}}
      />,
    ],
    [
      'on a card of the assistant',
      <AssistantView
        chat={chat} grid={fromCliStrings(ROWS.map((row) => [...row]))} themeSet={{ entries: [] }}
        onAdd={() => {}} addDisabled={false}
      />,
    ],
  ])('%s', async (_where, panel) => {
    render(panel);
    const never = await screen.findByRole('button', { name: 'Never offer ARONI again' });
    const press = createEvent.mouseDown(never);

    fireEvent(never, press);

    expect(press.defaultPrevented).toBe(true);
  });
});
