/**
 * Tests for the pure grid writers (novice-readiness spec 0.2.6 §3.7 (S5), §2.3).
 * Common rule: a written cell is a NEW object with isAutofilled:false and
 * isBlocked:false (same letter included); an unwritten cell is the input's own
 * object; inputs are never mutated; no write returns the input grid itself.
 */
import { describe, it, expect } from 'vitest';
import { fromCliStrings, makeCell, toCliStrings } from '../../api/gridCodec';
import {
  writeLetter,
  writeToggleBlack,
  writeBlackSquares,
  writeOpenSquares,
  writeTriedSquares,
  writeToggleThemeLock,
  themeWordAt,
  writeToggleThemeWord,
  writePatternWord,
  writeAppliedTheme,
  countAppliedThemeCells,
  writeImportedGrid,
  writeCleanedGrid,
  canToggleBlack,
  gridHasContent,
  documentHasContent,
  applyVerifyErrors,
  planClean,
  clearAllErrors,
  themeSetOf,
  addThemeLines,
  removeThemeEntry,
  setThemeEntryAside,
  bringThemeEntryBack,
  withMarkedThemeWord,
  toggleThemeRevealer,
  toggleThemeCentre,
  toggleThemeMust,
  setThemeTitle,
  themeFileIsJson,
  themeFileLines,
  addThemeEntries,
  removeAllThemeEntries,
  putThemeEntriesBack,
} from '../gridEdits';

const cell = (over = {}) => ({ ...makeCell(), ...over });
const mk = (size, over = {}) =>
  Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => cell(over[`${r},${c}`] || {}))
  );
// Freeze the grid and every cell: a mutating helper throws (ESM strict mode).
const freeze = (g) => {
  g.forEach((row) => {
    row.forEach((x) => Object.freeze(x));
    Object.freeze(row);
  });
  return Object.freeze(g);
};
const flags = (x) => ({ letter: x.letter, a: x.isAutofilled, b: x.isBlocked });

describe('writeLetter', () => {
  it('writes an uppercased letter into an empty cell', () => {
    const g = freeze(mk(3));
    const out = writeLetter(g, 0, 0, 'a');
    expect(flags(out[0][0])).toEqual({ letter: 'A', a: false, b: false });
    expect(out[0][0]).not.toBe(g[0][0]);
  });

  it('same letter on an autofilled cell still clears isAutofilled', () => {
    const g = freeze(mk(3, { '0,0': { letter: 'B', isAutofilled: true } }));
    const out = writeLetter(g, 0, 0, 'B');
    expect(flags(out[0][0])).toEqual({ letter: 'B', a: false, b: false });
    expect(out[0][0]).not.toBe(g[0][0]);
  });

  it('clears red on the edited cell only', () => {
    const g = freeze(
      mk(3, {
        '0,0': { letter: 'B', isAutofilled: true, isBlocked: true },
        '0,1': { isBlocked: true },
      })
    );
    const out = writeLetter(g, 0, 0, 'C');
    expect(flags(out[0][0])).toEqual({ letter: 'C', a: false, b: false });
    expect(out[0][1]).toBe(g[0][1]);
    expect(out[0][1].isBlocked).toBe(true);
    expect(out).not.toBe(g);
  });

  it('erasing (empty letter) is a user write too', () => {
    const g = freeze(mk(3, { '0,0': { letter: 'B', isAutofilled: true } }));
    const out = writeLetter(g, 0, 0, '');
    expect(flags(out[0][0])).toEqual({ letter: '', a: false, b: false });
  });

  it('a black cell is not written: returns the input grid', () => {
    const g = freeze(mk(3, { '0,0': { isBlack: true } }));
    expect(writeLetter(g, 0, 0, 'A')).toBe(g);
  });
});

describe('writeToggleBlack', () => {
  it('with symmetry writes the cell and its partner, both new, flags cleared', () => {
    const g5 = freeze(
      mk(5, {
        '0,1': { letter: 'A', isAutofilled: true, isBlocked: true },
        '4,3': { letter: 'B', isAutofilled: true },
      })
    );
    const out = writeToggleBlack(g5, 0, 1, true);
    for (const [r, c] of [[0, 1], [4, 3]]) {
      expect(out[r][c]).not.toBe(g5[r][c]);
      expect(out[r][c]).toMatchObject({
        isBlack: true,
        letter: '',
        isAutofilled: false,
        isBlocked: false,
      });
    }
    expect(out[2][2]).toBe(g5[2][2]);
  });

  it('without symmetry the partner keeps its object', () => {
    const g5 = freeze(mk(5, { '4,3': { letter: 'B', isAutofilled: true } }));
    const out = writeToggleBlack(g5, 0, 1, false);
    expect(out[4][3]).toBe(g5[4][3]);
    expect(out[0][1].isBlack).toBe(true);
  });

  it('un-blacking writes isBlack false, keeps the empty letter, with the partner', () => {
    const g5 = freeze(
      mk(5, { '0,1': { isBlack: true }, '4,3': { isBlack: true } })
    );
    const out = writeToggleBlack(g5, 0, 1, true);
    expect(out[0][1]).toMatchObject({ isBlack: false, letter: '', isAutofilled: false });
    expect(out[4][3]).toMatchObject({ isBlack: false, letter: '', isAutofilled: false });
  });

  it('the centre cell is its own partner and still toggles', () => {
    // Centre cell is its own partner: toggling twice must not throw or lose structure.
    const g5 = freeze(mk(5));
    const out = writeToggleBlack(g5, 2, 2, true);
    expect(out[2][2].isBlack).toBe(true);
  });
});

describe('writeToggleThemeLock', () => {
  it('flips only isThemeLocked, clears the flags, leaves every other cell', () => {
    const g = freeze(
      mk(3, { '0,0': { letter: 'A', isAutofilled: true, isBlocked: true } })
    );
    const out = writeToggleThemeLock(g, 0, 0);
    expect(out[0][0]).not.toBe(g[0][0]);
    expect(out[0][0]).toMatchObject({
      letter: 'A',
      isThemeLocked: true,
      isAutofilled: false,
      isBlocked: false,
    });
    out.forEach((row, r) =>
      row.forEach((x, c) => {
        if (r !== 0 || c !== 0) expect(x).toBe(g[r][c]);
      })
    );
  });

  it('a black cell is not written: returns the input grid', () => {
    const g = freeze(mk(3, { '1,1': { isBlack: true } }));
    expect(writeToggleThemeLock(g, 1, 1)).toBe(g);
  });
});

// A grid from rows of text: '#' black, '.' empty, 'a' a letter, 'A' a locked letter, '*' locked and empty.
const fromRows = (rows) =>
  freeze(
    rows.map((row) =>
      [...row].map((ch) => {
        if (ch === '#') return cell({ isBlack: true });
        if (ch === '.') return cell();
        if (ch === '*') return cell({ isThemeLocked: true });
        return cell({ letter: ch.toUpperCase(), isThemeLocked: ch !== ch.toLowerCase() });
      })
    )
  );
const toRows = (g) =>
  g.map((row) =>
    row
      .map((x) => {
        if (x.isBlack) return '#';
        if (!x.letter) return x.isThemeLocked ? '*' : '.';
        return x.isThemeLocked ? x.letter : x.letter.toLowerCase();
      })
      .join('')
  );

describe('themeWordAt', () => {
  const at = (rows, r, c, dir) => {
    const { status, word } = themeWordAt(fromRows(rows), r, c, dir);
    return [status, word];
  };

  it('reads the word through the square in the given direction', () => {
    const rows = ['cat#', 'o...', 'd...', '....'];
    expect(at(rows, 0, 1, 'across')).toEqual(['open', 'CAT']);
    expect(at(rows, 0, 0, 'down')).toEqual(['unfinished', '']);
  });

  it('a black square has no word', () => {
    expect(at(['cat#', '....', '....', '....'], 0, 3, 'across')).toEqual(['none', '']);
  });

  it('two letters are too short, also when both are locked', () => {
    expect(at(['at#.', '....', '....', '....'], 0, 0, 'across')).toEqual(['short', '']);
    expect(at(['AT#.', '....', '....', '....'], 0, 0, 'across')).toEqual(['short', '']);
  });

  it('partly locked is not marked; fully locked is', () => {
    expect(at(['CAt#', '....', '....', '....'], 0, 0, 'across')).toEqual(['open', 'CAT']);
    expect(at(['CAT#', '....', '....', '....'], 0, 0, 'across')).toEqual(['marked', 'CAT']);
  });

  it('fully locked with an empty square is marked, so it can be unmarked', () => {
    expect(at(['C*T#', '....', '....', '....'], 0, 0, 'across')[0]).toBe('marked');
  });
});

