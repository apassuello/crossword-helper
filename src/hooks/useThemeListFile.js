import { useCallback, useEffect, useReducer, useRef } from 'react';
import { api } from '../api/client';
import storage from '../lib/storage';

const WRITE_DELAY_MS = 1000;

/**
 * The set compared by value without its `list`, `'null'` for no set: storing the name the route answers asks for no
 * write and makes no unsaved change.
 */
export const setKeyOf = (themeSet) => {
  if (!themeSet) return 'null';
  const { list: _list, ...words } = themeSet;
  return JSON.stringify(words);
};

const hasFile = (themeSet) => Boolean(themeSet && (themeSet.entries?.length > 0 || themeSet.list));

/**
 * Keeps the theme list file at the open grid's set (Decisions 1, 2 and 6, theme list file design): it is written
 * about a second after the set or the document changes, or after a replaced document's write landed in the same file,
 * and the name the route answers is kept as the set's `list`.
 *
 * `held` is a run that holds the editing: the write waits for its end. `docEpoch` tells one document from the
 * next, and not `docId`, which a save under a new name changes too.
 *
 * Returns `setKey`, the set by value without `list`, and `writeNow()`: null for a grid with no list to write, else
 * a promise of the list's name once the set as it is has been written, which rejects when the write fails.
 */
export function useThemeListFile({ size, themeSet, setThemeSet, docId, docEpoch, held }) {
  const setKey = setKeyOf(themeSet);
  const wanted = hasFile(themeSet);
  const nowRef = useRef(null);
  nowRef.current = { size, themeSet, docId, docEpoch, setKey };
  const lastWriteRef = useRef({ docEpoch: null, settled: null });
  const [overwrites, noteOverwritten] = useReducer((n) => n + 1, 0);

  const writeNow = useCallback(() => {
    const asked = nowRef.current;
    if (!hasFile(asked.themeSet)) return null;
    const write = async () => {
      const own = (await storage.list()).find((entry) => entry.id === asked.docId);
      const { list } = await api.writeThemeList({
        size: asked.size,
        theme: asked.themeSet,
        saveName: own ? own.name : null,
      });
      const now = nowRef.current;
      if (now.docEpoch !== asked.docEpoch) {
        // A replaced document's write landed in the open grid's file (the same save opened again, or one title).
        if (now.themeSet?.list === list) noteOverwritten();
      } else if (now.setKey === asked.setKey) {
        setThemeSet((prev) => (prev && prev.list !== list ? { ...prev, list } : prev));
      }
      return list;
    };
    // One document's writes go one after the other, or an older set could land last. Another document's do not wait.
    const last = lastWriteRef.current;
    const answer = last.docEpoch === asked.docEpoch ? last.settled.then(write) : write();
    lastWriteRef.current = { docEpoch: asked.docEpoch, settled: answer.catch(() => {}) };
    return answer;
  }, [setThemeSet]);

  useEffect(() => {
    if (held || !wanted) return undefined;
    const timer = setTimeout(() => {
      writeNow()?.catch((error) => console.error('Writing the theme list failed:', error));
    }, WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [held, wanted, setKey, docEpoch, overwrites, writeNow]);

  return { setKey, writeNow };
}
