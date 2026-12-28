/**
 * planEmpty, writeEmptied and emptyQuestion (docs/superpowers/plans/2026-12-28-empty-the-fill.md,
 * "The names the tests use" and "Which black squares stay: rule A").
 */
import { describe, it, expect } from 'vitest';
import { planEmpty, writeEmptied, emptyQuestion } from '../emptyGrid';

// '#' black, '.' empty, a capital an unlocked letter, a small letter a locked one.
const draw = (rows) =>
  rows.map((row) =>
    Array.from(row, (ch) => ({
      letter: ch === '#' || ch === '.' ? '' : ch.toUpperCase(),
      isBlack: ch === '#',
      isThemeLocked: /[a-z]/.test(ch),
      number: null,
      isError: false,
      isAutofilled: false,
      isBlocked: false,
    }))
  );
const rowsOf = (grid) =>
  grid.map((row) =>
    row
      .map((c) => {
        if (c.isBlack) return '#';
        if (!c.letter) return '.';
        return c.isThemeLocked ? c.letter.toLowerCase() : c.letter;
      })
      .join('')
  );
const placeAt = (row, col, direction, length, index = 0) => ({ index, row, col, direction, length });
const plan = (rows, options = {}) => planEmpty(draw(rows), { symmetryEnabled: true, ...options });

/** Runs of one or two white squares, across and down. */
const shortRuns = (grid) => {
  const lines = [...grid, ...grid[0].map((_, c) => grid.map((row) => row[c]))];
  return lines
    .flatMap((line) => line.map((c) => (c.isBlack ? '#' : 'o')).join('').split('#'))
    .filter((run) => run.length === 1 || run.length === 2).length;
};

describe('planEmpty: the fill only', () => {
  const ROWS = ['cat#DOG', 'AXE....', '......#', '...#...', '#......', '.......', '...#...'];

  it('lists the unlocked letters in reading order, opens nothing and counts the marked word', () => {
    expect(plan(ROWS)).toEqual({
      emptied: [[0, 4], [0, 5], [0, 6], [1, 0], [1, 1], [1, 2]],
      opened: [],
      keptBlacks: 0,
      words: 1,
      unmarked: [],
    });
  });

  it('keeps a lone locked letter that is no whole word, and counts no word for it', () => {
    const lone = ['.......', '.......', '..#q...', '.......', '....AB.', '.......', '.......'];
    expect(plan(lone)).toMatchObject({ emptied: [[4, 4], [4, 5]], opened: [], words: 0 });
  });
});