describe('writeToggleThemeWord', () => {
  it('locks the squares that are not locked yet and leaves every other square', () => {
    const g = fromRows(['cAt#', 'o...', 'd...', '....']);
    const out = writeToggleThemeWord(g, 0, 2, 'across');
    expect(toRows(out)).toEqual(['CAT#', 'o...', 'd...', '....']);
    expect(out[0][1]).toBe(g[0][1]);
    expect(out[1][0]).toBe(g[1][0]);
  });

  it('a square it locks is the user\'s: the autofill and red flags are cleared', () => {
    const g = freeze(
      mk(3, {
        '0,0': { letter: 'C', isAutofilled: true, isBlocked: true },
        '0,1': { letter: 'A' },
        '0,2': { letter: 'T' },
      })
    );
    expect(flags(writeToggleThemeWord(g, 0, 0, 'across')[0][0])).toEqual({ letter: 'C', a: false, b: false });
  });

  it('unlocks a marked word and keeps its letters', () => {
    const g = fromRows(['CAT#', 'o...', 'd...', '....']);
    expect(toRows(writeToggleThemeWord(g, 0, 1, 'across'))).toEqual(['cat#', 'o...', 'd...', '....']);
  });

  it('keeps the lock on a square of a marked word that crosses', () => {
    const g = fromRows(['CAT#', 'O...', 'D...', '#...']);
    expect(toRows(writeToggleThemeWord(g, 0, 1, 'across'))).toEqual(['Cat#', 'O...', 'D...', '#...']);
    expect(toRows(writeToggleThemeWord(g, 1, 0, 'down'))).toEqual(['CAT#', 'o...', 'd...', '#...']);
  });

  it('a crossing that is locked in part, or of two letters, holds nothing', () => {
    expect(toRows(writeToggleThemeWord(fromRows(['CAT#', 'O...', 'd...', '#...']), 0, 1, 'across'))[0]).toBe('cat#');
    expect(toRows(writeToggleThemeWord(fromRows(['CAT#', 'O...', '#...', '....']), 0, 1, 'across'))[0]).toBe('cat#');
  });

  it('answers the input grid when there is nothing to write', () => {
    const rows = ['ca.#', 'at#.', '....', '....'];
    const g = fromRows(rows);
    expect(writeToggleThemeWord(g, 0, 0, 'across')).toBe(g); // unfinished
    expect(writeToggleThemeWord(g, 1, 0, 'across')).toBe(g); // too short
    expect(writeToggleThemeWord(g, 0, 3, 'across')).toBe(g); // black
    const block = fromRows(['CAT', 'ODE', 'DEN']);
    expect(writeToggleThemeWord(block, 0, 0, 'across')).toBe(block); // every square is held by a crossing
  });
});

describe('writePatternWord', () => {
  const g4 = () =>
    freeze(
      mk(4, {
        '0,1': { letter: 'A', isAutofilled: true },
        '0,2': { letter: 'X', isAutofilled: true, isBlocked: true },
      })
    );

  it('writes each letter along the direction as user writes, without mutating', () => {
    const g = g4();
    const out = writePatternWord(g, { row: 0, col: 0, direction: 'across' }, 'CAT');
    expect([0, 1, 2].map((c) => flags(out[0][c]))).toEqual([
      { letter: 'C', a: false, b: false },
      { letter: 'A', a: false, b: false },
      { letter: 'T', a: false, b: false },
    ]);
    [0, 1, 2].forEach((c) => expect(out[0][c]).not.toBe(g[0][c]));
    expect(out[0][3]).toBe(g[0][3]);
    expect(g[0][1].isAutofilled).toBe(true);
    expect(g[0][2].letter).toBe('X');
  });

  it('writes down a column', () => {
    const g = g4();
    const out = writePatternWord(g, { row: 1, col: 3, direction: 'down' }, 'AB');
    expect(out[1][3].letter).toBe('A');
    expect(out[2][3].letter).toBe('B');
    expect(out[3][3]).toBe(g[3][3]);
  });

  it('clips at the grid edge: writes (0,2) and (0,3) only', () => {
    const g = g4();
    const out = writePatternWord(g, { row: 0, col: 2, direction: 'across' }, 'CAT');
    expect(out[0][2].letter).toBe('C');
    expect(out[0][3].letter).toBe('A');
    expect(out[0][0]).toBe(g[0][0]);
    expect(out[0][1]).toBe(g[0][1]);
    expect(out[1][2]).toBe(g[1][2]);
  });
});

// novice-readiness spec 0.2.7 §3.5 (#62, G6): the normative table, row 0 of a 5x5.
// `.` empty, `#` black, `X*` theme-locked holding X, any other letter a user letter.
describe('writePatternWord protects cells (§3.5 #62, G6)', () => {
  const parse = (text) => {
    const over = {};
    const re = /#|[A-Z]\*|[A-Z]|\./g;
    let m;
    let c = 0;
    while ((m = re.exec(text))) {
      const t = m[0];
      if (t === '#') over[`0,${c}`] = { isBlack: true };
      else if (t.endsWith('*')) over[`0,${c}`] = { letter: t[0], isThemeLocked: true };
      else if (t !== '.') over[`0,${c}`] = { letter: t };
      c += 1;
    }
    return over;
  };
  // Render row 0 back to the table's notation. A black cell that holds a letter shows
  // it (`#T`), so a write into a black square cannot hide behind the `#`.
  const show = (g) =>
    g[0]
      .map((x) =>
        x.isBlack
          ? '#' + x.letter
          : (x.letter || '.') + (x.isThemeLocked ? '*' : '')
      )
      .join('');
  const across = (row, col) => ({ row, col, direction: 'across' });

  it.each([
    [0, 'CAT', '.....', 'CAT..'],
    [0, 'CAT', '..#..', 'CA#..'],
    // A word longer than the slot: the walk must END at the black square, not skip it.
    [0, 'CATER', '..#..', 'CA#..'],
    [0, 'CAT', '.X*..', 'CX*T..'],
    [3, 'CAT', '.....', '...CA'],
    [0, 'CAT', 'Z....', 'CAT..'],
  ])('start col %i, %s: %s -> %s', (col, word, before, after) => {
    const g = freeze(mk(5, parse(before)));
    expect(show(writePatternWord(g, across(0, col), word))).toBe(after);
  });

  it('a first-cell black square writes nothing and returns the input grid itself', () => {
    const g = freeze(mk(5, parse('#....')));
    const out = writePatternWord(g, across(0, 0), 'CAT');
    expect(out).toBe(g);
    expect(show(out)).toBe('#....');
  });

  it('a theme-locked cell is skipped (kept as the same object) and the walk continues past it', () => {
    const g = freeze(mk(5, parse('.X*..')));
    const out = writePatternWord(g, across(0, 0), 'CAT');
    expect(out[0][1]).toBe(g[0][1]);
    expect(out[0][2].letter).toBe('T');
    expect(out[0][0].letter).toBe('C');
  });

  it('an autofilled same-letter cell is rewritten as a new object with isAutofilled false', () => {
    const g = freeze(mk(5, { '0,0': { letter: 'C', isAutofilled: true } }));
    const out = writePatternWord(g, across(0, 0), 'CAT');
    expect(show(out)).toBe('CAT..');
    expect(out[0][0]).not.toBe(g[0][0]);
    expect(out[0][0].isAutofilled).toBe(false);
  });

  it('down: stops at the black square in column 0', () => {
    const g = freeze(
      mk(5, { '0,0': {}, '2,0': { isBlack: true } })
    );
    const out = writePatternWord(g, { row: 0, col: 0, direction: 'down' }, 'CATER');
    expect(out.map((r) => (r[0].isBlack ? '#' : r[0].letter || '.') + (r[0].isBlack ? r[0].letter : ''))).toEqual([
      'C', 'A', '#', '.', '.',
    ]);
  });

  it('down: skips a theme-locked cell and writes past it', () => {
    const g = freeze(mk(5, { '1,0': { letter: 'X', isThemeLocked: true } }));
    const out = writePatternWord(g, { row: 0, col: 0, direction: 'down' }, 'CAT');
    expect(out.map((r) => r[0].letter)).toEqual(['C', 'X', 'T', '', '']);
  });

  it('G6: the input grid deep-equals its pre-call snapshot, isAutofilled included', () => {
    const g = freeze(
      mk(5, {
        '0,0': { letter: 'C', isAutofilled: true },
        '0,1': { letter: 'X', isThemeLocked: true, isAutofilled: true },
        '0,3': { isBlack: true },
      })
    );
    const snapshot = JSON.parse(JSON.stringify(g));
    const out = writePatternWord(g, across(0, 0), 'CAT');
    expect(out).not.toBe(g);
    expect(JSON.parse(JSON.stringify(g))).toEqual(snapshot);
    expect(g[0][0].isAutofilled).toBe(true);
  });
});

