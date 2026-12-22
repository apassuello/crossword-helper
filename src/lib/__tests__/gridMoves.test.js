/**
 * gridMoves: swap two theme words, flip the grid
 * (docs/superpowers/plans/2026-12-22-swap-and-flip.md, points 1 to 9).
 *
 * Grids are written as rows of text: `#` black, `.` empty. Theme locks are given apart, `*` locked.
 * Rows and columns are counted from 0 here, as the functions count them.
 */
import { describe, it, expect } from 'vitest';
import { swapChoices, swapThemeWords, flipGrid } from '../gridMoves';

// ---------- helpers ----------

/** Frozen all the way down, so that a function that writes into what it is given throws. */
const frozen = (value) => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
};

const gridOf = (rows, locks = [], patches = {}) =>
  frozen(
    rows.map((row, r) =>
      [...row].map((ch, c) => ({
        letter: ch === '#' || ch === '.' ? '' : ch,
        isBlack: ch === '#',
        isThemeLocked: locks[r]?.[c] === '*',
        number: null,
        isError: false,
        isAutofilled: false,
        isBlocked: false,
        ...patches[`${r},${c}`],
      }))
    )
  );

const rowsOf = (grid) =>
  grid.map((row) => row.map((cell) => (cell.isBlack ? '#' : cell.letter || '.')).join(''));
const marksOf = (grid, field) =>
  grid.map((row) => row.map((cell) => (cell[field] ? '*' : '.')).join(''));
const locksOf = (grid) => marksOf(grid, 'isThemeLocked');

const clue = (text, answer) => ({ text, answer });
const entry = (row, col, direction, word) => ({ row, col, direction, word });
const at = (row, col, direction) => ({ row, col, direction });
/** The four fields the plan names for an entry. */
const named = (entries) =>
  entries.map(({ row, col, direction, word }) => ({ row, col, direction, word }));

const swap = (grid, first, second, clues = {}) =>
  swapThemeWords(grid, frozen(clues), first, second);
const flip = (grid, axis, clues = {}) => flipGrid(grid, frozen(clues), axis);

/** Done: nothing is named. Returns the answer. */
const done = (out) => {
  expect(out.blocked).toEqual([]);
  return out;
};

/** Refused: these entries, in this order, and the very grid and clues passed in. */
const refused = (out, grid, clues, entries) => {
  expect(named(out.blocked)).toEqual(entries);
  expect(out.grid).toBe(grid);
  expect(out.clues).toBe(clues);
};

// ---------- the plan's example ----------

const START = ['START', '.#...', '.....', '...#.', 'COMET'];
const SWAPPED = ['COMET', '.#...', '.....', '...#.', 'START'];
const FLIPPED = ['COMET', '...#.', '.....', '.#...', 'START'];
/** START and COMET marked. */
const MARKS = ['*****', '.....', '.....', '.....', '*****'];

const FIRST = at(0, 0, 'across');
const LAST = at(4, 0, 'across');
const START_ENTRY = entry(0, 0, 'across', 'START');
const COMET_ENTRY = entry(4, 0, 'across', 'COMET');

/** `rows` with the plan's two words marked. */
const marked = (rows) => gridOf(rows, MARKS);

// ---------- point 1 ----------

