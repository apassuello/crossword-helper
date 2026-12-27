/**
 * The block under the grid on its own (docs/superpowers/plans/2026-12-26-procedure-visible.md,
 * item 10 and "The names the tests use"). The answers are written by hand.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProcedureBlock from '../ProcedureBlock';

// Item 7 of the page: the guide's weather grid in the middle of the fill.
const FILL = {
  step: 'fill',
  text: 'Next: fill. The tightest entry is 56 Down, 1 word left.',
  note: 'fill-order',
  steps: {
    current: { step: 'fill', title: 'Fill the grid', progress: '17 squares left' },
    following: { step: 'review', title: 'Review the full grid' },
    pool: { on_grid: 0, total: 5 },
  },
};
const withSteps = (steps, over = {}) => ({ ...FILL, ...over, steps: { ...FILL.steps, ...steps } });

const block = () => screen.getByRole('group', { name: 'Where you are' });
const clean = (el) => el.textContent.replace(/\s+/g, ' ').trim();
/** The rows as [term, text] pairs, in order. */
const rows = () =>
  Array.from(block().querySelectorAll('dt')).map((term) => {
    expect(term.nextElementSibling?.tagName).toBe('DD');
    return [clean(term), clean(term.nextElementSibling)];
  });
const show = (line, current = true) => render(<ProcedureBlock line={line} current={current} />);

describe('ProcedureBlock', () => {
  it('has three rows: the current step with progress and pool, now, and the next step', () => {
    show(FILL);
    expect(rows()).toEqual([
      ['Current step', 'Fill the grid. 17 squares left. Pool: 0 of 5 on the grid.'],
      ['Now', 'Fill. The tightest entry is 56 Down, 1 word left.'],
      ['Next step', 'Review the full grid'],
    ]);
  });

  it('says nothing of a pool when there is none', () => {
    show(withSteps({ pool: null }));
    expect(rows()[0]).toEqual(['Current step', 'Fill the grid. 17 squares left.']);
  });

  it('gives the title and its full stop when there is no progress', () => {
    show(
      withSteps(
        {
          current: { step: 'theme', title: 'Enter the theme', progress: null },
          following: { step: 'place', title: 'Place the theme' },
          pool: null,
        },
        { step: 'theme', text: 'Next: a theme. Add its entries under Theme, or start on the black squares.' }
      )
    );
    expect(rows()).toEqual([
      ['Current step', 'Enter the theme.'],
      ['Now', 'A theme. Add its entries under Theme, or start on the black squares.'],
      ['Next step', 'Place the theme'],
    ]);
  });

  it('puts the pool after the title when there is a pool and no progress', () => {
    show(withSteps({ current: { step: 'review', title: 'Review the full grid', progress: null } }));
    expect(rows()[0]).toEqual(['Current step', 'Review the full grid. Pool: 0 of 5 on the grid.']);
  });

  it('leaves the Next step row out when there is no following step', () => {
    show(
      withSteps(
        {
          current: { step: 'review', title: 'Review the full grid', progress: null },
          following: null,
          pool: null,
        },
        { step: 'review', text: 'Next: review the full grid.' }
      )
    );
    expect(rows()).toEqual([
      ['Current step', 'Review the full grid.'],
      ['Now', 'Review the full grid.'],
    ]);
    expect(screen.queryByText('Next step')).toBeNull();
  });

  it('is nothing without a line', () => {
    const { container } = show(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('is nothing for a line without steps', () => {
    const { steps: _steps, ...line } = FILL;
    const { container } = show(line);
    expect(container).toBeEmptyDOMElement();
  });

  it('is aria-busy while it is asked for again, and not once it is current', () => {
    const view = show(FILL, false);
    expect(block()).toHaveAttribute('aria-busy', 'true');
    view.rerender(<ProcedureBlock line={FILL} current />);
    expect(block()).not.toHaveAttribute('aria-busy', 'true');
  });

  it('is no live region', () => {
    const { container } = show(FILL);
    expect(block()).toBeInTheDocument();
    expect(container.querySelector('[aria-live]:not([aria-live="off"])')).toBeNull();
    for (const role of ['status', 'alert', 'log', 'marquee', 'timer']) {
      expect(screen.queryByRole(role)).toBeNull();
    }
  });
});