describe('writeAppliedTheme', () => {
  it('a newly theme-locked cell is written and loses autofill', () => {
    const prev = freeze(mk(3, { '0,0': { letter: 'A', isAutofilled: true } }));
    const upd = freeze(
      mk(3, { '0,0': { letter: 'A', isThemeLocked: true, isAutofilled: true } })
    );
    const out = writeAppliedTheme(prev, upd, prev);
    expect(out[0][0]).not.toBe(prev[0][0]);
    expect(out[0][0]).toMatchObject({
      isThemeLocked: true,
      isAutofilled: false,
      isBlocked: false,
    });
  });

  it('a blacked cell given as a bare {letter, isBlack} is made canonical', () => {
    const prev = freeze(mk(3, { '1,1': { letter: 'Z', isAutofilled: true } }));
    const upd = mk(3);
    upd[1][1] = { letter: '', isBlack: true };
    freeze(upd);
    const out = writeAppliedTheme(prev, upd, prev);
    expect(out[1][1]).toEqual({ ...makeCell(), isBlack: true });
  });

  it('an unchanged cell stays prev\'s object and keeps isAutofilled', () => {
    const prev = freeze(
      mk(3, { '2,2': { letter: 'Q', isAutofilled: true }, '0,0': { letter: 'A' } })
    );
    const upd = freeze(
      mk(3, {
        '2,2': { letter: 'Q', isAutofilled: false },
        '0,0': { letter: 'A', isThemeLocked: true },
      })
    );
    const out = writeAppliedTheme(prev, upd, prev);
    expect(out[2][2]).toBe(prev[2][2]);
    expect(out[2][2].isAutofilled).toBe(true);
    expect(out[0][0]).not.toBe(prev[0][0]);
  });
});

// novice-readiness spec 0.2.8 §3.8 (F4, F1b, PD-6-G12): the merge is against the grid
// the request was built from, not the live grid.
describe('writeAppliedTheme against the sent grid', () => {
  const placed = { '0,0': { letter: 'C', isThemeLocked: true }, '0,1': { letter: 'A', isThemeLocked: true } };

  it('keeps a letter typed after the request was sent (F4)', () => {
    const sent = freeze(mk(5));
    const reply = freeze(mk(5, placed));
    const live = freeze(mk(5, { '2,2': { letter: 'Q' } }));
    const out = writeAppliedTheme(live, reply, sent);
    expect(out[2][2].letter).toBe('Q');
    expect(out[0][0]).toMatchObject({ letter: 'C', isThemeLocked: true });
    expect(out[0][1]).toMatchObject({ letter: 'A', isThemeLocked: true });
  });

  it('keeps a black square toggled after the request was sent', () => {
    const sent = freeze(mk(5));
    const reply = freeze(mk(5, placed));
    const live = freeze(mk(5, { '4,4': { isBlack: true } }));
    const out = writeAppliedTheme(live, reply, sent);
    expect(out[4][4].isBlack).toBe(true);
  });

  it("keeps the user's edit inside the reply's own cell (chained Apply All)", () => {
    const sent = freeze(mk(5, { '0,0': { letter: 'C', isThemeLocked: true } }));
    const reply = freeze(
      mk(5, { '0,0': { letter: 'C', isThemeLocked: true }, '1,0': { letter: 'A', isThemeLocked: true } })
    );
    // the user overwrote (1,0) with X while word 1 was being applied
    const live = freeze(
      mk(5, { '0,0': { letter: 'C', isThemeLocked: true }, '1,0': { letter: 'X' } })
    );
    const out = writeAppliedTheme(live, reply, sent);
    expect(out[1][0].letter).toBe('X');
    expect(out[1][0]).toBe(live[1][0]);
  });

  it('does not throw and returns the live grid when sizes differ (F1b)', () => {
    const reply = freeze(mk(3, { '0,0': { letter: 'A', isThemeLocked: true } }));
    const sent = freeze(mk(3));
    const live = freeze(mk(5));
    let out;
    expect(() => {
      out = writeAppliedTheme(live, reply, sent);
    }).not.toThrow();
    expect(out).toBe(live);
    const bigLive = freeze(mk(7));
    expect(writeAppliedTheme(bigLive, mk(5), mk(5))).toBe(bigLive);
  });
});

// novice-readiness spec 0.2.24 §3.8 (#104): the listed cells writeAppliedTheme would write.
describe('countAppliedThemeCells', () => {
  const blacks = { '0,4': { isBlack: true }, '4,0': { isBlack: true } };
  const listed = [[0, 4], [4, 0]];

  it('counts each listed cell the merge writes', () => {
    expect(countAppliedThemeCells(mk(5), mk(5, blacks), mk(5), listed)).toBe(2);
  });

  it('leaves out a listed cell the user changed after the send, as the merge does', () => {
    const live = freeze(mk(5, { '4,0': { letter: 'Q' } }));
    const reply = freeze(mk(5, blacks));
    const sent = freeze(mk(5));
    expect(countAppliedThemeCells(live, reply, sent, listed)).toBe(1);
    expect(writeAppliedTheme(live, reply, sent)[4][0].letter).toBe('Q');
  });

  it('leaves out a listed cell where the reply equals the sent grid', () => {
    const already = mk(5, { '0,4': { isBlack: true } });
    expect(countAppliedThemeCells(already, mk(5, blacks), already, listed)).toBe(1);
  });

  it('counts 0 when sizes differ or a listed cell is out of range, and never throws', () => {
    expect(countAppliedThemeCells(mk(7), mk(5, blacks), mk(5), listed)).toBe(0);
    expect(countAppliedThemeCells(mk(5), mk(5), mk(5), [[9, 9]])).toBe(0);
  });
});

describe('writeImportedGrid', () => {
  it('every imported letter counts as typed; canonical fields filled', () => {
    const src = freeze([[{ letter: 'A', isAutofilled: true, isBlocked: true }]]);
    const out = writeImportedGrid(src);
    expect(out[0][0]).toMatchObject({
      letter: 'A',
      isAutofilled: false,
      isThemeLocked: false,
      isBlocked: false,
    });
    expect(out[0][0]).not.toBe(src[0][0]);
  });
});

// novice-readiness spec 0.2.27 §3.5 (G5, S1, #79): Clean writes only the planned blanks, and
// clears the red marks on every run that lost a letter.
describe('writeCleanedGrid', () => {
  it('blanks only the listed cells and unflags the runs through them; other cells keep their object', () => {
    const prev = freeze(
      mk(3, {
        '0,0': { letter: 'C', isError: true },
        '0,1': { letter: 'A', isAutofilled: true, isBlocked: true, isError: true },
        '0,2': { letter: 'T', isAutofilled: true, isBlocked: true, isError: true },
        '1,1': { letter: 'R', isError: true },
      })
    );
    const cleaned = mk(3, { '0,0': { letter: 'C' } });
    const out = writeCleanedGrid(prev, cleaned, [[0, 2]]);
    expect(out[0][2]).toMatchObject({
      letter: '',
      isError: false,
      isAutofilled: false,
      isBlocked: false,
    });
    expect(out[0][2]).not.toBe(prev[0][2]);
    // (0,0) and (0,1) share row 0's across run with the blank, so their red marks clear (#79),
    // letters and provenance kept. (1,1) is on neither run through (0,2) and is untouched.
    expect(out[0][0]).toMatchObject({ letter: 'C', isError: false });
    expect(out[0][1]).toMatchObject({ letter: 'A', isError: false, isAutofilled: true, isBlocked: true });
    for (const [r, c] of [[1, 1], [2, 2]]) {
      expect(out[r][c]).toBe(prev[r][c]);
    }
    expect(out[1][1].isError).toBe(true);
  });

  it('a black square ends the run: flags past it stay (#79)', () => {
    const prev = freeze(
      mk(3, {
        '0,0': { letter: 'A', isError: true },
        '0,1': { isBlack: true },
        '0,2': { letter: 'B', isError: true },
        '2,0': { letter: 'C', isError: true },
        '1,0': { isBlack: true },
      })
    );
    const out = writeCleanedGrid(prev, mk(3), [[0, 0]]);
    expect(out[0][0]).toMatchObject({ letter: '', isError: false });
    expect(out[0][2]).toBe(prev[0][2]);
    expect(out[2][0]).toBe(prev[2][0]);
  });

  it('no blanks returns the same grid', () => {
    const prev = freeze(mk(2, { '0,0': { letter: 'A', isError: true } }));
    expect(writeCleanedGrid(prev, mk(2), [])).toBe(prev);
  });

  it('isBlack never changes: the response isBlack is not applied', () => {
    const prev = freeze(mk(3, { '1,1': { letter: 'Z' } }));
    const cleaned = mk(3, { '1,1': { isBlack: true }, '0,0': { isBlack: true } });
    const out = writeCleanedGrid(prev, cleaned, [[1, 1]]);
    expect(out[1][1]).toMatchObject({ letter: '', isBlack: false });
    expect(out[0][0]).toBe(prev[0][0]);
    expect(out[0][0].isBlack).toBe(false);
  });
});

describe('applyVerifyErrors', () => {
  it('changes only isError, by key; the input is unchanged', () => {
    const prev = freeze(
      mk(2, {
        '0,0': { isError: true },
        '1,1': { letter: 'Q' },
      })
    );
    const out = applyVerifyErrors(prev, new Set(['0,1']));
    expect(out[0][0].isError).toBe(false);
    expect(out[0][1].isError).toBe(true);
    expect(out[1][1].letter).toBe('Q');
    expect(prev[0][0].isError).toBe(true);
    expect(prev[0][1].isError).toBe(false);
    expect(out).not.toBe(prev);
  });
});

describe('clearAllErrors', () => {
  it('sets isError false everywhere and touches no letter', () => {
    const prev = freeze(
      mk(2, { '0,0': { letter: 'A', isError: true }, '1,1': { letter: 'B', isError: true } })
    );
    const out = clearAllErrors(prev);
    expect(out.flat().every((x) => x.isError === false)).toBe(true);
    expect(out[0][0].letter).toBe('A');
    expect(out[1][1].letter).toBe('B');
    expect(prev[0][0].isError).toBe(true);
  });
});