describe('swapChoices (point 1)', () => {
  it('offers the other marked word, from either side', () => {
    const grid = marked(START);
    expect(named(swapChoices(grid, 0, 0, 'across'))).toEqual([COMET_ENTRY]);
    expect(named(swapChoices(grid, 4, 0, 'across'))).toEqual([START_ENTRY]);
  });

  it('offers nothing when the selected entry is not marked', () => {
    const grid = marked(START);
    expect(swapChoices(grid, 0, 0, 'down')).toEqual([]);
    expect(swapChoices(grid, 2, 0, 'across')).toEqual([]);
  });

  it('offers across and down words in reading order: row, column, across before down', () => {
    // START and COMET across, SALIC down the first column, TOAST down the last.
    const grid = gridOf(
      ['START', 'A#..O', 'L...A', 'I..#S', 'COMET'],
      ['*****', '*...*', '*...*', '*...*', '*****']
    );
    const salic = entry(0, 0, 'down', 'SALIC');
    const toast = entry(0, 4, 'down', 'TOAST');
    expect(named(swapChoices(grid, 0, 0, 'across'))).toEqual([salic, toast, COMET_ENTRY]);
    expect(named(swapChoices(grid, 0, 0, 'down'))).toEqual([START_ENTRY, toast, COMET_ENTRY]);
    expect(named(swapChoices(grid, 4, 0, 'across'))).toEqual([START_ENTRY, salic, toast]);
  });

  it('offers only words of the same length', () => {
    // RUM, three letters, marked down the fourth column.
    const grid = gridOf(
      ['START', '.#.U.', '...M.', '...#.', 'COMET'],
      ['*****', '...*.', '...*.', '.....', '*****']
    );
    expect(named(swapChoices(grid, 0, 0, 'across'))).toEqual([COMET_ENTRY]);
    expect(swapChoices(grid, 0, 3, 'down')).toEqual([]);
  });

  it('a marked word with an empty square is not finished: not offered, and offered nothing', () => {
    const grid = marked(['START', '.#...', '.....', '...#.', 'COM.T']);
    expect(swapChoices(grid, 0, 0, 'across')).toEqual([]);
    expect(swapChoices(grid, 4, 0, 'across')).toEqual([]);
  });

  it('a full word locked on four of five squares is not marked', () => {
    const grid = gridOf(START, ['*****', '.....', '.....', '.....', '****.']);
    expect(swapChoices(grid, 0, 0, 'across')).toEqual([]);
    expect(swapChoices(grid, 4, 0, 'across')).toEqual([]);
  });
});

describe('two squares are never a marked word', () => {
  it('a locked, filled two-square entry is neither offered nor offered another', () => {
    // AB and CD across, every square of both locked.
    const grid = gridOf(['AB#CD', '.....', '.....', '.....', '.....'], ['**.**']);
    expect(swapChoices(grid, 0, 0, 'across')).toEqual([]);
    expect(swapChoices(grid, 0, 3, 'across')).toEqual([]);
  });

  it('a locked, filled two-square crossing entry does not stop a swap', () => {
    const locks = ['*****', '*....', '.....', '.....', '*****'];
    const grid = gridOf(['START', 'A....', '#....', '.....', 'COMET'], locks);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(['COMET', 'A....', '#....', '.....', 'START']);
    expect(locksOf(out.grid)).toEqual(locks);
  });
});

// ---------- points 2 to 4 ----------

describe('swapThemeWords: the two words (point 2)', () => {
  it("writes each word into the other's squares, both stay marked, nothing else changes", () => {
    const grid = marked(START);
    const before = structuredClone(grid);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(SWAPPED);
    expect(locksOf(out.grid)).toEqual(MARKS);
    expect(grid).toEqual(before);
  });

  it('a square whose letter changes loses its autofill mark and red; one that keeps it does not', () => {
    const filled = { isAutofilled: true, isBlocked: true };
    // S to C, O to T, the T both words end in, and an empty square outside both.
    const grid = gridOf(START, MARKS, {
      '0,0': filled,
      '4,1': filled,
      '0,4': filled,
      '2,2': filled,
    });
    const out = done(swap(grid, FIRST, LAST));
    const kept = ['....*', '.....', '..*..', '.....', '.....'];
    expect(marksOf(out.grid, 'isAutofilled')).toEqual(kept);
    expect(marksOf(out.grid, 'isBlocked')).toEqual(kept);
  });

  it('either entry may be named by any of its squares, in either order', () => {
    const out = done(swap(marked(START), at(4, 2, 'across'), at(0, 3, 'across')));
    expect(rowsOf(out.grid)).toEqual(SWAPPED);
  });

  it('swaps an across word with a down word, first letter to first square', () => {
    const locks = ['***..', '.....', '....*', '....*', '....*'];
    const grid = gridOf(['CAT#.', '....#', '....D', '....O', '....G'], locks);
    expect(named(swapChoices(grid, 0, 0, 'across'))).toEqual([entry(2, 4, 'down', 'DOG')]);
    const out = done(
      swap(grid, at(0, 1, 'across'), at(3, 4, 'down'), {
        '0,0,across': clue('Pet', 'CAT'),
        '2,4,down': clue('Other pet', 'DOG'),
        '0,0,down': clue('Crossing', 'C????'),
      })
    );
    expect(rowsOf(out.grid)).toEqual(['DOG#.', '....#', '....C', '....A', '....T']);
    expect(locksOf(out.grid)).toEqual(locks);
    expect(out.clues).toEqual({
      '2,4,down': clue('Pet', 'CAT'),
      '0,0,across': clue('Other pet', 'DOG'),
      '0,0,down': clue('Crossing', 'C????'),
    });
  });
});