describe('planEmpty: the black squares, rule A', () => {
  const ROWS = ['cat#DOG', 'AXE....', '......#', '...#...', '#......', '.......', '...#...'];

  it('keeps the end of a theme word and, with Symmetry on, its mirror', () => {
    expect(plan(ROWS, { blacks: true })).toEqual({
      emptied: [[0, 4], [0, 5], [0, 6], [1, 0], [1, 1], [1, 2]],
      opened: [[2, 6], [3, 3], [4, 0]],
      keptBlacks: 2,
      words: 1,
      unmarked: [],
    });
  });

  it('with Symmetry off opens the mirror square too', () => {
    expect(plan(ROWS, { blacks: true, symmetryEnabled: false })).toMatchObject({
      opened: [[2, 6], [3, 3], [4, 0], [6, 3]],
      keptBlacks: 1,
    });
  });

  it('does not make a mirror square black that is white', () => {
    const rows = ['cat#...', '.......', '.....#.', '.......', '.......', '.......', '.......'];
    const grid = draw(rows);
    const answer = planEmpty(grid, { blacks: true, symmetryEnabled: true });
    expect(answer).toEqual({ emptied: [], opened: [[2, 5]], keptBlacks: 1, words: 1, unmarked: [] });
    expect(writeEmptied(grid, answer)[6][3].isBlack).toBe(false);
  });

  it('keeps the end squares of a kept unmarked word, and names it', () => {
    const rows = ['.......', '.......', '#SNOW#.', 'AXE....', '.......', '...#...', '.......'];
    const kept = [placeAt(2, 1, 'across', 4)];
    expect(plan(rows, { kept, blacks: true, symmetryEnabled: false })).toEqual({
      emptied: [[3, 0], [3, 1], [3, 2]],
      opened: [[5, 3]],
      keptBlacks: 2,
      words: 1,
      unmarked: ['SNOW'],
    });
  });

  it('without that word in kept, empties it and opens its end squares', () => {
    const rows = ['.......', '.......', '#SNOW#.', 'AXE....', '.......', '...#...', '.......'];
    expect(plan(rows, { blacks: true, symmetryEnabled: false })).toEqual({
      emptied: [[2, 1], [2, 2], [2, 3], [2, 4], [3, 0], [3, 1], [3, 2]],
      opened: [[2, 0], [2, 5], [5, 3]],
      keptBlacks: 0,
      words: 0,
      unmarked: [],
    });
  });

  it('gives a short entry its old black squares back, over as many rounds as it takes', () => {
    // (2,0) comes back for the one square left of it, then (0,0) for the two squares above it.
    const rows = ['#......', '.......', '##cat#.', '.......', '.......', '.....#.', '.......'];
    expect(plan(rows, { blacks: true, symmetryEnabled: false })).toEqual({
      emptied: [],
      opened: [[5, 5]],
      keptBlacks: 4,
      words: 1,
      unmarked: [],
    });
  });

  it('gives back a square whose row is short only once a column has its own back', () => {
    // The same pattern turned over its diagonal: (0,2) comes back down its column, then (0,0) along row 0.
    const rows = ['#.#....', '..#....', '..c....', '..a....', '..t....', '..#..#.', '.......'];
    expect(plan(rows, { blacks: true, symmetryEnabled: false })).toEqual({
      emptied: [],
      opened: [[5, 5]],
      keptBlacks: 4,
      words: 1,
      unmarked: [],
    });
  });

  it('with Symmetry on keeps the mirrors of the squares given back, not only of the end squares', () => {
    const rows = ['#......', '.......', '##cat#.', '.......', '......#', '.....#.', '......#'];
    expect(plan(rows, { blacks: true })).toMatchObject({ opened: [[5, 5]], keptBlacks: 6 });
    expect(plan(rows, { blacks: true, symmetryEnabled: false })).toMatchObject({
      opened: [[4, 6], [5, 5], [6, 6]],
      keptBlacks: 4,
    });
  });

  it('leaves an entry that was short before as short as it was', () => {
    const grid = draw(['.......', '.......', '.#cat#.', '.......', '.......', '...#...', '.......']);
    const answer = planEmpty(grid, { blacks: true, symmetryEnabled: false });
    expect(answer).toEqual({ emptied: [], opened: [[5, 3]], keptBlacks: 2, words: 1, unmarked: [] });
    expect(rowsOf(writeEmptied(grid, answer))[2]).toBe('.#cat#.');
  });
});

describe('planEmpty: an area', () => {
  const ROWS = ['cat#DOG', 'SNOW#..', 'AXE....', '...#...', 'hail#..', '.......', 'EMU.#..'];
  const kept = [placeAt(1, 0, 'across', 4), placeAt(6, 0, 'across', 3, 1)];
  const rect = { top: 0, left: 0, bottom: 2, right: 1 };

  it('empties inside the rectangle only, ends included, and counts only the words with a square in it', () => {
    expect(plan(ROWS, { kept, rect })).toEqual({
      emptied: [[2, 0], [2, 1]],
      opened: [],
      keptBlacks: 0,
      words: 2,
      unmarked: ['SNOW'],
    });
  });

  it('does not read blacks', () => {
    expect(plan(ROWS, { kept, rect, blacks: true })).toEqual(plan(ROWS, { kept, rect }));
    expect(plan(ROWS, { kept, rect, blacks: true })).toMatchObject({ opened: [], keptBlacks: 0 });
  });

  it('answers null for a rectangle with nothing to empty, though a black square lies in it', () => {
    expect(plan(ROWS, { rect: { top: 0, left: 0, bottom: 0, right: 3 }, blacks: true })).toBeNull();
  });
});

