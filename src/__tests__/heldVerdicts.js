/**
 * `My verdicts` for the tests of the page's one queue: a backend that keeps its lines, and calls left unanswered
 * until the test says so.
 */
import { act } from '@testing-library/react';
import { ApiError } from '../api/client';
import { answerOf, mockVerdictApi } from './verdictsApi';

/** The message differs from the alerts, so an alert that only echoes it is told apart. */
export const timedOut = () => new ApiError({ status: 0, code: 'TIMEOUT', message: 'the client gave up' });

export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/** The mocks of `mockVerdictApi` over kept lines. `write` changes them as another page would. */
export function keptVerdicts(start = []) {
  let lines = start;
  const verdicts = mockVerdictApi();
  verdicts.getVerdicts.mockImplementation(async () => answerOf(lines));
  verdicts.setVerdict.mockImplementation(async (line) => {
    lines = [...lines.filter(({ word }) => word !== line.word), line];
    return answerOf(lines);
  });
  verdicts.removeVerdict.mockImplementation(async (gone) => {
    lines = lines.filter(({ word }) => word !== gone);
    return answerOf(lines);
  });
  return { ...verdicts, write: (next) => (lines = next) };
}

/**
 * The page has one queue of changes, so `releaseAll` goes in `afterEach`, before the mocks are restored: a change
 * left unanswered would hold those of the next test.
 */
export function holder() {
  const releases = [];
  return {
    /** The next call of `mock` acts on arrival as ever; its answer waits for `answer` or `fail`. */
    holdNext(mock) {
      const respond = mock.getMockImplementation();
      let answer;
      let fail;
      const gate = new Promise((resolve, reject) => {
        answer = resolve;
        fail = reject;
      });
      gate.catch(() => {});
      mock.mockImplementationOnce((...args) => {
        const answered = respond(...args);
        return gate.then(() => answered);
      });
      releases.push(answer);
      return { answer: () => act(async () => answer()), fail: (error) => act(async () => fail(error)) };
    },
    async releaseAll() {
      releases.splice(0).forEach((release) => release());
      await settle();
    },
  };
}