describe('swapThemeWords: crossing entries (point 3)', () => {
  it('refuses when a crossing entry holds an unlocked letter, naming it', () => {
    const grid = marked(['START', 'A#...', '.....', '...#.', 'COMET']);
    const before = structuredClone(grid);
    const clues = frozen({ '0,0,across': clue('Opening', 'START') });
    const out = swapThemeWords(grid, clues, FIRST, LAST);
    refused(out, grid, clues, [entry(0, 0, 'down', 'SA??C')]);
    expect(grid).toEqual(before);
  });

  it('goes through when the crossing letter stays the same: both words end in T', () => {
    const grid = marked(['START', '.#..A', '.....', '...#.', 'COMET']);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(['COMET', '.#..A', '.....', '...#.', 'START']);
  });

  it('a two-square crossing entry counts as an entry', () => {
    const grid = marked(['START', 'A....', '#....', '.....', 'COMET']);
    const clues = frozen({});
    refused(swapThemeWords(grid, clues, FIRST, LAST), grid, clues, [entry(0, 0, 'down', 'SA')]);
  });

  it('names every such entry once, in reading order, whichever word is given first', () => {
    // All five letters change. 1, 2 and 4 Down cross both words; 7 Down starts on row 2.
    const grid = marked(['START', 'A#AAA', '.....', '.A.#.', 'COMIC']);
    const clues = frozen({});
    const expected = [
      entry(0, 0, 'down', 'SA??C'),
      entry(0, 2, 'down', 'AA??M'),
      entry(0, 3, 'down', 'RA?'),
      entry(0, 4, 'down', 'TA??C'),
      entry(2, 1, 'down', '?AO'),
    ];
    refused(swapThemeWords(grid, clues, FIRST, LAST), grid, clues, expected);
    refused(swapThemeWords(grid, clues, LAST, FIRST), grid, clues, expected);
  });

  it('refuses when a crossing entry is itself a marked, finished word', () => {
    const grid = gridOf(
      ['START', 'A#...', 'L....', 'I..#.', 'COMET'],
      ['*****', '*....', '*....', '*....', '*****']
    );
    const clues = frozen({});
    const out = swapThemeWords(grid, clues, FIRST, LAST);
    refused(out, grid, clues, [entry(0, 0, 'down', 'SALIC')]);
  });

  it('a marked, finished crossing word whose letter stays the same does not stop it', () => {
    const locks = ['*****', '....*', '....*', '....*', '*****'];
    const grid = gridOf(['START', '.#..O', '....A', '...#S', 'COMET'], locks);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(['COMET', '.#..O', '....A', '...#S', 'START']);
    expect(locksOf(out.grid)).toEqual(locks);
  });

  it('a crossing with every square locked but one empty is not finished and does not stop it', () => {
    const locks = ['*****', '*....', '*....', '*....', '*****'];
    const grid = gridOf(['START', 'A#...', '.....', 'I..#.', 'COMET'], locks);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(['COMET', 'A#...', '.....', 'I..#.', 'START']);
    expect(locksOf(out.grid)).toEqual(locks);
  });

  it('crossings that hold only letters of a third locked word do not stop it', () => {
    const locks = ['*****', '.....', '*****', '.....', '*****'];
    const grid = gridOf(['START', '.#...', 'PLUMS', '...#.', 'COMET'], locks);
    const out = done(swap(grid, FIRST, LAST));
    expect(rowsOf(out.grid)).toEqual(['COMET', '.#...', 'PLUMS', '...#.', 'START']);
    expect(locksOf(out.grid)).toEqual(locks);
  });
});