// novice-readiness spec 0.2.7 §3.5 (G5, S1): which letters Clean may blank.
describe('planClean', () => {
  const sent = [['C', 'A', 'T'], ['', '', ''], ['', '', '']];
  const cleaned = [['C', '', ''], ['', '', ''], ['', '', '']];
  const TL = { isThemeLocked: true };
  const row0 = (over = {}) =>
    mk(3, {
      '0,0': { letter: 'C', ...(over['0,0'] || {}) },
      '0,1': { letter: 'A', ...(over['0,1'] || {}) },
      '0,2': { letter: 'T', ...(over['0,2'] || {}) },
    });

  it('no locks: both removed letters', () => {
    expect(planClean(row0(), sent, cleaned).blanks).toEqual([[0, 1], [0, 2]]);
  });

  it('a theme-locked cell is never in blanks', () => {
    expect(planClean(row0({ '0,1': TL }), sent, cleaned).blanks).toEqual([[0, 2]]);
  });

  it('every removed cell locked: no blanks', () => {
    expect(planClean(row0({ '0,1': TL, '0,2': TL }), sent, cleaned).blanks).toEqual([]);
  });

  it('a letter typed after the request (Q) is not blanked', () => {
    expect(planClean(row0({ '0,1': { letter: 'Q' } }), sent, cleaned).blanks).toEqual([[0, 2]]);
  });

  it('a letter the server kept is not blanked', () => {
    const keeps = [['C', 'A', ''], ['', '', ''], ['', '', '']];
    expect(planClean(row0(), sent, keeps).blanks).toEqual([[0, 2]]);
  });

  it('a cell that was empty when sent is not blanked', () => {
    const sentGap = [['C', '', 'T'], ['', '', ''], ['', '', '']];
    expect(planClean(row0(), sentGap, cleaned).blanks).toEqual([[0, 2]]);
  });

  it('a cell black now is not blanked', () => {
    expect(planClean(row0({ '0,1': { isBlack: true } }), sent, cleaned).blanks).toEqual([[0, 2]]);
  });
});

// novice-readiness spec 0.2.7 §3.3 (G7): the shared black-square guard.
describe('canToggleBlack', () => {
  const TL = { isThemeLocked: true };
  const lockedAt = (...coords) =>
    mk(5, Object.fromEntries(coords.map(([r, c]) => [`${r},${c}`, TL])));

  it.each([
    ['no locks, symmetry on', [], 1, 1, true, true],
    ['selected cell locked, symmetry on', [[1, 1]], 1, 1, true, false],
    ['selected cell locked, symmetry off', [[1, 1]], 1, 1, false, false],
    ['partner locked, symmetry on', [[3, 3]], 1, 1, true, false],
    ['partner locked, symmetry off', [[3, 3]], 1, 1, false, true],
    ['centre cell locked (its own partner), symmetry on', [[2, 2]], 2, 2, true, false],
    ['unrelated cell locked, symmetry on', [[0, 0]], 1, 1, true, true],
  ])('%s', (_label, locks, r, c, sym, expected) => {
    expect(canToggleBlack(lockedAt(...locks), r, c, sym)).toBe(expected);
  });

  it('is false out of range', () => {
    expect(canToggleBlack(mk(5), 5, 0, true)).toBe(false);
    expect(canToggleBlack(mk(5), 0, -1, false)).toBe(false);
  });
});

// #206: opening the black square at the end of a marked theme word would make the word longer.
describe('canToggleBlack on a black square where a marked theme word ends', () => {
  const marked = (lines, locks) => {
    const grid = fromCliStrings(lines.map((line) => [...line]));
    for (const [r, c] of locks) grid[r][c].isThemeLocked = true;
    return grid;
  };
  const CAT_ACROSS = ['CAT#.', '.....', '.....', '.....', '.#...'];
  const CAT_LOCKS = [[0, 0], [0, 1], [0, 2]];

  it.each([
    ['after an across word', CAT_ACROSS, CAT_LOCKS, 0, 3, true, false],
    ['before an across word', ['.#CAT', '.....', '.....', '.....', '...#.'], [[0, 2], [0, 3], [0, 4]], 0, 1, true, false],
    ['below a down word', ['C....', 'A...#', 'T....', '#....', '.....'], [[0, 0], [1, 0], [2, 0]], 3, 0, true, false],
    ['above a down word', ['.....', '#....', 'C....', 'A...#', 'T....'], [[2, 0], [3, 0], [4, 0]], 1, 0, true, false],
    ['the same square, symmetry off', CAT_ACROSS, CAT_LOCKS, 0, 3, false, false],
    ['whose mirror ends the word, symmetry on', CAT_ACROSS, CAT_LOCKS, 4, 1, true, false],
    ['whose mirror ends the word, symmetry off', CAT_ACROSS, CAT_LOCKS, 4, 1, false, true],
    ['after a word marked with an empty square', ['C.T#.', '.....', '.....', '.....', '.#...'], CAT_LOCKS, 0, 3, true, false],
    ['after a word with one lock, a crossing one', CAT_ACROSS, [[0, 2]], 0, 3, true, true],
    ['after a word typed and never marked', CAT_ACROSS, [], 0, 3, true, true],
    ['under a marked word, not at its end', ['CAT..', '.#...', '.....', '...#.', '.....'], CAT_LOCKS, 1, 1, true, true],
    ['a white square whose black mirror ends the word, which turning black leaves black', ['CAT#.', '.....', '.....', '.....', '.....'], CAT_LOCKS, 4, 1, true, true],
  ])('%s', (_label, lines, locks, r, c, sym, expected) => {
    expect(canToggleBlack(marked(lines, locks), r, c, sym)).toBe(expected);
  });

  it('still lets a white square beside a marked word turn black', () => {
    expect(canToggleBlack(marked(['CAT..', '.....', '.....', '.....', '.....'], CAT_LOCKS), 0, 3, true)).toBe(true);
  });
});

// novice-readiness spec 0.2.7 §3.2 (#55): does New grid need a confirm?
describe('gridHasContent', () => {
  it('is false for a null grid', () => {
    expect(gridHasContent(null)).toBe(false);
  });

  it('is false for an all-empty white grid, even with theme-locked cells', () => {
    expect(gridHasContent(mk(3, { '1,1': { isThemeLocked: true } }))).toBe(false);
  });

  it('is true with one letter', () => {
    expect(gridHasContent(mk(3, { '2,0': { letter: 'A' } }))).toBe(true);
  });

  it('is true with one black square and no letters', () => {
    expect(gridHasContent(mk(3, { '0,2': { isBlack: true } }))).toBe(true);
  });
});

// ---- Task 6: the replacement predicate (clue-authoring spec 4.3) ----
describe('documentHasContent', () => {
  const load = () => import(/* @vite-ignore */ ['..', 'gridEdits'].join('/'));

  it('is true for a white grid with one clue', async () => {
    const { documentHasContent } = await load();
    expect(documentHasContent(mk(3), { '0,0,across': { text: 'a', answer: 'ABC' } })).toBe(true);
  });

  it('is false for a white grid with no clues', async () => {
    const { documentHasContent } = await load();
    expect(documentHasContent(mk(3), {})).toBe(false);
  });

  it('is true for a grid with one letter and no clues', async () => {
    const { documentHasContent } = await load();
    expect(documentHasContent(mk(3, { '2,0': { letter: 'A' } }), {})).toBe(true);
  });

  it('with no clue map equals gridHasContent', async () => {
    const { documentHasContent } = await load();
    expect(documentHasContent(mk(3))).toBe(gridHasContent(mk(3)));
    const lettered = mk(3, { '2,0': { letter: 'A' } });
    expect(documentHasContent(lettered)).toBe(gridHasContent(lettered));
  });
});

