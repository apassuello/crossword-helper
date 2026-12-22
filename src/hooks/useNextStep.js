/**
 * useNextStep: the line that names the next step of the construction, read from the CLI while the
 * assistant's panel is open (docs/superpowers/plans/2026-12-22-assistant-five-pieces.md, section A).
 *
 * It is asked for at once when the panel opens, and again half a second after the last change of what
 * it depends on. A line stays until the one that replaces it is in, with `current` false meanwhile, so
 * that nobody is asked about a step that is past. A line that cannot be read is no line, and no error.
 */

import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';

export const NEXT_STEP_WAIT_MS = 500;

/**
 * @param {{grid: object[][]|null, themeSet: object|null, wordlists: string[], minScore?: number|null,
 *   anyScoreUpTo?: number|null, enabled?: boolean}} params nothing is asked while `enabled` is false
 * @returns {{line: {step: string, text: string, note: string|null}|null, current: boolean}}
 */
export function useNextStep({ grid, themeSet, wordlists, minScore = null, anyScoreUpTo = null, enabled = true }) {
  const [answer, setAnswer] = useState(null); // { question, line } | null
  const askedRef = useRef(false);

  const question =
    enabled && grid
      ? JSON.stringify({
          grid: toCliStrings(grid),
          size: grid.length,
          theme: themeSet ?? undefined,
          wordlists,
          minScore: minScore ?? undefined,
          anyScoreUpTo: anyScoreUpTo ?? undefined,
        })
      : null;

  useEffect(() => {
    if (question === null) return undefined;
    let outdated = false;
    const take = (line) => {
      if (!outdated) setAnswer({ question, line });
    };
    const wait = setTimeout(
      () => {
        askedRef.current = true;
        api.nextStep(JSON.parse(question)).then(take, () => take(null));
      },
      askedRef.current ? NEXT_STEP_WAIT_MS : 0
    );
    return () => {
      outdated = true;
      clearTimeout(wait);
    };
  }, [question]);

  return { line: answer?.line ?? null, current: question !== null && answer?.question === question };
}

export default useNextStep;