describe('swapThemeWords: two words that cross each other (point 4)', () => {
  // START across the top, a word down the last column; they share the top right square.
  const locks = ['*****', '....*', '....*', '....*', '....*'];
  const TOP = at(0, 0, 'across');
  const SIDE = at(0, 4, 'down');

  it('swaps them when the shared square gets the same letter from both, even a new one', () => {
    const grid = gridOf(['START', '....I', '....M', '....E', '....S'], locks);
    const out = done(
      swap(grid, TOP, SIDE, {
        '0,0,across': clue('Begin', 'START'),
        '0,4,down': clue('Clocks', 'TIMES'),
      })
    );
    expect(rowsOf(out.grid)).toEqual(['TIMES', '....T', '....A', '....R', '....T']);
    expect(locksOf(out.grid)).toEqual(locks);
    expect(out.clues).toEqual({
      '0,4,down': clue('Begin', 'START'),
      '0,0,across': clue('Clocks', 'TIMES'),
    });
  });

  it('refuses and names the two when the shared square would get two letters', () => {
    const grid = gridOf(['START', '....R', '....U', '....S', '....T'], locks);
    const clues = frozen({ '0,0,across': clue('Begin', 'START') });
    const out = swapThemeWords(grid, clues, TOP, SIDE);
    expect(out.blocked).toHaveLength(2);
    expect(named(out.blocked)).toEqual(
      expect.arrayContaining([entry(0, 0, 'across', 'START'), entry(0, 4, 'down', 'TRUST')])
    );
    expect(out.grid).toBe(grid);
    expect(out.clues).toBe(clues);
  });

  it.each([
    [
      'the across word reads first',
      // A typed Q in the middle is in the way as well.
      ['START', '....R', '..Q.U', '....S', '....T'],
      locks,
      TOP,
      SIDE,
      [entry(0, 0, 'across', 'START'), entry(0, 4, 'down', 'TRUST')],
    ],
    [
      'the down word reads first',
      ['C....', 'A.Q..', 'STONE', 'T....', 'E....'],
      ['*....', '*....', '*****', '*....', '*....'],
      at(2, 0, 'across'),
      at(0, 0, 'down'),
      [entry(0, 0, 'down', 'CASTE'), entry(2, 0, 'across', 'STONE')],
    ],
  ])(
    'disagreeing words: the two in reading order and no third entry, %s',
    (_name, rows, marks, one, other, expected) => {
      const grid = gridOf(rows, marks);
      const clues = frozen({});
      refused(swapThemeWords(grid, clues, one, other), grid, clues, expected);
      refused(swapThemeWords(grid, clues, other, one), grid, clues, expected);
    }
  );

  it('agreeing words are still refused for a third entry, named in reading order without them', () => {
    // A typed Q in the middle: the down entry through it starts on row 0, the across one on row 2.
    const grid = gridOf(['START', '....I', '..Q.M', '....E', '....S'], locks);
    const clues = frozen({});
    const expected = [entry(0, 2, 'down', 'A?Q??'), entry(2, 0, 'across', '??Q?M')];
    refused(swapThemeWords(grid, clues, TOP, SIDE), grid, clues, expected);
    refused(swapThemeWords(grid, clues, SIDE, TOP), grid, clues, expected);
  });
});

// ---------- point 5 ----------

describe('swapThemeWords: clues (point 5)', () => {
  it('each clue goes with its word, text and answer unchanged; every other clue stays', () => {
    const clues = {
      '0,0,across': clue('Opening', 'START'),
      // Written for other letters: the answer travels as it is.
      '4,0,across': clue('Closing', 'COMEX'),
      '0,0,down': clue('Left side', 'S???C'),
      '1,1,across': clue('On a black square', 'ZZ'),
    };
    const before = structuredClone(clues);
    const out = done(swap(marked(START), FIRST, LAST, clues));
    expect(out.clues).toEqual({
      '4,0,across': clue('Opening', 'START'),
      '0,0,across': clue('Closing', 'COMEX'),
      '0,0,down': clue('Left side', 'S???C'),
      '1,1,across': clue('On a black square', 'ZZ'),
    });
    expect(clues).toEqual(before);
  });

  it('a clue on the first word only moves and leaves none behind', () => {
    const out = done(swap(marked(START), FIRST, LAST, { '0,0,across': clue('Opening', 'START') }));
    expect(out.clues).toEqual({ '4,0,across': clue('Opening', 'START') });
  });

  it('a clue on the second word only moves and leaves none behind', () => {
    const out = done(swap(marked(START), FIRST, LAST, { '4,0,across': clue('Closing', 'COMET') }));
    expect(out.clues).toEqual({ '0,0,across': clue('Closing', 'COMET') });
  });
});