describe('planEmpty: null when no square would change', () => {
  const BLANK = Array(7).fill('.......');
  const LOCKED = ['cat....', ...Array(6).fill('.......')];
  const ENDS = ['cat#...', '.......', '.......', '.......', '.......', '.......', '...#...'];

  it.each([
    ['a blank grid', BLANK, { blacks: true }],
    ['locked letters only', LOCKED, { blacks: true }],
    ['black squares and no letter, without blacks', ['...#...', ...Array(6).fill('.......')], {}],
    ['every black square needed', ENDS, { blacks: true }],
    ['every letter in a kept word', ['SNOW#..', ...Array(6).fill('.......')], { kept: [placeAt(0, 0, 'across', 4)] }],
  ])('%s', (_name, rows, options) => {
    expect(plan(rows, options)).toBeNull();
  });

  it('but black squares alone are a change', () => {
    expect(plan(['...#...', ...Array(6).fill('.......')], { blacks: true, symmetryEnabled: false })).toEqual({
      emptied: [],
      opened: [[0, 3]],
      keptBlacks: 0,
      words: 0,
      unmarked: [],
    });
  });
});

describe('planEmpty: the words that stay', () => {
  it('counts a word that is marked and in kept once, and does not name it', () => {
    const rows = ['cat#...', '.......', 'DOG#...', ...Array(4).fill('.......')];
    expect(plan(rows, { kept: [placeAt(0, 0, 'across', 3)] })).toEqual({
      emptied: [[2, 0], [2, 1], [2, 2]],
      opened: [],
      keptBlacks: 0,
      words: 1,
      unmarked: [],
    });
  });

  const TWO = ['.......', 'SNOW..#', '......E', '......M', '......U', 'AX.....', '.......'];
  const snow = placeAt(1, 0, 'across', 4, 0);
  const emu = placeAt(2, 6, 'down', 3, 1);

  it.each([
    [[emu, snow], ['EMU', 'SNOW']],
    [[snow, emu], ['SNOW', 'EMU']],
  ])('names the unmarked words in the order of kept (%#)', (kept, unmarked) => {
    expect(plan(TWO, { kept })).toEqual({ emptied: [[5, 0], [5, 1]], opened: [], keptBlacks: 0, words: 2, unmarked });
  });
});

describe('writeEmptied', () => {
  const ROWS = ['cat#DOG', 'AXE....', '......#', '...#...', '#......', '.......', '...#...'];
  const built = () => {
    const grid = draw(ROWS);
    for (const [r, c] of [[0, 4], [3, 3], [1, 4]]) grid[r][c] = { ...grid[r][c], isAutofilled: true, isBlocked: true };
    return grid;
  };

  it('writes the emptied and the opened squares as new cells and keeps every other cell object', () => {
    const grid = built();
    const before = structuredClone(grid);
    const own = grid.map((row) => [...row]);
    const answer = planEmpty(grid, { blacks: true, symmetryEnabled: true });
    const answerBefore = structuredClone(answer);
    const next = writeEmptied(grid, answer);

    expect(rowsOf(next)).toEqual(['cat#...', '.......', '.......', '.......', '.......', '.......', '...#...']);
    const writtenKeys = new Set([...answer.emptied, ...answer.opened].map(([r, c]) => `${r},${c}`));
    next.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (writtenKeys.has(`${r},${c}`)) {
          expect(cell, `square ${r},${c}`).not.toBe(own[r][c]);
          expect(cell, `square ${r},${c}`).toMatchObject({
            letter: '', isBlack: false, isAutofilled: false, isBlocked: false,
          });
        } else {
          expect(cell, `square ${r},${c}`).toBe(own[r][c]);
        }
      })
    );
    expect(grid).toEqual(before);
    grid.forEach((row, r) => row.forEach((cell, c) => expect(cell).toBe(own[r][c])));
    expect(answer).toEqual(answerBefore);
  });
});

