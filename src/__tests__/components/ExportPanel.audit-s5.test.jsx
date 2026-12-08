/**
 * Audit S5-4 (docs/dev/audit/ledger.md): the HTML export numbers its cells from
 * the grid it is handed, not from a separate numbering map. useNumbering's
 * exposed map changes only on a successful server reconcile, so after a failed
 * renumber, or inside the 150ms debounce, it names the previous layout's cells
 * while the grid already carries the numbers shown on screen.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExportPanel from '../../components/ExportPanel';
import { numberedGrid } from '../fixtures/gridFixtures';
import { captureDownloads, readBlob, inAct } from '../importExportHelpers';

describe('ExportPanel HTML numbering (audit S5-4)', () => {
  let downloads;
  beforeEach(() => {
    downloads = captureDownloads();
  });
  afterEach(() => downloads.restore());

  it('numbers the HTML from the grid cells, not from a separate map', async () => {
    const user = userEvent.setup();
    render(<ExportPanel grid={numberedGrid} gridSize={15} clues={{}} />);
    await user.selectOptions(screen.getByLabelText(/export format/i), 'html');
    await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
    await waitFor(() => expect(downloads.blobs).toHaveLength(1));
    const html = await readBlob(downloads.blobs[0]);

    const numbers = [...html.matchAll(/<span class="number">(\d+)<\/span>/g)].map((m) => Number(m[1]));
    const expected = numberedGrid.flat().filter((c) => c.number != null).map((c) => c.number);
    expect(numbers).toEqual(expected);
  });
});
