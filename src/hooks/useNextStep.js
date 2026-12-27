/**
 * useNextStep: the next step of the construction, read from the CLI for as long as its caller is mounted:
 * the line of the assistant's panel (Decision 58, theme-assistant spec, sections 4.7 and 5) and the block
 * under the grid (docs/superpowers/plans/2026-12-26-procedure-visible.md) each ask for their own.
 *
 * It is asked for at once when the caller first has a grid, and again half a second after the last change of what
 * it depends on. A line stays until the one that replaces it is in, with `current` false meanwhile, so
 * that nobody is asked about a step that is past. A line of another document (`docEpoch`) does not stay: there is none
 * until the new document's is in. A line that cannot be read is no line, and no error.
 */

import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';

export const NEXT_STEP_WAIT_MS = 500;

/**
 * @param {{grid: object[][]|null, themeSet: object|null, wordlists: string[], minScore?: number|null,
 *   anyScoreUpTo?: number|null, enabled?: boolean, docEpoch?: number, verdictsEpoch?: number}} params nothing is
 *   asked while `enabled` is false. `docEpoch` counts document replacements, after each of which it is asked again,
 *   the same question or not. `verdictsEpoch` counts changes of the verdicts, which the question does not carry:
 *   the backend reads the file itself.
 * @returns {{line: {step: string, text: string, note: string|null, steps: object}|null, current: boolean}}
 */
export function useNextStep({ grid, themeSet, wordlists, minScore = null, anyScoreUpTo = null, enabled = true, docEpoch = 0, verdictsEpoch = 0 }) {
  const [answer, setAnswer] = useState(null); // { question, docEpoch, line } | null
  const askedRef = useRef(false);

  const question =
    enabled && grid
      ? JSON.stringify([
          {
            grid: toCliStrings(grid),
            size: grid.length,
            theme: themeSet ?? undefined,
            wordlists,
            minScore: minScore ?? undefined,
            anyScoreUpTo: anyScoreUpTo ?? undefined,
          },
          verdictsEpoch,
        ])
      : null;

  useEffect(() => {
    if (question === null) return undefined;
    let outdated = false;
    const take = (line) => {
      if (!outdated) setAnswer({ question, docEpoch, line });
    };
    const wait = setTimeout(
      () => {
        askedRef.current = true;
        api.nextStep(JSON.parse(question)[0]).then(take, () => take(null));
      },
      askedRef.current ? NEXT_STEP_WAIT_MS : 0
    );
    return () => {
      outdated = true;
      clearTimeout(wait);
    };
  }, [question, docEpoch]);

  const ofThisDocument = answer?.docEpoch === docEpoch;
  return {
    line: ofThisDocument ? answer.line : null,
    current: ofThisDocument && question !== null && answer.question === question,
  };
}

export default useNextStep;