describe('writeEmptied and the red marks of Verify words', () => {
  // (4,2) is opened; `sun` is a marked theme word whose own row has no square to write.
  const ROWS = ['XYz.#Q.', '##.####', '...#...', '#######', 'Ab#.m#.', 'E#F#...', 'sun#...'];
  const PLAN = {
    emptied: [[0, 0], [0, 1], [5, 0], [5, 2]], opened: [[4, 2]], keptBlacks: 0, words: 1, unmarked: [],
  };
  const RED = ['0,0', '0,2', '0,5', '4,4', '6,0', '6,1', '6,2'];

  const flagged = () =>
    draw(ROWS).map((row, r) => row.map((cell, c) => ({ ...cell, isError: RED.includes(`${r},${c}`) })));
  const run = () => {
    const grid = flagged();
    const own = grid.map((row) => [...row]);
    return { grid, own, next: writeEmptied(grid, PLAN) };
  };
  const redOf = (grid) => grid.flatMap((row, r) => row.flatMap((cell, c) => (cell.isError ? [`${r},${c}`] : [])));

  it('leaves red only where no run across or down holds a written square', () => {
    expect(redOf(run().next)).toEqual(['0,5', '6,1']);
  });

  it('clears the red of an emptied square', () => {
    expect(run().next[0][0]).toMatchObject({ letter: '', isError: false });
  });

  it('clears the red of a locked letter that an emptied entry crosses, and keeps the letter and its lock', () => {
    const { own, next } = run();
    expect(next[0][2]).not.toBe(own[0][2]);
    expect(next[0][2]).toEqual({ ...own[0][2], isError: false });
  });

  it('clears the red of a letter in the run an opened black square joins', () => {
    const { own, next } = run();
    expect(next[4][4]).toEqual({ ...own[4][4], isError: false });
  });

  it('keeps a letter red, and its cell, in a run with no written square', () => {
    const { own, next } = run();
    expect(next[0][5]).toBe(own[0][5]);
    expect(next[0][5].isError).toBe(true);
  });

  it('takes the red of a flagged theme word where written runs cross it, and nowhere else', () => {
    const { own, next } = run();
    expect([0, 1, 2].map((c) => next[6][c].isError)).toEqual([false, true, false]);
    expect(next[6][1]).toBe(own[6][1]);
    expect([0, 1, 2].map((c) => next[6][c].letter)).toEqual(['S', 'U', 'N']);
  });

  it('gives a new object only to a square it wrote or one that was red, and changes no input', () => {
    const before = flagged();
    const { grid, own, next } = run();
    const written = [...PLAN.emptied, ...PLAN.opened].map(([r, c]) => `${r},${c}`);
    const cleared = RED.filter((key) => key !== '0,5' && key !== '6,1');
    next.forEach((row, r) =>
      row.forEach((cell, c) => {
        const key = `${r},${c}`;
        if (written.includes(key) || cleared.includes(key)) expect(cell, `square ${key}`).not.toBe(own[r][c]);
        else expect(cell, `square ${key}`).toBe(own[r][c]);
      })
    );
    expect(grid).toEqual(before);
  });
});