// ---------- point 6 ----------

// START down the first column and COMET down the last; no across entry is full.
const SIDES = ['S...C', 'T#..O', 'A...M', 'R..#E', 'T...T'];
const SIDE_MARKS = ['*...*', '*...*', '*...*', '*...*', '*...*'];
const SIDES_FLIPPED = ['C...S', 'O..#T', 'M...A', 'E#..R', 'T...T'];

describe('flipGrid: the squares (point 6)', () => {
  it('top to bottom: row 1 becomes the last row, across entries keep their reading', () => {
    const grid = marked(START);
    const before = structuredClone(grid);
    const out = done(flip(grid, 'top-bottom'));
    expect(rowsOf(out.grid)).toEqual(FLIPPED);
    expect(locksOf(out.grid)).toEqual(MARKS);
    expect(grid).toEqual(before);
  });

  it('left to right: column 1 becomes the last column, down entries keep their reading', () => {
    const grid = gridOf(SIDES, SIDE_MARKS);
    const before = structuredClone(grid);
    const out = done(flip(grid, 'left-right'));
    expect(rowsOf(out.grid)).toEqual(SIDES_FLIPPED);
    expect(locksOf(out.grid)).toEqual(SIDE_MARKS);
    expect(grid).toEqual(before);
  });

  it.each([
    ['top-bottom', '3,0', '3,1'],
    ['left-right', '1,4', '1,3'],
  ])('%s: a lock and an autofill mark move with their square', (axis, lockedAt, filledAt) => {
    const grid = gridOf(['.....', '..Q..', '.....', '.....', '.....'], [], {
      '1,0': { isThemeLocked: true },
      '1,1': { isAutofilled: true },
    });
    const out = done(flip(grid, axis));
    const only = (key) =>
      [0, 1, 2, 3, 4].map((r) =>
        [0, 1, 2, 3, 4].map((c) => (`${r},${c}` === key ? '*' : '.')).join('')
      );
    expect(locksOf(out.grid)).toEqual(only(lockedAt));
    expect(marksOf(out.grid, 'isAutofilled')).toEqual(only(filledAt));
  });

  it.each([
    ['top-bottom', START],
    ['left-right', SIDES],
  ])('%s: a number belongs to the place and stays', (axis, rows) => {
    // The numbers of the plan's black squares. The flipped pattern would be numbered otherwise,
    // so a number that moved with its square and one worked out again both show.
    const numbers = [
      [1, null, 2, 3, 4],
      [null, null, 5, null, null],
      [6, 7, null, null, null],
      [8, null, null, null, null],
      [9, null, null, null, null],
    ];
    const patches = {};
    numbers.forEach((row, r) =>
      row.forEach((number, c) => {
        patches[`${r},${c}`] = { number };
      })
    );
    const out = done(flip(gridOf(rows, [], patches), axis));
    expect(out.grid.map((row) => row.map((cell) => cell.number ?? null))).toEqual(numbers);
  });

  it.each(['top-bottom', 'left-right'])('%s: the error marks are off afterwards', (axis) => {
    // (2,2) stays put under both flips, (2,0) under top-bottom, (0,2) under left-right.
    const grid = gridOf(['.....', '.....', '.....', '.....', '.....'], [], {
      '0,0': { isError: true },
      '2,2': { isError: true, isBlocked: true },
      '2,0': { isBlocked: true },
      '0,2': { isBlocked: true },
      '4,4': { isError: true },
    });
    const out = done(flip(grid, axis));
    const none = ['.....', '.....', '.....', '.....', '.....'];
    expect(marksOf(out.grid, 'isError')).toEqual(none);
    expect(marksOf(out.grid, 'isBlocked')).toEqual(none);
  });
});

// ---------- point 7 ----------

