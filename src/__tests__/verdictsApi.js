/**
 * The three verdict calls of the client (word verdicts, source page, O), replaced for a test.
 * They are assigned rather than spied, since `vi.spyOn` refuses a property that is not there yet.
 */
import { vi } from 'vitest';
import { api } from '../api/client';

export const answerOf = (verdicts) => ({ success: true, verdicts });

/** Puts the three mocks on `api`, `getVerdicts` answering `verdicts`. `restore` puts back what was there. */
export function mockVerdictApi(verdicts = []) {
  const { getVerdicts, setVerdict, removeVerdict } = api;
  const mocks = {
    getVerdicts: vi.fn().mockResolvedValue(answerOf(verdicts)),
    setVerdict: vi.fn(async ({ word, score }) => answerOf([...verdicts, { word, score }])),
    removeVerdict: vi.fn(async (gone) => answerOf(verdicts.filter(({ word }) => word !== gone))),
  };
  Object.assign(api, mocks);
  return { ...mocks, restore: () => Object.assign(api, { getVerdicts, setVerdict, removeVerdict }) };
}
