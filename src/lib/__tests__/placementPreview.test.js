import { describe, it, expect } from 'vitest';
import { placementPreviewOf } from '../placementPreview';

const at = (over) => ({ word: 'CAT', row: 1, col: 2, direction: 'across', added_black_squares: [], ...over });

describe('placementPreviewOf', () => {
  it('maps each square of a word running across to its letter', () => {
    expect([...placementPreviewOf(at()).letters]).toEqual([['1-2', 'C'], ['1-3', 'A'], ['1-4', 'T']]);
  });

  it('maps each square of a word running down to its letter', () => {
    expect([...placementPreviewOf(at({ direction: 'down' })).letters]).toEqual([['1-2', 'C'], ['2-2', 'A'], ['3-2', 'T']]);
  });

  it('holds the black squares the suggestion says it adds', () => {
    expect([...placementPreviewOf(at({ added_black_squares: [[1, 5], [3, 1]] })).blacks]).toEqual(['1-5', '3-1']);
  });

  it('is null without a suggestion', () => {
    expect(placementPreviewOf(null)).toBeNull();
  });
});
