/**
 * `My verdicts` in the Lists tool follows `verdictsEpoch`: it is read again when the number changes, only the
 * latest reading counts, and there is one alert at most.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WordListPanel from '../../components/WordListPanel';
import { api, ApiError } from '../../api/client';
import { answerOf } from '../verdictsApi';
import { holder, keptVerdicts, settle } from '../heldVerdicts';

const ARONI = { word: 'ARONI', score: 0 };
const PRETTY = { word: 'PRETTY', score: 95 };
const CROCI = { word: 'CROCI', score: 50 };
const NONE = 'No verdicts yet.';
const unreadable = () => new ApiError({ status: 500, message: 'file unreadable' });
const diskFull = () => new ApiError({ status: 500, message: 'disk full' });

let verdicts;
let held;

beforeEach(() => {
  verdicts = keptVerdicts([ARONI, PRETTY]);
  held = holder();
  vi.spyOn(api, 'getWordlists').mockResolvedValue({ wordlists: [], categories: {}, tags: {} });
});
afterEach(async () => {
  await held.releaseAll();
  verdicts.restore();
  vi.restoreAllMocks();
});

/** Every reading from now waits for the test. */
function heldReadings() {
  const readings = [];
  verdicts.getVerdicts.mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        readings.push({
          give: (lines) => act(async () => resolve(answerOf(lines))),
          fail: () => act(async () => reject(unreadable())),
        });
      })
  );
  return readings;
}

/** Opens the panel; `bump` moves `verdictsEpoch`, as a change elsewhere does, and `again` renders with the same one. */
async function open() {
  const user = userEvent.setup();
  let epoch = 0;
  const { rerender } = render(<WordListPanel verdictsEpoch={epoch} />);
  const mine = within(await screen.findByRole('region', { name: 'My verdicts' }));
  await settle();
  const again = async () => {
    rerender(<WordListPanel verdictsEpoch={epoch} />);
    await settle();
  };
  const bump = async () => {
    epoch += 1;
    await again();
  };
  const remove = async (word) => {
    await user.click(mine.getByRole('button', { name: `Remove ${word}` }));
    await settle();
  };
  return { user, mine, again, bump, remove };
}
const shown = (mine) => mine.queryAllByRole('listitem').map((line) => line.querySelector('span').textContent);
const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent);

describe('My verdicts and verdictsEpoch', () => {
  it('is read when the panel opens and again each time the number changes', async () => {
    const { bump } = await open();
    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(1);

    await bump();
    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(2);
    await bump();
    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(3);
  });

  it('is not read again when the panel renders again with the same number (guard)', async () => {
    const { again } = await open();

    await again();
    await again();

    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(1);
  });

  it('the lines read replace those shown', async () => {
    const { mine, bump } = await open();
    expect(shown(mine)).toEqual(['ARONI;0', 'PRETTY;95']);

    verdicts.write([CROCI]);
    await bump();
    expect(shown(mine)).toEqual(['CROCI;50']);

    verdicts.write([]);
    await bump();
    expect(shown(mine)).toEqual([]);
    expect(mine.getByText(NONE)).toBeInTheDocument();
  });
});