// Every square typed, none locked, no entry a palindrome.
const FULL = ['START', 'A#BCD', 'EFGHI', 'JKL#M', 'COMET'];

describe('flipGrid: entries that would read backwards (point 7)', () => {
  it('left to right is refused by full across entries and names them all in reading order', () => {
    const grid = gridOf(FULL);
    const before = structuredClone(grid);
    const clues = frozen({ '0,0,across': clue('Opening', 'START') });
    refused(flipGrid(grid, clues, 'left-right'), grid, clues, [
      START_ENTRY,
      entry(1, 2, 'across', 'BCD'),
      entry(2, 0, 'across', 'EFGHI'),
      entry(3, 0, 'across', 'JKL'),
      COMET_ENTRY,
    ]);
    expect(grid).toEqual(before);
  });

  it('top to bottom is refused by full down entries and names them all in reading order', () => {
    const grid = gridOf(FULL);
    const clues = frozen({});
    // 7 Down starts on row 2, so it comes after every entry of row 0.
    refused(flipGrid(grid, clues, 'top-bottom'), grid, clues, [
      entry(0, 0, 'down', 'SAEJC'),
      entry(0, 2, 'down', 'ABGLM'),
      entry(0, 3, 'down', 'RCH'),
      entry(0, 4, 'down', 'TDIMT'),
      entry(2, 1, 'down', 'FKO'),
    ]);
  });

  it("the plan's grid: left to right names START and COMET", () => {
    const grid = marked(START);
    const clues = frozen({});
    refused(flipGrid(grid, clues, 'left-right'), grid, clues, [START_ENTRY, COMET_ENTRY]);
  });

  it('left to right goes through palindromes, a two-square word and unfinished entries', () => {
    // LEVEL, ADA and NOON read the same; XY has two squares; AB... is not full.
    const grid = gridOf(['LEVEL', 'ADA#.', 'AB...', '#NOON', 'XY#..']);
    const out = done(flip(grid, 'left-right'));
    expect(rowsOf(out.grid)).toEqual(['LEVEL', '.#ADA', '...BA', 'NOON#', '..#YX']);
  });

  it('top to bottom goes through palindromes, a two-square word and unfinished entries', () => {
    // The grid above turned on its side.
    const grid = gridOf(['LAA#X', 'EDBNY', 'VA.O#', 'E#.O.', 'L..N.']);
    const out = done(flip(grid, 'top-bottom'));
    expect(rowsOf(out.grid)).toEqual(['L..N.', 'E#.O.', 'VA.O#', 'EDBNY', 'LAA#X']);
  });

  it('a full entry of three squares is enough to refuse', () => {
    const grid = gridOf(['CAT#.', '.....', '.....', '.....', '.....']);
    const clues = frozen({});
    refused(flipGrid(grid, clues, 'left-right'), grid, clues, [entry(0, 0, 'across', 'CAT')]);
  });
});

// ---------- points 8 and 9 ----------

const PLAN_CLUES = {
  '0,0,across': clue('Opening', 'START'),
  '1,2,across': clue('Row two', '???'),
  '3,0,across': clue('Row four', '???'),
  '4,0,across': clue('Closing', 'COMEX'),
  '0,0,down': clue('First column', 'S???C'),
  '0,3,down': clue('Short column', 'R??'),
  '2,1,down': clue('Second column', '??O'),
};

const SIDE_CLUES = {
  '0,0,across': clue('Top row', 'S???C'),
  '1,2,across': clue('Row two', '??O'),
  '3,0,across': clue('Row four', 'R??'),
  '0,0,down': clue('Opening', 'START'),
  '0,4,down': clue('Closing', 'COMEX'),
};