// ---- Milestone 1, Task 3 and Task 8: the theme set ----
// What the interface takes as a set is Decision 28 (milestone-1 spec, section 6), which replaces
// Decision 7 (section 3): a title with no entry is a set, a faulty mark makes the whole value none,
// an empty object is none.
describe('themeSetOf', () => {
  const THEME = { entries: [{ text: 'TINAFEY' }, { text: 'AMYPOEHLER' }] };

  it.each([
    ['absent', undefined],
    ['null', null],
    ['[]', []],
    ['{}', {}],
    ['{"entries": "x"}', { entries: 'x' }],
    ['{"entries": []}', { entries: [] }],
    ['{"entries": [{"text": 3}]}', { entries: [{ text: 3 }] }],
    ['{"entries": [{"text": "A"}, {"text": 3}]}', { entries: [{ text: 'A' }, { text: 3 }] }],
    ['{"title": " "}', { title: ' ' }],
    ['{"title": " ", "entries": []}', { title: ' ', entries: [] }],
    ['{"title": 3}', { title: 3 }],
    ['{"title": null}', { title: null }],
    // A faulty title beside a good entry: no lenient reading passes it.
    ['{"title": 3, "entries": [{"text": "A"}]}', { title: 3, entries: [{ text: 'A' }] }],
    // Faulty entries beside a good title.
    ['{"title": "X", "entries": "x"}', { title: 'X', entries: 'x' }],
    ['an entry with "aside": "yes"', { entries: [{ text: 'A', aside: 'yes' }] }],
    ['an entry with "centre": 1', { entries: [{ text: 'A', centre: 1 }] }],
    ['an entry with "revealer": null', { entries: [{ text: 'A', revealer: null }] }],
    [
      'one faulty mark beside a title and a good entry',
      { title: 'X', entries: [{ text: 'A' }, { text: 'B', centre: 1 }] },
    ],
  ])('a `theme` of %s is no set', (_name, value) => {
    expect(themeSetOf(value)).toBeNull();
  });

  it('a `theme` of one object per word, each with a string text, is the set', () => {
    expect(themeSetOf(THEME)).toEqual(THEME);
  });

  it.each([
    ['a title and no entries key', { title: 'X' }],
    ['a title and an empty entries', { title: 'X', entries: [] }],
    ['one entry and no title', { entries: [{ text: 'TINAFEY' }] }],
    [
      'entries with false marks',
      { entries: [{ text: 'A', centre: false, revealer: true, aside: false }] },
    ],
    ['unknown keys in the set and in an entry', { note: 1, entries: [{ text: 'A', source: 'x' }] }],
  ])('a `theme` of %s is returned as it is', (_name, value) => {
    expect(themeSetOf(value)).toBe(value);
  });
});

describe('documentHasContent with a theme set', () => {
  const THEME = { entries: [{ text: 'TINAFEY' }, { text: 'AMYPOEHLER' }] };

  it('is true for a blank grid with no clues and a valid set', () => {
    expect(documentHasContent(mk(3), {}, THEME)).toBe(true);
  });

  it.each([
    ['{}', {}],
    ['{"entries": []}', { entries: [] }],
    ['{"entries": [{"text": 3}]}', { entries: [{ text: 3 }] }],
  ])('is false for a blank grid with no clues and a `theme` of %s', (_name, value) => {
    expect(documentHasContent(mk(3), {}, value)).toBe(false);
  });

  it('is true for a blank grid with no clues and a title with no entry', () => {
    expect(documentHasContent(mk(3), {}, { title: 'X' })).toBe(true);
  });

  it('is false for a blank grid with no clues and a title that is empty once trimmed', () => {
    expect(documentHasContent(mk(3), {}, { title: ' ' })).toBe(false);
  });
});

// ---- Task 8: the pure operations on a theme set (Decisions 22, 23, 27, 30) ----
// A set is `{title?, entries: [{text, aside?, centre?, revealer?, ...}], ...}` or `null` for no set.
const deepFreeze = (v) => {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    Object.values(v).forEach(deepFreeze);
  }
  return v;
};
// A fresh deep-frozen four-entry set: the result of adding "Tina Fey\n\n  Amy Poehler  \n30 Rock\ntina fey".
const s1 = () =>
  deepFreeze({
    entries: [
      { text: 'Tina Fey' },
      { text: 'Amy Poehler' },
      { text: '30 Rock' },
      { text: 'tina fey' },
    ],
  });
const abc = (over = {}) =>
  deepFreeze({
    entries: [
      { text: 'A', ...(over[0] || {}) },
      { text: 'B', ...(over[1] || {}) },
      { text: 'C', ...(over[2] || {}) },
    ],
  });
const texts = (set) => set.entries.map((e) => e.text);

describe('addThemeLines', () => {
  it('splits on newlines, trims, drops blank lines and appends one entry per line in order', () => {
    const out = addThemeLines(null, 'Tina Fey\n\n  Amy Poehler  \n30 Rock\ntina fey\n   ');
    expect(out).toEqual({
      entries: [
        { text: 'Tina Fey' },
        { text: 'Amy Poehler' },
        { text: '30 Rock' },
        { text: 'tina fey' },
      ],
    });
  });

  it('appends after the entries already there, in order', () => {
    const out = addThemeLines(deepFreeze({ entries: [{ text: 'A' }, { text: 'B' }] }), 'C');
    expect(texts(out)).toEqual(['A', 'B', 'C']);
  });

  it('keeps an unknown key of the set and of an entry', () => {
    const start = deepFreeze({ entries: [{ text: 'A', source: 'x' }], note: 1 });
    expect(addThemeLines(start, 'B')).toEqual({
      entries: [{ text: 'A', source: 'x' }, { text: 'B' }],
      note: 1,
    });
  });

  it('with no line at all answers null, not an empty entries', () => {
    expect(addThemeLines(null, '  \n \n')).toBeNull();
  });
});

describe('setThemeEntryAside and bringThemeEntryBack (Decision 22)', () => {
  it('sets the entry at the index aside and leaves the others as they were', () => {
    const out = setThemeEntryAside(s1(), 1);
    expect(out.entries[1]).toEqual({ text: 'Amy Poehler', aside: true });
    [0, 2, 3].forEach((i) => expect(out.entries[i]).toEqual(s1().entries[i]));
  });

  it('takes the centre and revealer marks off an entry set aside', () => {
    const start = s1();
    const marked = deepFreeze({
      entries: [{ text: 'Tina Fey', centre: true, revealer: true }, ...start.entries.slice(1)],
    });
    const out = setThemeEntryAside(marked, 0);
    expect(out.entries[0]).toEqual({ text: 'Tina Fey', aside: true });
    expect(Object.keys(out.entries[0])).toEqual(['text', 'aside']);
  });

  it('writes back an unknown key of the entry set aside', () => {
    const start = deepFreeze({ entries: [{ text: 'A', source: 'x', centre: true }] });
    expect(setThemeEntryAside(start, 0).entries[0]).toEqual({
      text: 'A',
      source: 'x',
      aside: true,
    });
  });

  it('brings an entry back with no mark, in the same place', () => {
    const aside = setThemeEntryAside(s1(), 1);
    const out = bringThemeEntryBack(deepFreeze(aside), 1);
    expect(out.entries[1]).toEqual({ text: 'Amy Poehler' });
    expect(out.entries).toHaveLength(4);
    expect(texts(out)).toEqual(['Tina Fey', 'Amy Poehler', '30 Rock', 'tina fey']);
  });

  it('brings back an entry read from a file with aside, centre and revealer: no mark is left', () => {
    const start = deepFreeze({
      entries: [{ text: 'A', aside: true, centre: true, revealer: true }],
    });
    expect(bringThemeEntryBack(start, 0).entries[0]).toEqual({ text: 'A' });
  });
});

describe('withMarkedThemeWord', () => {
  // The report's entries: the CLI's grid form beside each text.
  const FORMS = [{ text: 'Tina Fey', normalized: 'TINAFEY' }, { text: 'CAT', normalized: 'CAT' }];

  it('adds the word at the end, also to no set', () => {
    expect(withMarkedThemeWord(null, 'CAT', [])).toEqual({ entries: [{ text: 'CAT' }] });
    expect(texts(withMarkedThemeWord(deepFreeze({ entries: [{ text: 'A' }] }), 'CAT', []))).toEqual(['A', 'CAT']);
  });

  it('an entry with the same grid form is the word: the very set comes back', () => {
    const set = deepFreeze({ entries: [{ text: 'Tina Fey', centre: true }] });
    expect(withMarkedThemeWord(set, 'TINAFEY', FORMS)).toBe(set);
  });

  it('an entry that reads exactly as the word needs no report', () => {
    const set = deepFreeze({ entries: [{ text: 'CAT' }] });
    expect(withMarkedThemeWord(set, 'CAT', [])).toBe(set);
  });

  it('brings a set-aside entry back, found by its text and not by its place in the report', () => {
    const set = deepFreeze({ entries: [{ text: 'NEW' }, { text: 'CAT' }, { text: 'Tina Fey', aside: true }] });
    expect(withMarkedThemeWord(set, 'TINAFEY', FORMS)).toEqual({
      entries: [{ text: 'NEW' }, { text: 'CAT' }, { text: 'Tina Fey' }],
    });
  });

  it('a second entry of the word stays aside when one is in use', () => {
    const set = deepFreeze({ entries: [{ text: 'Tina Fey', aside: true }, { text: 'TINAFEY' }] });
    expect(withMarkedThemeWord(set, 'TINAFEY', FORMS)).toBe(set);
  });
});

describe('toggleThemeCentre (Decision 23)', () => {
  it('puts the mark on the entry and takes it off the one that held it', () => {
    const out = toggleThemeCentre(abc({ 0: { centre: true } }), 2);
    expect(out.entries[2].centre).toBe(true);
    expect('centre' in out.entries[0]).toBe(false);
  });

  it('pressed again takes the mark off and writes no `centre: false`', () => {
    const out = toggleThemeCentre(abc({ 2: { centre: true } }), 2);
    out.entries.forEach((e) => expect('centre' in e).toBe(false));
  });

  it('takes the mark off a set-aside entry read with `centre: true`', () => {
    const start = deepFreeze({
      entries: [{ text: 'A', aside: true, centre: true }, { text: 'B' }],
    });
    const out = toggleThemeCentre(start, 1);
    expect('centre' in out.entries[0]).toBe(false);
    expect(out.entries[0].aside).toBe(true);
    expect(out.entries[1].centre).toBe(true);
  });
});