describe('emptyQuestion', () => {
  const squares = (n) => Array.from({ length: n }, (_, i) => [0, i]);
  const answer = (emptied, opened, words = 0, keptBlacks = 0, unmarked = []) => ({
    emptied: squares(emptied),
    opened: squares(opened),
    keptBlacks,
    words,
    unmarked,
  });

  it.each([
    ['Empty 1 square?', answer(1, 0)],
    ['Empty 150 squares?', answer(150, 0)],
    ['Open 1 black square?', answer(0, 1)],
    ['Open 24 black squares?', answer(0, 24)],
    ['Empty 1 square and open 1 black square?', answer(1, 1)],
    ['Empty 150 squares and open 24 black squares?', answer(150, 24)],
    ['Empty 1 square? 1 theme word stays.', answer(1, 0, 1)],
    ['Empty 150 squares? 4 theme words stay.', answer(150, 0, 4)],
    ['Open 1 black square? 1 theme word stays, and 1 black square.', answer(0, 1, 1, 1)],
    ['Open 24 black squares? 4 theme words stay, and 10 black squares.', answer(0, 24, 4, 10)],
    ['Empty 150 squares and open 24 black squares? 4 theme words stay, and 10 black squares.', answer(150, 24, 4, 10)],
    ['Empty 150 squares? 4 theme words stay. Kept though not marked: HAIL.', answer(150, 0, 4, 0, ['HAIL'])],
    ['Empty 150 squares? 4 theme words stay. Kept though not marked: HAIL, SNOW.', answer(150, 0, 4, 0, ['HAIL', 'SNOW'])],
    [
      'Empty 2 squares and open 2 black squares? 2 theme words stay, and 1 black square. Kept though not marked: HAIL.',
      answer(2, 2, 2, 1, ['HAIL']),
    ],
  ])('says "%s"', (text, plan) => {
    expect(emptyQuestion(plan)).toBe(text);
  });
});

describe('on the invented 15x15 of the plan', () => {
  // An invented puzzle: the small letters are its four marked theme words, HAIL down column 14 among them.
  const INVENTED = [
    'ALPHA#ABHOR#ChE',
    'LORES#SIENA#AaA',
    'fairweather#SiR',
    'INDEEP#SILENTlS',
    'ESE#LEA#MINEO##',
    '###SLEDS#TETRIS',
    'SASH##LIMES#OOH',
    'comerainorshine',
    'ANA#EBBED##ALES',
    'RECEDE#WEBMD###',
    '##KENYA#LEE#ASH',
    'SHEGOATS#ADSITE',
    'AID#snowedunder',
    'FLO#ECLAT#SIEVE',
    'ELF#DELTA#APSES',
  ];
  const hailUnmarked = () => {
    const grid = draw(INVENTED);
    for (let r = 0; r < 4; r += 1) grid[r][13] = { ...grid[r][13], isThemeLocked: false };
    return grid;
  };
  const HAIL = [placeAt(0, 13, 'down', 4, 3)];

  it('has 34 black squares', () => {
    expect(draw(INVENTED).flat().filter((c) => c.isBlack)).toHaveLength(34);
  });

  it('empties 150 squares and opens none without blacks', () => {
    const answer = plan(INVENTED);
    expect(answer.emptied).toHaveLength(150);
    expect(answer).toMatchObject({ opened: [], keptBlacks: 0, words: 4, unmarked: [] });
  });

  it.each([
    [true, 10, 24],
    [false, 8, 26],
  ])('Symmetry %s: keeps %i black squares, opens %i and leaves no short entry', (symmetryEnabled, keptBlacks, opened) => {
    const grid = draw(INVENTED);
    const answer = planEmpty(grid, { blacks: true, symmetryEnabled });
    expect(answer.emptied).toHaveLength(150);
    expect(answer.opened).toHaveLength(opened);
    expect(answer).toMatchObject({ keptBlacks, words: 4, unmarked: [] });
    const next = writeEmptied(grid, answer);
    expect(shortRuns(next)).toBe(0);
    expect(next.flat().filter((c) => c.isBlack)).toHaveLength(keptBlacks);
    expect(next.flat().filter((c) => c.letter)).toHaveLength(41);
  });

  it('keeps HAIL when it is unmarked and in kept, and the question names it', () => {
    const answer = planEmpty(hailUnmarked(), { kept: HAIL, symmetryEnabled: true });
    expect(answer.emptied).toHaveLength(150);
    expect(answer).toMatchObject({ words: 4, unmarked: ['HAIL'] });
    expect(emptyQuestion(answer)).toBe('Empty 150 squares? 4 theme words stay. Kept though not marked: HAIL.');
  });

  it('asks the question of the plan for the black squares', () => {
    expect(emptyQuestion(plan(INVENTED, { blacks: true }))).toBe(
      'Empty 150 squares and open 24 black squares? 4 theme words stay, and 10 black squares.'
    );
  });
});