describe('flipGrid: clues (point 8)', () => {
  it('top to bottom: each clue goes to the new first square of its entry, unchanged', () => {
    const out = done(flip(marked(START), 'top-bottom', structuredClone(PLAN_CLUES)));
    expect(out.clues).toEqual({
      '4,0,across': PLAN_CLUES['0,0,across'],
      '3,2,across': PLAN_CLUES['1,2,across'],
      '1,0,across': PLAN_CLUES['3,0,across'],
      '0,0,across': PLAN_CLUES['4,0,across'],
      '0,0,down': PLAN_CLUES['0,0,down'],
      '2,3,down': PLAN_CLUES['0,3,down'],
      '0,1,down': PLAN_CLUES['2,1,down'],
    });
  });

  it('left to right: each clue goes to the new first square of its entry, unchanged', () => {
    const out = done(
      flip(gridOf(SIDES, SIDE_MARKS), 'left-right', structuredClone(SIDE_CLUES))
    );
    expect(out.clues).toEqual({
      '0,0,across': SIDE_CLUES['0,0,across'],
      '1,0,across': SIDE_CLUES['1,2,across'],
      '3,2,across': SIDE_CLUES['3,0,across'],
      '0,4,down': SIDE_CLUES['0,0,down'],
      '0,0,down': SIDE_CLUES['0,4,down'],
    });
  });

  it('a clue without an entry moves with its square', () => {
    const orphan = clue('No entry', 'ZZ');
    // On a black square, and in the middle of a down entry.
    const down = done(
      flip(marked(START), 'top-bottom', { '1,1,across': orphan, '1,0,down': orphan })
    );
    expect(down.clues).toEqual({ '3,1,across': orphan, '3,0,down': orphan });
    const side = done(flip(gridOf(SIDES, SIDE_MARKS), 'left-right', { '1,1,down': orphan }));
    expect(side.clues).toEqual({ '1,3,down': orphan });
  });

  it.each([
    // The last square of the down entry from (2,1).
    ['top-bottom', START, MARKS, '4,1,down', '0,1,down', '2,1,down'],
    // The last square of the across entry from (1,2).
    ['left-right', SIDES, SIDE_MARKS, '1,4,across', '1,0,across', '1,2,across'],
  ])(
    '%s: a clue landing on the first square of an unclued entry is its clue from then on',
    (axis, rows, marks, from, landed, after) => {
      const orphan = clue('No entry', 'ZZ');
      const once = done(flip(gridOf(rows, marks), axis, { [from]: orphan }));
      expect(once.clues).toEqual({ [landed]: orphan });
      const twice = done(flipGrid(once.grid, once.clues, axis));
      expect(twice.clues).toEqual({ [after]: orphan });
    }
  );

  const kept = clue('Of the entry', '??O');
  const lost = clue('Of no entry', 'ZZ');

  it.each([
    ["the entry's clue listed first", [['2,1,down', kept], ['4,1,down', lost]]],
    ["the entry's clue listed last", [['4,1,down', lost], ['2,1,down', kept]]],
  ])("top to bottom: on one key the entry's clue is kept, %s", (_name, pairs) => {
    // (4,1) is the last square of the entry from (2,1): it lands on the entry's new first square.
    const out = done(flip(marked(START), 'top-bottom', Object.fromEntries(pairs)));
    expect(out.clues).toEqual({ '0,1,down': kept });
  });

  it.each([
    ["the entry's clue listed first", [['1,2,across', kept], ['1,4,across', lost]]],
    ["the entry's clue listed last", [['1,4,across', lost], ['1,2,across', kept]]],
  ])("left to right: on one key the entry's clue is kept, %s", (_name, pairs) => {
    const out = done(flip(gridOf(SIDES, SIDE_MARKS), 'left-right', Object.fromEntries(pairs)));
    expect(out.clues).toEqual({ '1,0,across': kept });
  });
});

describe('flipGrid twice (point 9)', () => {
  it.each([
    ['top-bottom', START, PLAN_CLUES],
    ['left-right', SIDES, SIDE_CLUES],
  ])('%s twice gives back the squares and the clues of the entries', (axis, rows, clues) => {
    const locks = ['*****', '*....', '.....', '.....', '....*'];
    const grid = gridOf(rows, locks, { '2,0': { isAutofilled: true } });
    const once = done(flip(grid, axis, structuredClone(clues)));
    expect(rowsOf(once.grid)).not.toEqual(rows);
    const twice = done(flipGrid(once.grid, once.clues, axis));
    expect(rowsOf(twice.grid)).toEqual(rows);
    expect(locksOf(twice.grid)).toEqual(locks);
    expect(marksOf(twice.grid, 'isAutofilled')).toEqual(marksOf(grid, 'isAutofilled'));
    expect(twice.clues).toEqual(clues);
  });
});