describe('toggleThemeRevealer (Decision 23)', () => {
  it('puts the mark on and, pressed again, takes it off with no key left', () => {
    const on = toggleThemeRevealer(abc(), 1);
    expect(on.entries[1].revealer).toBe(true);
    const off = toggleThemeRevealer(deepFreeze(on), 1);
    expect('revealer' in off.entries[1]).toBe(false);
  });

  it('is not exclusive: another entry keeps its mark', () => {
    const out = toggleThemeRevealer(abc({ 0: { revealer: true } }), 1);
    expect(out.entries[0].revealer).toBe(true);
    expect(out.entries[1].revealer).toBe(true);
  });
});

// docs/superpowers/plans/2026-12-26-procedure-visible.md, items 9 and "The names the tests use".
describe('toggleThemeMust', () => {
  it('puts `must: true` on the entry and, pressed again, takes the key out', () => {
    const on = toggleThemeMust(abc(), 1);
    expect(on.entries[1]).toStrictEqual({ text: 'B', must: true });
    const off = toggleThemeMust(deepFreeze(on), 1);
    expect(off.entries[1]).toStrictEqual({ text: 'B' });
    expect('must' in off.entries[1]).toBe(false);
  });

  it('any number of entries may be marked at once', () => {
    const two = toggleThemeMust(abc({ 0: { must: true } }), 1);
    const three = toggleThemeMust(deepFreeze(two), 2);
    expect(three.entries.map((e) => e.must)).toEqual([true, true, true]);
  });

  it('setting an entry aside takes the mark off, and it comes back without it', () => {
    const aside = setThemeEntryAside(abc({ 1: { must: true } }), 1);
    expect(aside.entries[1]).toStrictEqual({ text: 'B', aside: true });
    expect(bringThemeEntryBack(deepFreeze(aside), 1).entries[1]).toStrictEqual({ text: 'B' });
  });

  it('keeps the other marks, the other keys and the other entries', () => {
    const start = deepFreeze({
      title: 'T',
      entries: [
        { text: 'A', must: true, revealer: true },
        { text: 'B', revealer: true, centre: true, source: 'x' },
        { text: 'C', aside: true },
      ],
      note: 1,
    });
    expect(toggleThemeMust(start, 1)).toStrictEqual({
      title: 'T',
      entries: [
        { text: 'A', must: true, revealer: true },
        { text: 'B', revealer: true, centre: true, source: 'x', must: true },
        { text: 'C', aside: true },
      ],
      note: 1,
    });
  });
});

describe('setThemeTitle (Decisions 23 and 27)', () => {
  it('a title empty once trimmed removes the key and leaves the entries', () => {
    const start = deepFreeze({ title: 'T', entries: [{ text: 'A' }] });
    const out = setThemeTitle(start, '  ');
    expect('title' in out).toBe(false);
    expect(out.entries).toEqual([{ text: 'A' }]);
  });

  it('a title empty once trimmed on a set with no entry is no set', () => {
    expect(setThemeTitle(deepFreeze({ title: 'T', entries: [] }), '  ')).toBeNull();
  });

  it('writes the title as typed, spaces included', () => {
    expect(setThemeTitle(abc(), '  Hi ').title).toBe('  Hi ');
  });

  it('the first change on a title-only set writes `entries`', () => {
    expect(setThemeTitle(deepFreeze({ title: 'T' }), 'U')).toEqual({ title: 'U', entries: [] });
  });

  it('a title on no set makes a set with the title and an empty entries', () => {
    expect(setThemeTitle(null, 'X')).toEqual({ title: 'X', entries: [] });
  });

  it('keeps the order of keys as read', () => {
    const start = deepFreeze({ entries: [{ text: 'A' }], title: 'A', note: 1 });
    expect(JSON.stringify(setThemeTitle(start, 'B'))).toBe(
      '{"entries":[{"text":"A"}],"title":"B","note":1}'
    );
  });
});

describe('removeThemeEntry (Decisions 24 and 27)', () => {
  it('removing the only entry of a set with no title gives no set', () => {
    expect(removeThemeEntry(deepFreeze({ entries: [{ text: 'A' }] }), 0)).toBeNull();
  });

  it('removing the only entry of a set with a title keeps the title and an empty entries', () => {
    const start = deepFreeze({ title: 'T', entries: [{ text: 'A' }] });
    expect(removeThemeEntry(start, 0)).toEqual({ title: 'T', entries: [] });
  });

  it('removes the entry at the index and keeps the others in order', () => {
    expect(texts(removeThemeEntry(abc(), 1))).toEqual(['A', 'C']);
  });

  it('with no entry and no title the unknown key of the set goes too', () => {
    expect(removeThemeEntry(deepFreeze({ note: 1, entries: [{ text: 'A' }] }), 0)).toBeNull();
  });
});

describe('a `false` mark is dropped by the first change (Decision 27)', () => {
  const fixture = () =>
    deepFreeze({
      entries: [
        { text: 'A', centre: false, revealer: false, aside: false, source: 'x' },
        { text: 'B' },
        { text: 'C', aside: true },
      ],
    });

  it.each([
    ['add a line', (s) => addThemeLines(s, 'D')],
    ['remove an entry', (s) => removeThemeEntry(s, 1)],
    ['set an entry aside', (s) => setThemeEntryAside(s, 1)],
    ['bring an entry back', (s) => bringThemeEntryBack(s, 2)],
    ['toggle the revealer of another entry', (s) => toggleThemeRevealer(s, 1)],
    ['toggle the centre of another entry', (s) => toggleThemeCentre(s, 1)],
    ['toggle the must of another entry', (s) => toggleThemeMust(s, 1)],
    ['set the title', (s) => setThemeTitle(s, 'T')],
  ])('after %s the untouched entry has no false mark', (_name, op) => {
    const first = op(fixture()).entries[0];
    expect(first).toEqual({ text: 'A', source: 'x' });
    expect(Object.keys(first)).toEqual(['text', 'source']);
  });
});

describe('an operation that changes nothing answers the very set it was given', () => {
  // A `false` mark on the first entry: a copy cleaned of it would differ from the set, so `toBe` tells
  // "the set as it was" from "an equal-looking copy". The second entry has no mark, the third is aside.
  const fixture = () =>
    deepFreeze({
      entries: [{ text: 'A', centre: false, source: 'x' }, { text: 'B' }, { text: 'C', aside: true }],
    });

  const operations = [
    ['removeThemeEntry', removeThemeEntry],
    ['setThemeEntryAside', setThemeEntryAside],
    ['bringThemeEntryBack', bringThemeEntryBack],
    ['toggleThemeRevealer', toggleThemeRevealer],
    ['toggleThemeCentre', toggleThemeCentre],
    ['toggleThemeMust', toggleThemeMust],
  ];

  describe.each([
    ['an index of -1', () => -1],
    ['an index of the length', (s) => s.entries.length],
    ['an index of 1.5', () => 1.5],
  ])('with %s', (_label, indexFor) => {
    it.each(operations)('%s', (_name, op) => {
      const set = fixture();
      expect(op(set, indexFor(set))).toBe(set);
    });
  });

  it('bringThemeEntryBack on an entry that is not set aside', () => {
    const set = fixture();
    expect(bringThemeEntryBack(set, 1)).toBe(set);
  });

  it.each([
    ['toggleThemeRevealer', toggleThemeRevealer],
    ['toggleThemeCentre', toggleThemeCentre],
  ])('%s putting its mark on a set-aside entry that does not hold it', (_name, op) => {
    const set = fixture();
    expect(op(set, 2)).toBe(set);
  });

  it('addThemeLines with blank lines only', () => {
    const set = fixture();
    expect(addThemeLines(set, '  \n \t\n')).toBe(set);
  });

  it('setThemeEntryAside on an entry already set aside is a change: a cleaned copy, the entry with its keys in their order', () => {
    const set = deepFreeze({
      entries: [{ text: 'A', centre: false, source: 'x' }, { aside: true, text: 'C', source: 'y' }],
    });
    const out = setThemeEntryAside(set, 1);
    expect(out).not.toBe(set);
    expect(out.entries[0]).toEqual({ text: 'A', source: 'x' }); // the `false` mark went
    expect(JSON.stringify(out.entries[1])).toBe(JSON.stringify(set.entries[1]));
  });
});

describe('add then remove gives back the start (Decision 30)', () => {
  it('the result serialises as the start did: entry keys and set keys in the order read', () => {
    // Load-bearing fixture: the first entry's keys are not text-first and the set's keys are not
    // entries-first, so rebuilding either one in a fixed order changes the string.
    const start = deepFreeze({
      note: 1,
      entries: [{ source: 'x', text: 'A', revealer: true }, { text: 'B', aside: true }],
      title: 'T',
    });
    const out = removeThemeEntry(addThemeLines(start, 'X'), 2);
    expect(JSON.stringify(out)).toBe(JSON.stringify(start));
  });

  it('a set with a title and no entries key comes back with an empty entries', () => {
    const out = removeThemeEntry(addThemeLines(deepFreeze({ title: 'T' }), 'X'), 0);
    expect(out).toEqual({ title: 'T', entries: [] });
  });
});

