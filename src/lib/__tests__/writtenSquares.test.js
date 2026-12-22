/**
 * The squares written since the grid last had no dead end
 * (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 4, "Page").
 */
import { describe, it, expect } from 'vitest';
import { NOTHING_WRITTEN, noDeadEndAt, afterLetters, writtenFor } from '../writtenSquares';

const rows = (...lines) => lines.map((line) => line.split(''));
const EMPTY = rows('...', '.#.', '...');

describe('writtenSquares', () => {
  it('holds each letter written since the grid had no dead end, in the order written, with what was there', () => {
    const one = rows('.A.', '.#.', '...');
    const two = rows('CA.', '.#.', '...');
    let chain = afterLetters(noDeadEndAt(EMPTY), EMPTY, one);
    chain = afterLetters(chain, one, two);
    expect(writtenFor(chain, two)).toEqual([[0, 1, ''], [0, 0, '']]);
  });

  it('a square written again moves last and keeps what it held at first', () => {
    const start = rows('X..', '.#.', '...');
    const one = rows('A..', '.#.', '...');
    const two = rows('AB.', '.#.', '...');
    const three = rows('CB.', '.#.', '...');
    let chain = afterLetters(noDeadEndAt(start), start, one);
    chain = afterLetters(chain, one, two);
    chain = afterLetters(chain, two, three);
    expect(writtenFor(chain, three)).toEqual([[0, 1, ''], [0, 0, 'X']]);
  });

  it('a word written whole gives its squares from its first to its last, leaving out those it did not change', () => {
    const start = rows('.A.', '.#.', '...');
    expect(writtenFor(afterLetters(noDeadEndAt(start), start, rows('CAT', '.#.', '...')), rows('CAT', '.#.', '...')))
      .toEqual([[0, 0, ''], [0, 2, '']]);
    const down = rows('D..', 'O#.', 'G..');
    expect(writtenFor(afterLetters(noDeadEndAt(EMPTY), EMPTY, down), down)).toEqual([[0, 0, ''], [1, 0, ''], [2, 0, '']]);
  });

  it('an erased letter is a square written', () => {
    const start = rows('A..', '.#.', '...');
    expect(writtenFor(afterLetters(noDeadEndAt(start), start, EMPTY), EMPTY)).toEqual([[0, 0, 'A']]);
  });

  it('is unknown for a grid that another edit made: an undo, a black square, an autofill, another document', () => {
    const one = rows('A..', '.#.', '...');
    const chain = afterLetters(noDeadEndAt(EMPTY), EMPTY, one);
    expect(writtenFor(chain, EMPTY)).toBeNull();
    expect(writtenFor(chain, rows('A..', '...', '...'))).toBeNull();
    expect(writtenFor(chain, rows('A..Z', '.#..', '....', '....'))).toBeNull();
    expect(writtenFor(NOTHING_WRITTEN, EMPTY)).toBeNull();
  });

  it('a letter after another edit starts again from that edit', () => {
    const one = rows('A..', '.#.', '...');
    const blackened = rows('A.#', '.#.', '...');
    const two = rows('AB#', '.#.', '...');
    const chain = afterLetters(noDeadEndAt(EMPTY), EMPTY, one);
    expect(writtenFor(afterLetters(chain, blackened, two), two)).toEqual([[0, 1, '']]);
  });

  it('a write that also turns squares black starts again, with its own letters', () => {
    const one = rows('A..', '.#.', '...');
    const placed = rows('A.#', '.#.', 'DOG');
    const chain = afterLetters(noDeadEndAt(EMPTY), EMPTY, one);
    expect(writtenFor(afterLetters(chain, one, placed), placed)).toEqual([[2, 0, ''], [2, 1, ''], [2, 2, '']]);
  });

  it('a write that changes nothing changes nothing', () => {
    const one = rows('A..', '.#.', '...');
    const chain = afterLetters(noDeadEndAt(EMPTY), EMPTY, one);
    expect(writtenFor(afterLetters(chain, one, one), one)).toEqual([[0, 0, '']]);
  });
});