describe('the order of readings and changes', () => {
  it('an older reading that arrives after a later one changes nothing', async () => {
    const readings = heldReadings();
    const { mine, bump } = await open();
    await bump();
    expect(readings).toHaveLength(2);

    await readings[1].give([CROCI]);
    await readings[0].give([ARONI]);

    expect(shown(mine)).toEqual(['CROCI;50']);
  });

  it('an older reading that arrives before the later one is not shown', async () => {
    const readings = heldReadings();
    const { mine, bump } = await open();
    await bump();
    expect(readings).toHaveLength(2);

    await readings[0].give([ARONI]);
    expect(shown(mine)).toEqual([]);
    await readings[1].give([CROCI]);

    expect(shown(mine)).toEqual(['CROCI;50']);
  });

  it('an older reading that fails after a later one has arrived shows no alert', async () => {
    const readings = heldReadings();
    const { mine, bump } = await open();
    await bump();
    expect(readings).toHaveLength(2);

    await readings[1].give([CROCI]);
    await readings[0].fail();

    expect(alerts()).toEqual([]);
    expect(shown(mine)).toEqual(['CROCI;50']);
  });

  it('a reading that began before a change was made does not replace the lines of its answer', async () => {
    const { mine, bump, remove } = await open();
    const readings = heldReadings();
    await bump();
    expect(readings).toHaveLength(1);
    await remove('ARONI');
    expect(shown(mine)).toEqual(['PRETTY;95']);

    await readings[0].give([ARONI, PRETTY]);

    expect(shown(mine)).toEqual(['PRETTY;95']);
  });

  it('a reading that began while a change was unanswered does not replace the lines of its answer', async () => {
    const gate = held.holdNext(verdicts.removeVerdict);
    const { mine, bump, remove } = await open();
    await remove('ARONI');
    const readings = heldReadings();
    await bump();
    expect(readings).toHaveLength(1);
    await gate.answer();
    await settle();
    expect(shown(mine)).toEqual(['PRETTY;95']);

    await readings[0].give([ARONI, PRETTY]);

    expect(shown(mine)).toEqual(['PRETTY;95']);
  });

  it('a reading that began after a change was answered does replace its lines', async () => {
    const { mine, bump, remove } = await open();
    await remove('ARONI');
    expect(shown(mine)).toEqual(['PRETTY;95']);

    verdicts.write([PRETTY, CROCI]);
    await bump();

    expect(shown(mine)).toEqual(['PRETTY;95', 'CROCI;50']);
  });
});

describe('the one alert', () => {
  it('a failed change keeps its message when the list is then read, and the lines are replaced', async () => {
    verdicts.removeVerdict.mockRejectedValue(diskFull());
    const { mine, bump, remove } = await open();
    await remove('ARONI');
    expect(alerts()).toEqual(['disk full']);

    verdicts.write([CROCI]);
    await bump();

    expect(shown(mine)).toEqual(['CROCI;50']);
    expect(alerts()).toEqual(['disk full']);
  });

  it('a failed change keeps its message when that reading fails too', async () => {
    verdicts.removeVerdict.mockRejectedValue(diskFull());
    const { mine, bump, remove } = await open();
    await remove('ARONI');
    verdicts.getVerdicts.mockRejectedValue(unreadable());

    await bump();

    expect(verdicts.getVerdicts).toHaveBeenCalledTimes(2);
    expect(alerts()).toEqual(['disk full']);
    expect(shown(mine)).toEqual(['ARONI;0', 'PRETTY;95']);
  });

  it('a failed reading says why and leaves the lines; the next successful one clears it', async () => {
    const { mine, bump } = await open();
    const read = verdicts.getVerdicts.getMockImplementation();
    verdicts.getVerdicts.mockRejectedValueOnce(unreadable()).mockImplementation(read);

    await bump();
    expect(alerts()).toEqual(['file unreadable']);
    expect(shown(mine)).toEqual(['ARONI;0', 'PRETTY;95']);

    await bump();
    expect(alerts()).toEqual([]);
  });

  it('a first reading that failed is cleared by the next successful one, which shows the lines', async () => {
    const read = verdicts.getVerdicts.getMockImplementation();
    verdicts.getVerdicts.mockRejectedValueOnce(unreadable()).mockImplementation(read);
    const { mine, bump } = await open();
    expect(alerts()).toEqual(['file unreadable']);

    await bump();

    expect(shown(mine)).toEqual(['ARONI;0', 'PRETTY;95']);
    expect(alerts()).toEqual([]);
  });

  it('a line that cannot be read, typed after a reading failed, leaves one alert (guard)', async () => {
    verdicts.getVerdicts.mockRejectedValue(unreadable());
    const { user, mine } = await open();

    await user.type(mine.getByRole('textbox', { name: 'Word and score' }), 'PRETTY{Enter}');

    expect(alerts()).toHaveLength(1);
  });

  it('a change that fails after a reading failed leaves one alert, its own, kept from then on', async () => {
    verdicts.removeVerdict.mockRejectedValue(diskFull());
    const { bump, remove } = await open();
    const read = verdicts.getVerdicts.getMockImplementation();
    verdicts.getVerdicts.mockRejectedValueOnce(unreadable()).mockImplementation(read);
    await bump();
    expect(alerts()).toEqual(['file unreadable']);

    await remove('ARONI');
    expect(alerts()).toEqual(['disk full']);
    await bump();

    expect(alerts()).toEqual(['disk full']);
  });
});