describe('the operations never mutate their input', () => {
  const fixture = () =>
    deepFreeze({
      title: 'T',
      entries: [
        { text: 'A' },
        { text: 'B', aside: true },
        { text: 'C', centre: true, revealer: true },
      ],
      note: 1,
    });

  it.each([
    ['addThemeLines', (s) => addThemeLines(s, 'D\nE')],
    ['removeThemeEntry', (s) => removeThemeEntry(s, 0)],
    ['setThemeEntryAside', (s) => setThemeEntryAside(s, 0)],
    ['bringThemeEntryBack', (s) => bringThemeEntryBack(s, 1)],
    ['toggleThemeRevealer', (s) => toggleThemeRevealer(s, 2)],
    ['toggleThemeCentre', (s) => toggleThemeCentre(s, 0)],
    ['toggleThemeMust', (s) => toggleThemeMust(s, 0)],
    ['setThemeTitle', (s) => setThemeTitle(s, 'X')],
  ])('%s leaves a deep-frozen input as it was', (_name, op) => {
    const input = fixture();
    const before = structuredClone(input);
    expect(() => op(input)).not.toThrow();
    expect(input).toEqual(before);
  });
});

describe('writeBlackSquares', () => {
  const rows = (grid) => toCliStrings(grid).map((row) => row.join(''));
  const gridOf = (...lines) => fromCliStrings(lines.map((line) => [...line]));

  it('blackens every square it is given, as squares the user wrote', () => {
    const before = gridOf('...', '...', '...');
    before[0][1].isBlocked = true;
    const after = writeBlackSquares(before, [[0, 1], [2, 1]]);
    expect(rows(after)).toEqual(['.#.', '...', '.#.']);
    expect(after[0][1]).toMatchObject({ isBlack: true, isBlocked: false, isAutofilled: false });
    expect(rows(before)).toEqual(['...', '...', '...']);
    expect(after[1]).toEqual(before[1]);
  });

  it('leaves out both squares of a pair when either holds a letter or a lock', () => {
    const before = gridOf('A..', '...', '...');
    before[2][1].isThemeLocked = true;
    const after = writeBlackSquares(before, [[0, 0], [2, 2], [0, 1], [2, 1], [0, 2], [2, 0]]);
    expect(rows(after)).toEqual(['A.#', '...', '#..']);
  });

  it('gives back the grid itself when nothing is written', () => {
    const before = gridOf('#.A', '...', '..#');
    expect(writeBlackSquares(before, [[0, 0], [2, 2], [0, 2], [2, 0], [7, 7]])).toBe(before);
  });
});

describe('the squares of a try', () => {
  const rows = (grid) => toCliStrings(grid).map((row) => row.join(''));
  const gridOf = (...lines) => fromCliStrings(lines.map((line) => [...line]));

  describe('writeOpenSquares', () => {
    it('makes every black square it is given an empty one, as a square the user wrote', () => {
      const before = gridOf('.#.', '...', '.#.');
      before[0][1].isBlocked = true;
      const after = writeOpenSquares(before, [[0, 1], [2, 1]]);
      expect(rows(after)).toEqual(['...', '...', '...']);
      expect(after[0][1]).toMatchObject({ isBlack: false, letter: '', isBlocked: false, isAutofilled: false });
      expect(rows(before)).toEqual(['.#.', '...', '.#.']);
      expect(after[1]).toEqual(before[1]);
    });

    it('writes no square that is not black, and gives back the grid itself when nothing is written', () => {
      const before = gridOf('A#.', '...', '...');
      expect(rows(writeOpenSquares(before, [[0, 0], [0, 1], [0, 2]]))).toEqual(['A..', '...', '...']);
      expect(writeOpenSquares(before, [[0, 0], [1, 1], [7, 7]])).toBe(before);
    });
  });

  describe('writeTriedSquares', () => {
    it('opens and blackens in one write, which is a move', () => {
      const before = gridOf('.#.', '...', '.#.');
      expect(rows(writeTriedSquares(before, [[0, 1], [2, 1]], [[0, 2], [2, 0]]))).toEqual(['..#', '...', '#..']);
      expect(rows(before)).toEqual(['.#.', '...', '.#.']);
    });

    it('writes nothing of a move when a square to blacken is left out: half a move is another pattern', () => {
      const before = gridOf('.#A', '...', '.#.');
      expect(writeTriedSquares(before, [[0, 1], [2, 1]], [[0, 2], [2, 0]])).toBe(before);
      const locked = gridOf('.#.', '...', '.#.');
      locked[2][0].isThemeLocked = true;
      expect(writeTriedSquares(locked, [[0, 1], [2, 1]], [[0, 2], [2, 0]])).toBe(locked);
    });

    it('opens squares alone', () => {
      expect(rows(writeTriedSquares(gridOf('.#.', '...', '.#.'), [[0, 1], [2, 1]], []))).toEqual(['...', '...', '...']);
    });

    // #206: a try made before the word was marked keeps its button; the move must not lengthen the word.
    describe('a move that opens the square at the end of a marked theme word', () => {
      const marked = (locks, ...lines) => {
        const grid = gridOf(...lines);
        for (const [r, c] of locks) grid[r][c].isThemeLocked = true;
        return grid;
      };
      const CAT = [[0, 0], [0, 1], [0, 2]];

      it('writes nothing', () => {
        const before = marked(CAT, 'CAT#.', '.....', '.....', '.....', '.#...');
        expect(writeTriedSquares(before, [[0, 3], [4, 1]], [])).toBe(before);
        expect(writeTriedSquares(before, [[0, 3], [4, 1]], [[2, 0], [2, 4]])).toBe(before);
      });

      it('writes nothing when it opens both ends', () => {
        const before = marked([[0, 1], [0, 2], [0, 3]], '#CAT#', '.....', '.....', '.....', '#...#');
        expect(writeTriedSquares(before, [[0, 0], [4, 4], [0, 4], [4, 0]], [])).toBe(before);
      });

      it('still opens a black square under a marked word, which no word ends at', () => {
        const before = marked(CAT, 'CAT..', '.#...', '.....', '...#.', '.....');
        expect(rows(writeTriedSquares(before, [[1, 1], [3, 3]], []))).toEqual(['CAT..', '.....', '.....', '.....', '.....']);
      });
    });

    it('is not stopped by a square to open that is open already, a letter of a marked word included', () => {
      expect(rows(writeTriedSquares(gridOf('.#.', '...', '.#.'), [[0, 1], [1, 1], [2, 1]], []))).toEqual(['...', '...', '...']);
      const cat = gridOf('CAT#.', '.....', '..#..', '.....', '.#...');
      for (const c of [0, 1, 2]) cat[0][c].isThemeLocked = true;
      expect(rows(writeTriedSquares(cat, [[2, 2], [0, 1]], []))).toEqual(['CAT#.', '.....', '.....', '.....', '.#...']);
    });

    it('with no square to open, blackens what can go in, as writeBlackSquares does', () => {
      const before = gridOf('A..', '...', '...');
      const squares = [[0, 0], [2, 2], [0, 1], [2, 1]];
      expect(rows(writeTriedSquares(before, [], squares))).toEqual(rows(writeBlackSquares(before, squares)));
      expect(rows(writeTriedSquares(before, [], squares))).toEqual(['A#.', '...', '.#.']);
    });
  });
});

// ---- "From file" and "Remove all" (Decisions 35 and 36; plan 2026-12-27-theme-from-file) ----

describe('themeFileIsJson (Decision 35: the content decides, not the name)', () => {
  it.each([
    ['an object', '{"size": 3}'],
    ['an array', '[1, 2]'],
    ['blanks and line ends before `{`', ' \t\n\n  {}'],
    ['Windows line ends before `[`', '\r\n\r\n[]'],
    ['a byte order mark before `{`', '\uFEFF{}'],
    ['a byte order mark, then blanks, before `[`', '\uFEFF \r\n []'],
    ['text that starts with `{` and is no JSON', '{ blorp'],
  ])('is true for %s', (_label, text) => {
    expect(themeFileIsJson(text)).toBe(true);
  });

  it.each([
    ['an empty file', ''],
    ['blanks only', ' \n\t\r\n'],
    ['a byte order mark alone', '\uFEFF'],
    ['a word', 'fenza'],
    ['a word after a byte order mark', '\uFEFFfenza'],
    ['a `{` that is not first', 'fenza {'],
    ['a `#` line before the `{`', '# note\n{}'],
    ['a quoted JSON string', '"fenza"'],
    ['a number', '42'],
  ])('is false for %s', (_label, text) => {
    expect(themeFileIsJson(text)).toBe(false);
  });
});

