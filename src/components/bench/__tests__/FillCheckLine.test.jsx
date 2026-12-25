/**
 * The line under the grid that reports the live fill check (milestone 2 core plan,
 * docs/superpowers/plans/2026-12-17-milestone-2-core.md, "What he sees" and "When it cannot tell").
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FillCheckLine, { entryLabel, fillCheckMessage, lettersMessage } from '../FillCheckLine';
import { gridFromRows } from '../../../hooks/__tests__/gridFixtures';

const numbered = () => {
  const grid = gridFromRows(['...#.', '...#.', '.....', '#....', '.#...']);
  grid[2][0] = { ...grid[2][0], number: 23 };
  grid[0][4] = { ...grid[0][4], number: 14 };
  grid[3][1] = { ...grid[3][1], number: 20 };
  grid[0][2] = { ...grid[0][2], number: 3 };
  return grid;
};

const across23 = { row: 2, col: 0, direction: 'across', length: 5, pattern: '?????', cells: [] };
const down14 = { row: 0, col: 4, direction: 'down', length: 5, word: 'ARISE', cells: [] };
const across20 = { row: 3, col: 1, direction: 'across', length: 4, word: 'EARN', cells: [] };
const down3 = { row: 0, col: 2, direction: 'down', length: 5, word: 'TRIES', cells: [] };

describe('entryLabel', () => {
  it('is the number on the entry\'s first cell and its direction', () => {
    expect(entryLabel(across23, numbered())).toBe('23 Across');
    expect(entryLabel(down14, numbered())).toBe('14 Down');
  });

  it('falls back to the place of the first cell, counted from 1, when that cell has no number', () => {
    const grid = gridFromRows(['...#.', '...#.', '.....', '#....', '.#...']);
    expect(entryLabel(across23, grid)).toBe('the across entry at row 3, column 1');
    expect(entryLabel(across23, null)).toBe('the across entry at row 3, column 1');
  });
});

describe('fillCheckMessage', () => {
  const grid = numbered();

  it('names the entry that became impossible', () => {
    expect(fillCheckMessage({ status: 'dead', entry: across23 }, grid)).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
  });

  it('adds the words to take back: one, two, three', () => {
    const say = (takeBack) => fillCheckMessage({ status: 'dead', entry: across23, takeBack }, grid);
    expect(say([down14])).toBe("This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down would free it.");
    expect(say([down14, across20])).toBe(
      "This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down or 20 Across would free it."
    );
    expect(say([down14, across20, down3])).toBe(
      "This grid can't be filled as it stands: the words run out at 23 Across. Taking back 14 Down, 20 Across or 3 Down would free it."
    );
    expect(say([])).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
  });

  describe('the squares that would free the grid', () => {
    const DEAD_23 = "This grid can't be filled as it stands: the words run out at 23 Across.";
    const say = (check) => fillCheckMessage({ status: 'dead', entry: across23, ...check }, grid);
    const at = (...squares) => squares.map(([row, col]) => ({ row, col }));

    it('are named by row and column counted from 1, with the mirror each needs', () => {
      expect(say({ freeSquares: at([2, 0]) })).toBe(`${DEAD_23} A black square at row 3, column 1, with its mirror, would free it.`);
      expect(say({ freeSquares: at([2, 0], [2, 3], [2, 4]) })).toBe(
        `${DEAD_23} A black square at row 3, column 1, 4 or 5, with its mirror, would free it.`
      );
    });

    it('of a down entry share a column', () => {
      const text = fillCheckMessage({ status: 'dead', entry: down14, freeSquares: at([0, 4], [4, 4]) }, grid);
      expect(text).toBe(
        "This grid can't be filled as it stands: the words run out at 14 Down. A black square at column 5, row 1 or 5, with its mirror, would free it."
      );
    });

    it('come after the words to take back', () => {
      expect(say({ takeBack: [down14], freeSquares: at([2, 0]) })).toBe(
        `${DEAD_23} Taking back 14 Down would free it. So would a black square at row 3, column 1, with its mirror.`
      );
    });

    it('are not spoken of when there are none', () => {
      expect(say({ freeSquares: [] })).toBe(DEAD_23);
    });
  });

  it('never says the grid can be filled', () => {
    expect(fillCheckMessage({ status: 'clear', entry: null }, grid)).toBe('No dead end found.');
  });

  it('says so when the grid was not checked', () => {
    expect(fillCheckMessage({ status: 'unchecked', entry: null }, grid)).toBe('Not checked.');
    expect(fillCheckMessage({ status: 'unchecked', entry: null }, grid, 50)).toBe('Not checked.');
  });

  describe('with a minimum score', () => {
    it('says which words a clear check counted', () => {
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, 50)).toBe('No dead end found, with words of 50 or more.');
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, null)).toBe('No dead end found.');
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, 0)).toBe('No dead end found, with words of 0 or more.');
    });

    it('says which words a dead end ran out of, and the take-back sentence follows', () => {
      expect(fillCheckMessage({ status: 'dead', entry: across23 }, grid, 50)).toBe(
        "This grid can't be filled with words of 50 or more: the words run out at 23 Across."
      );
      expect(fillCheckMessage({ status: 'dead', entry: across23, takeBack: [down14] }, grid, 50)).toBe(
        "This grid can't be filled with words of 50 or more: the words run out at 23 Across. Taking back 14 Down would free it."
      );
    });
  });

  describe('with a short-entry cut-off', () => {
    const CUT = '(any score in entries of up to 4 letters)';

    it('says which entries count every word, in a clear check and a dead end', () => {
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, 50, 4)).toBe(
        `No dead end found, with words of 50 or more ${CUT}.`
      );
      expect(fillCheckMessage({ status: 'dead', entry: across23 }, grid, 50, 4)).toBe(
        `This grid can't be filled with words of 50 or more ${CUT}: the words run out at 23 Across.`
      );
      expect(fillCheckMessage({ status: 'dead', entry: across23, takeBack: [down14] }, grid, 50, 3)).toBe(
        "This grid can't be filled with words of 50 or more (any score in entries of up to 3 letters): the words run out at 23 Across. Taking back 14 Down would free it."
      );
    });

    it('says nothing of it for none, and nothing of it without a minimum', () => {
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, 50, 0)).toBe('No dead end found, with words of 50 or more.');
      expect(fillCheckMessage({ status: 'clear', entry: null }, grid, null, 4)).toBe('No dead end found.');
    });
  });

  it('says nothing while waiting or switched off', () => {
    expect(fillCheckMessage({ status: 'waiting', entry: null }, grid)).toBe('');
    expect(fillCheckMessage({ status: 'off', entry: null }, grid)).toBe('');
  });
});

describe('lettersMessage', () => {
  it('lists the letters the square can hold, or says that none fits', () => {
    expect(lettersMessage('clear', { letters: 'AEIO', timedOut: false })).toBe('This square can hold: A E I O');
    expect(lettersMessage('clear', { letters: '', timedOut: false })).toBe('No letter fits here.');
  });

  it('claims no more than was tried when the time ran out', () => {
    expect(lettersMessage('clear', { letters: 'AE', timedOut: true })).toBe('This square can hold at least: A E');
    expect(lettersMessage('clear', { letters: '', timedOut: true })).toBe('');
  });

  it('says why there are none at a dead end, and nothing while an answer is awaited', () => {
    expect(lettersMessage('dead', null)).toBe('Letters are not shown while a dead end stands.');
    expect(lettersMessage('clear', null)).toBe('');
    expect(lettersMessage('waiting', null)).toBe('');
    expect(lettersMessage('unchecked', null)).toBe('');
  });
});

describe('FillCheckLine', () => {
  it('has a line for the letters under the check\'s own, for an empty square alone', () => {
    const check = { status: 'dead', entry: across23 };
    const { container, rerender } = render(<FillCheckLine check={check} grid={numbered()} onEmptySquare />);
    const letters = () => container.querySelector('p.xw-square-letters');
    expect(letters().textContent).toBe('Letters are not shown while a dead end stands.');
    expect(letters().previousElementSibling).toBe(container.querySelector('p.xw-fill-check'));

    const clear = { status: 'clear', entry: null };
    const held = { letters: 'AE', timedOut: false };
    rerender(<FillCheckLine check={clear} grid={numbered()} onEmptySquare squareLetters={held} />);
    expect(letters().textContent).toBe('This square can hold: A E');
    rerender(<FillCheckLine check={check} grid={numbered()} />);
    expect(letters().textContent).toBe('');
    rerender(<FillCheckLine check={{ status: 'off' }} grid={numbered()} onEmptySquare />);
    expect(letters()).toBeNull();
  });

  it('renders the message in a status line that carries the check\'s state', () => {
    const { container } = render(<FillCheckLine check={{ status: 'dead', entry: across23 }} grid={numbered()} />);
    const p = container.querySelector('p.xw-fill-check');
    expect(p.textContent).toBe("This grid can't be filled as it stands: the words run out at 23 Across.");
    expect(p.getAttribute('role')).toBe('status');
    expect(p.getAttribute('data-status')).toBe('dead');
  });

  it('keeps its place under the grid when it has nothing to say', () => {
    const { container } = render(<FillCheckLine check={{ status: 'waiting', entry: null }} grid={numbered()} />);
    const p = container.querySelector('p.xw-fill-check');
    expect(p).not.toBeNull();
    expect(p.textContent).toBe('');
  });

  it('has no status line when the check is switched off', () => {
    const { container } = render(<FillCheckLine check={{ status: 'off', entry: null }} grid={numbered()} />);
    expect(container.querySelector('p.xw-fill-check')).toBeNull();
  });
});

describe('the minimum-score box', () => {
  const check = { status: 'clear', entry: null };

  it('sits beside the line, named by the figure, and is not part of the status line', () => {
    const { container } = render(
      <FillCheckLine check={check} grid={numbered()} minScore={45} atMinScore={false} onAtMinScoreChange={() => {}} />
    );
    const box = screen.getByRole('checkbox', { name: 'Count only words of 45 or more' });
    expect(box.checked).toBe(false);
    expect(container.querySelector('p.xw-fill-check').contains(box)).toBe(false);
    expect(container.querySelector('[role="status"]').textContent).toBe('No dead end found.');
  });

  // The Theme list, the Search list and the assistant go by the box also while the check is switched off.
  it('is shown whatever the state of the check, switched off too, with its cut-off', () => {
    for (const status of ['waiting', 'clear', 'dead', 'unchecked', 'off']) {
      const { unmount } = render(<FillCheckLine check={{ status, entry: null }} grid={numbered()} minScore={30} atMinScore />);
      expect(screen.getByRole('checkbox', { name: 'Count only words of 30 or more' }).checked).toBe(true);
      expect(screen.getByRole('combobox', { name: /except in entries of up to/ })).toBeEnabled();
      unmount();
    }
  });

  it('reports a click as the new state, and a ticked box puts the figure in the line', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FillCheckLine check={check} grid={numbered()} minScore={30} atMinScore={false} onAtMinScoreChange={onChange} />
    );
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);

    rerender(<FillCheckLine check={check} grid={numbered()} minScore={30} atMinScore onAtMinScoreChange={onChange} />);
    expect(screen.getByRole('checkbox').checked).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('No dead end found, with words of 30 or more.');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('a ticked box with a dead end names the figure in the dead-end sentence', () => {
    render(
      <FillCheckLine check={{ status: 'dead', entry: across23 }} grid={numbered()} minScore={50} atMinScore onAtMinScoreChange={() => {}} />
    );
    expect(screen.getByRole('status').textContent).toBe(
      "This grid can't be filled with words of 50 or more: the words run out at 23 Across."
    );
  });
});

describe('the cut-off select', () => {
  const check = { status: 'clear', entry: null };
  const line = (props = {}) => (
    <FillCheckLine check={check} grid={numbered()} minScore={50} atMinScore onAtMinScoreChange={() => {}} {...props} />
  );
  const select = () => screen.getByRole('combobox', { name: /except in entries of up to/ });

  it('sits after the box, offers none, 3 and 4 letters, and is not part of the status line', () => {
    const { container } = render(line({ anyScoreUpTo: 0, onAnyScoreUpToChange: () => {} }));
    expect([...select().options].map((o) => [o.value, o.textContent])).toEqual([
      ['0', '\u2014'],
      ['3', '3 letters'],
      ['4', '4 letters'],
    ]);
    expect(select().value).toBe('0');
    expect(container.querySelector('p.xw-fill-check').contains(select())).toBe(false);
    const box = screen.getByRole('checkbox');
    expect(box.compareDocumentPosition(select()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('reports a choice as a number', () => {
    const onChange = vi.fn();
    render(line({ anyScoreUpTo: 0, onAnyScoreUpToChange: onChange }));
    fireEvent.change(select(), { target: { value: '4' } });
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it('is enabled only while the box is ticked', () => {
    const { rerender } = render(line({ anyScoreUpTo: 3 }));
    expect(select()).toBeEnabled();
    rerender(line({ anyScoreUpTo: 3, atMinScore: false }));
    expect(select()).toBeDisabled();
  });

  it('puts the cut-off in the line while the box is ticked, and not when it is off', () => {
    const { rerender } = render(line({ anyScoreUpTo: 4 }));
    expect(screen.getByRole('status').textContent).toBe(
      'No dead end found, with words of 50 or more (any score in entries of up to 4 letters).'
    );
    rerender(line({ anyScoreUpTo: 4, atMinScore: false }));
    expect(screen.getByRole('status').textContent).toBe('No dead end found.');
  });

  it('shows a remembered cut-off that is not 3 or 4 rather than another one', () => {
    render(line({ anyScoreUpTo: 7 }));
    expect(select().value).toBe('7');
  });
});

// docs/superpowers/plans/2026-12-25-corner-check.md, points 10 and 11.
describe('the corners in the line', () => {
  const PLACES = [['top left', 0, 0], ['top right', 0, 3], ['bottom left', 3, 0], ['bottom right', 3, 3]];
  /** A clear check whose corners have these states: top left, top right, bottom left, bottom right. */
  const clear = (...states) => ({
    status: 'clear',
    entry: null,
    corners: states.map((state, i) => {
      const [corner, row, col] = PLACES[i];
      return { corner, row, col, size: 2, state };
    }),
  });
  const say = (states, ...score) => fillCheckMessage(clear(...states), numbered(), ...score);
  const CUT = '(any score in entries of up to 4 letters)';

  it('names the one corner that has no fill, and the words it was searched with', () => {
    const states = ['full', 'fill', 'fill', 'no_fill'];
    expect(say(states)).toBe("The bottom right corner can't be filled as the grid stands.");
    expect(say(states, null, 4)).toBe("The bottom right corner can't be filled as the grid stands.");
    expect(say(states, 40)).toBe("The bottom right corner can't be filled with words of 40 or more.");
    expect(say(states, 40, 4)).toBe(`The bottom right corner can't be filled with words of 40 or more ${CUT}.`);
  });

  it('names two or three corners that have no fill', () => {
    expect(say(['no_fill', 'fill', 'full', 'no_fill'])).toBe(
      "The top left and bottom right corners can't be filled as the grid stands."
    );
    expect(say(['no_fill', 'no_fill', 'no_fill', 'fill'], 40)).toBe(
      "The top left, top right and bottom left corners can't be filled with words of 40 or more."
    );
  });

  it('names four corners that have no fill', () => {
    const states = ['no_fill', 'no_fill', 'no_fill', 'no_fill'];
    const four = 'The top left, top right, bottom left and bottom right corners';
    expect(say(states)).toBe(`${four} can't be filled as the grid stands.`);
    expect(say(states, 40, 4)).toBe(`${four} can't be filled with words of 40 or more ${CUT}.`);
  });

  it('names three corners that were not settled', () => {
    const states = ['not_settled', 'not_settled', 'not_settled', 'fill'];
    const three = 'The top left, top right and bottom left corners were not settled.';
    expect(say(states)).toBe(`No dead end found. ${three}`);
    expect(say(states, 40)).toBe(`No dead end found, with words of 40 or more. ${three}`);
  });

  it('names only the corner with no fill when others were not settled', () => {
    expect(say(['not_settled', 'no_fill', 'not_settled', 'fill'])).toBe(
      "The top right corner can't be filled as the grid stands."
    );
  });

  it("says after today's sentence which corners were not settled", () => {
    const one = ['not_settled', 'fill', 'full', 'fill'];
    expect(say(one)).toBe('No dead end found. The top left corner was not settled.');
    expect(say(one, 40)).toBe('No dead end found, with words of 40 or more. The top left corner was not settled.');
    expect(say(['not_settled', 'not_settled', 'full', 'full'])).toBe(
      'No dead end found. The top left and top right corners were not settled.'
    );
    expect(say(['full', 'full', 'not_settled', 'not_settled'], 40, 4)).toBe(
      `No dead end found, with words of 40 or more ${CUT}. The bottom left and bottom right corners were not settled.`
    );
  });

  it('says that each corner has a fill of its own when every one was filled or is full', () => {
    expect(say(['fill', 'full', 'full', 'full'])).toBe('No dead end found. Each corner has a fill of its own.');
    expect(say(['fill', 'fill', 'fill', 'fill'], 40, 4)).toBe(
      `No dead end found, with words of 40 or more ${CUT}. Each corner has a fill of its own.`
    );
  });

  it("is today's sentence alone while the corners are not in, and when all are full", () => {
    const today = 'No dead end found, with words of 40 or more.';
    // The same words are followed by the corners' own sentence once a corner has been filled.
    expect(say(['fill', 'fill', 'fill', 'fill'], 40)).toBe(`${today} Each corner has a fill of its own.`);
    expect(say(['full', 'full', 'full', 'full'], 40)).toBe(today);
    expect(say(['full', 'full', 'full', 'full'])).toBe('No dead end found.');
    expect(say([], 40)).toBe(today);
    expect(fillCheckMessage({ status: 'clear', entry: null }, numbered(), 40)).toBe(today);
  });

  const line = (check, props = {}) => (
    <FillCheckLine check={check} grid={numbered()} minScore={40} onAtMinScoreChange={() => {}} {...props} />
  );

  it('looks as at a dead end over a corner with no fill, by the box as the box stands', () => {
    const check = clear('full', 'full', 'full', 'no_fill');
    const held = { letters: 'AE', timedOut: false };
    const { container, rerender } = render(line(check, { atMinScore: true, onEmptySquare: true, squareLetters: held }));
    expect(screen.getByRole('status').textContent).toBe("The bottom right corner can't be filled with words of 40 or more.");
    expect(screen.getByRole('status').getAttribute('data-status')).toBe('dead');
    expect(container.querySelector('p.xw-square-letters').textContent).toBe('This square can hold: A E');

    rerender(line(check, { atMinScore: false }));
    expect(screen.getByRole('status').textContent).toBe("The bottom right corner can't be filled as the grid stands.");
    expect(screen.getByRole('status').getAttribute('data-status')).toBe('dead');
  });

  it.each([
    ['not_settled', 'No dead end found. The top left corner was not settled.'],
    ['fill', 'No dead end found. Each corner has a fill of its own.'],
  ])('stays clear over a corner that is %s', (state, text) => {
    render(line(clear(state, 'full', 'full', 'full')));
    expect(screen.getByRole('status').textContent).toBe(text);
    expect(screen.getByRole('status').getAttribute('data-status')).toBe('clear');
  });
});
