/**
 * useThemePlaced: the entries of the theme set that are on the grid, for the rows of the Theme panel
 * (`crossword theme placed`; plan of 2026-12-25, theme-row-on-the-grid).
 *
 * It is asked for `waitMs` after the panel opens and after the last change of a square, the size, an
 * entry's text or the document. An answer stays until a newer one is in; a failure is no answer and no error.
 */
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { toCliStrings } from '../api/gridCodec';

const NONE = new Set();

/**
 * @returns {Set<string>} the entries as typed, not their indexes: those move when a row is removed, before
 *   the next answer is in
 */
export function useThemePlaced({ grid, gridSize, entries, docEpoch, enabled, waitMs }) {
  const [answer, setAnswer] = useState(null); // { docEpoch, texts } | null

  const question =
    enabled && grid && entries.length > 0
      ? JSON.stringify({
          grid: toCliStrings(grid),
          size: gridSize,
          theme: { entries: entries.map(({ text }) => ({ text })) },
        })
      : null;

  useEffect(() => {
    if (question === null) return undefined;
    const asked = JSON.parse(question);
    let outdated = false;
    const take = (next) => {
      if (!outdated) setAnswer(next);
    };
    const wait = setTimeout(() => {
      api
        .themePlaced(asked)
        .then(({ on_grid: indexes }) =>
          take({ docEpoch, texts: new Set(indexes.map((index) => asked.theme.entries[index].text)) })
        )
        .catch(() => take(null));
    }, waitMs);
    return () => {
      outdated = true;
      clearTimeout(wait);
    };
  }, [question, docEpoch, waitMs]);

  return answer && answer.docEpoch === docEpoch ? answer.texts : NONE;
}

export default useThemePlaced;