describe('themeFileLines (Decision 35: which lines of a text file are entries)', () => {
  it.each([
    ['`#` alone', '#'],
    ['`#` with blanks after it', '#   '],
    ['`#`, a blank and words', '# my theme'],
    ['`#`, a tab and words', '#\tmy theme'],
    ['`#` and a blank after leading blanks', '   # my theme'],
    ['a comment that ends in a score', '# blorp;100'],
  ])('leaves out %s', (_label, line) => {
    expect(themeFileLines(`fenza\n${line}\nblorp`)).toEqual(['fenza', 'blorp']);
  });

  it.each(['#1 Dad', '#blorp', 'Dad # 1', 'Fenza #'])('keeps %s as an entry', (line) => {
    expect(themeFileLines(line)).toEqual([line]);
  });

  it.each([
    ['COMET;100', 'COMET'],
    ['Comet ; 50', 'Comet'],
    ['Comet; 50', 'Comet'],
    ['Comet ;50', 'Comet'],
    ['comet;87.5', 'comet'],
    ['comet;100   ', 'comet'],
    ['comet,50', 'comet'],
    ['blue comet,50', 'blue comet'],
  ])('leaves the score out of %j', (line, entry) => {
    expect(themeFileLines(line)).toEqual([entry]);
  });

  it.each([
    'April 1, 2020',
    '10,000',
    'Rock; Roll',
    'comet, 50',
    'comet,99.5',
    'comet,fifty',
    'comet;',
    'comet;100 times',
    'comet,50 times',
    'Route 66',
  ])('keeps %j whole', (line) => {
    expect(themeFileLines(line)).toEqual([line]);
  });

  it.each([';100', '  ; 50  ', ',50'])('takes %j, empty without its score, for no entry', (line) => {
    expect(themeFileLines(`fenza\n${line}\nblorp`)).toEqual(['fenza', 'blorp']);
  });

  it('trims each line, drops the blank ones, keeps the rest as written, in order, repeats included', () => {
    expect(themeFileLines('  Tina Fey  \n\n \t \nbLoRp\nTina Fey')).toEqual(['Tina Fey', 'bLoRp', 'Tina Fey']);
  });

  it('reads a file with Windows line ends', () => {
    expect(themeFileLines('# note\r\n#\r\nCOMET;100\r\n;50\r\ncomet,50\r\nfenza\r\n')).toEqual([
      'COMET',
      'comet',
      'fenza',
    ]);
  });

  it.each([
    ['a comment', '\uFEFF# note\nfenza', ['fenza']],
    ['an entry', '\uFEFFfenza', ['fenza']],
    ['an entry with a score', '\uFEFFCOMET;100\r\n', ['COMET']],
  ])('skips a byte order mark before %s', (_label, text, expected) => {
    expect(themeFileLines(text)).toEqual(expected);
  });

  it.each(['', '\n \n', '# only\n#\n;10'])('gives no entry for %j', (text) => {
    expect(themeFileLines(text)).toEqual([]);
  });
});

describe('addThemeEntries (Decision 35: the entries of a JSON file are appended with their marks)', () => {
  const add = (set, entries) => addThemeEntries(deepFreeze(set), deepFreeze(entries));

  it('makes a set of them when there is none', () => {
    expect(add(null, [{ text: 'Fenza' }, { text: 'Blorp', must: true }])).toStrictEqual({
      entries: [{ text: 'Fenza' }, { text: 'Blorp', must: true }],
    });
  });

  it('adds them to a set with a title only, which keeps its title', () => {
    expect(add({ title: 'T' }, [{ text: 'Fenza' }])).toStrictEqual({ title: 'T', entries: [{ text: 'Fenza' }] });
  });

  it('appends them in their order, repeats included, and keeps the set\'s other keys', () => {
    const out = add({ title: 'T', entries: [{ text: 'Fenza' }], list: 'custom/t', note: 1 }, [
      { text: 'Zorble' },
      { text: 'Fenza' },
      { text: 'Blorp' },
    ]);
    expect(out).toStrictEqual({
      title: 'T',
      entries: [{ text: 'Fenza' }, { text: 'Zorble' }, { text: 'Fenza' }, { text: 'Blorp' }],
      list: 'custom/t',
      note: 1,
    });
  });

  it.each(['centre', 'revealer', 'aside', 'must'])('keeps the %s mark', (mark) => {
    expect(add(null, [{ text: 'Fenza', [mark]: true }]).entries).toStrictEqual([{ text: 'Fenza', [mark]: true }]);
  });

  it.each(['centre', 'revealer', 'aside', 'must'])('does not write a `false` %s mark', (mark) => {
    expect(add(null, [{ text: 'Fenza', [mark]: false }]).entries).toStrictEqual([{ text: 'Fenza' }]);
  });

  it('keeps a key it does not know, a `false` one included', () => {
    const entry = { text: 'Fenza', source: 'x', starred: false, extra: { a: 1 } };
    expect(add(null, [entry]).entries).toStrictEqual([entry]);
  });

  it.each([
    ['an entry in use', { text: 'Zorble', centre: true }],
    ['a set-aside entry', { text: 'Zorble', centre: true, aside: true }],
  ])('drops the file\'s centre when %s of the set is the centre; the other marks and keys stay', (_label, own) => {
    const out = add({ entries: [own] }, [{ text: 'Fenza', centre: true, must: true, source: 'x' }]);
    expect(out.entries).toStrictEqual([own, { text: 'Fenza', must: true, source: 'x' }]);
  });

  it('keeps the file\'s centre when the set has none', () => {
    const out = add({ entries: [{ text: 'Zorble' }] }, [{ text: 'Fenza', centre: true }]);
    expect(out.entries).toStrictEqual([{ text: 'Zorble' }, { text: 'Fenza', centre: true }]);
  });

  it.each([
    ['no set', null, []],
    ['a set with no centre', { entries: [{ text: 'Zorble' }] }, [{ text: 'Zorble' }]],
  ])('keeps only the first of two centres in the file, into %s', (_label, set, before) => {
    const out = add(set, [
      { text: 'Fenza' },
      { text: 'Blorp', centre: true },
      { text: 'Quib', centre: true, revealer: true },
    ]);
    expect(out.entries).toStrictEqual([
      ...before,
      { text: 'Fenza' },
      { text: 'Blorp', centre: true },
      { text: 'Quib', revealer: true },
    ]);
  });

  it('keeps neither of two centres in the file when the set has one', () => {
    const out = add({ entries: [{ text: 'Zorble', centre: true }] }, [
      { text: 'Blorp', centre: true },
      { text: 'Quib', centre: true },
    ]);
    expect(out.entries).toStrictEqual([{ text: 'Zorble', centre: true }, { text: 'Blorp' }, { text: 'Quib' }]);
  });

  it('changes nothing with no entry to add', () => {
    expect(add(null, [])).toBeNull();
    expect(add({ entries: [{ text: 'Zorble' }] }, [])).toEqual({ entries: [{ text: 'Zorble' }] });
  });
});

// A set with every mark, a key of its own on an entry and keys of its own on the set.
const markedSet = (over = {}) =>
  deepFreeze({
    title: 'Old',
    entries: [
      { text: 'Fenza', centre: true, must: true },
      { text: 'Blorp', aside: true, source: 'x' },
      { text: 'Quib', revealer: true },
    ],
    list: 'custom/old',
    note: 1,
    ...over,
  });
const untitled = () => {
  const { title: _title, ...rest } = markedSet();
  return deepFreeze(rest);
};

describe('removeAllThemeEntries (Decision 36)', () => {
  it('removes every entry, set-aside ones included, and keeps the title and the other keys', () => {
    expect(removeAllThemeEntries(markedSet())).toStrictEqual({
      title: 'Old',
      entries: [],
      list: 'custom/old',
      note: 1,
    });
  });

  it.each([
    ['no title', untitled()],
    ['a blank title', markedSet({ title: '   ' })],
  ])('gives no set for a set with %s', (_label, set) => {
    expect(removeAllThemeEntries(set)).toBeNull();
  });

  it('gives no set for no set', () => {
    expect(removeAllThemeEntries(null)).toBeNull();
  });
});

// `removed` is the set as it was before `Remove all`.
describe('putThemeEntriesBack (Decision 36)', () => {
  it('after a removal, gives back the set: the entries in their order with their marks and keys', () => {
    const removed = markedSet();
    const emptied = deepFreeze(removeAllThemeEntries(removed));
    expect(putThemeEntriesBack(emptied, removed)).toStrictEqual(removed);
  });

  it('with no set now, brings back the entries and the set\'s other keys, `list` among them', () => {
    const removed = untitled();
    expect(putThemeEntriesBack(null, removed)).toStrictEqual(removed);
  });

  it('keeps a title changed meanwhile', () => {
    const out = putThemeEntriesBack(deepFreeze({ title: 'New', entries: [] }), markedSet());
    expect(out).toEqual({ ...markedSet(), title: 'New' });
  });

  it('keeps a title given meanwhile to a set that had none', () => {
    const out = putThemeEntriesBack(deepFreeze({ title: 'New', entries: [] }), untitled());
    expect(out).toEqual({ ...untitled(), title: 'New' });
  });

  it('does not bring back a title cleared meanwhile', () => {
    // A set with a title only whose title is cleared is no set.
    const out = putThemeEntriesBack(null, markedSet());
    expect(out).toEqual(untitled());
    expect(out).not.toHaveProperty('title');
  });

  it('gives back the very set it was given when that set has entries already', () => {
    const now = deepFreeze({ title: 'New', entries: [{ text: 'Zorble', centre: false }] });
    expect(putThemeEntriesBack(now, markedSet())).toBe(now);
  });
});
