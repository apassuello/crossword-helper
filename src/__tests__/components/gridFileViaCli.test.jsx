// #114: the Import and Export panels hold no grid-file validator or serializer. Import sends the
// file's text to the CLI (`api.importGrid`) and shows its reply; Export's JSON file is the CLI's
// text (`api.exportGrid`), downloaded as it is. The CLI's own rules are pinned in
// cli/tests/unit/test_grid_file.py; these pin what the panels do with each reply.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ImportPanel from '../../components/ImportPanel';
import ExportPanel from '../../components/ExportPanel';
import { http, HttpResponse } from 'msw';
import { api, ApiError } from '../../api/client';
import { server } from '../fixtures/apiMocks';
import { captureDownloads, readBlob, deferred, inAct } from '../importExportHelpers';

const errorText = () => document.querySelector('.error-message')?.textContent;
const IMPORT_BTN = { name: /import grid/i };

const GRID = [['C', 'A', 'T'], ['.', '#', '.'], ['.', '.', '.']];
const REPLY = { size: 3, grid: GRID };

// Theme marks (novice-readiness spec, section 3.10): the squares of `cells` holding `isThemeLocked`.
const markedSquares = (cells) =>
  cells.flatMap((row, r) => row.flatMap((cell, c) => (cell.isThemeLocked ? [[r, c]] : [])));
const byRowThenCol = (pairs) => [...pairs].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

afterEach(() => vi.restoreAllMocks());

const renderImport = () => {
  const onImport = vi.fn();
  render(<ImportPanel onImport={onImport} currentGridSize={3} />);
  return { onImport, user: userEvent.setup() };
};

const pasteAndValidate = async (user, text) => {
  await user.click(screen.getByRole('button', { name: /paste json/i }));
  fireEvent.change(screen.getByLabelText(/paste json data/i), { target: { value: text } });
  await inAct(() => user.click(screen.getByRole('button', { name: /validate json/i })));
};

describe('ImportPanel checks the file with the CLI (#114)', () => {
  it('sends the pasted text exactly, unparsed', async () => {
    const spy = vi.spyOn(api, 'importGrid').mockResolvedValue(REPLY);
    const { user } = renderImport();
    const text = '  {"size": 3, "grid": "anything"}  ';
    await pasteAndValidate(user, text);
    expect(spy).toHaveBeenCalledWith({ text });
  });

  it('a valid reply shows the preview from the reply, and Import applies the reply grid', async () => {
    vi.spyOn(api, 'importGrid').mockResolvedValue(REPLY);
    const { user, onImport } = renderImport();
    await pasteAndValidate(user, '{}');
    expect(await screen.findByText(/Size: 3×3/)).toBeInTheDocument();
    expect(screen.getByText(/Filled: 3/)).toBeInTheDocument();
    await inAct(() => user.click(screen.getByRole('button', IMPORT_BTN)));
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const arg = onImport.mock.calls[0][0];
    expect(arg.size).toBe(3);
    expect(arg.grid[0].map((c) => c.letter)).toEqual(['C', 'A', 'T']);
    expect(arg.grid[1][1].isBlack).toBe(true);
    expect(arg.clues).toEqual({});
  });

  const importedGrid = async (reply) => {
    vi.spyOn(api, 'importGrid').mockResolvedValue(reply);
    const { user, onImport } = renderImport();
    await pasteAndValidate(user, '{}');
    await inAct(() => user.click(screen.getByRole('button', IMPORT_BTN)));
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1), { timeout: 2000 });
    return onImport.mock.calls[0][0].grid;
  };
  const MARKABLE = [['C', 'A', 'T'], ['O', '.', '#'], ['W', '.', '.']];

  it('the imported cells have `isThemeLocked` true exactly at the reply `theme_cells`', async () => {
    const theme_cells = [[0, 1], [0, 2], [1, 0]];
    const grid = await importedGrid({ size: 3, grid: MARKABLE, theme_cells });
    expect(markedSquares(grid)).toStrictEqual(theme_cells);
    expect(theme_cells.map(([r, c]) => grid[r][c].isThemeLocked)).toStrictEqual([true, true, true]);
    expect(grid.map((row) => row.map((cell) => cell.letter))).toStrictEqual([
      ['C', 'A', 'T'], ['O', '', ''], ['W', '', ''],
    ]);
  });

  it('a reply with no `theme_cells` marks no square', async () => {
    const grid = await importedGrid({ size: 3, grid: MARKABLE });
    expect(markedSquares(grid)).toStrictEqual([]);
  });

  it('a 400 shows the CLI message exactly, and offers no Import', async () => {
    vi.spyOn(api, 'importGrid').mockRejectedValue(
      new ApiError({ status: 400, code: 'INVALID_GRID', message: 'Invalid grid size: 2. Must be between 3 and 25.' })
    );
    const { user } = renderImport();
    await pasteAndValidate(user, '{}');
    await waitFor(() => expect(errorText()).toBe('Error: Invalid grid size: 2. Must be between 3 and 25.'));
    expect(screen.queryByRole('button', IMPORT_BTN)).toBeNull();
  });

  it('any other failure shows `Could not check the file: <message>.`', async () => {
    vi.spyOn(api, 'importGrid').mockRejectedValue(
      new ApiError({ status: 0, code: 'NETWORK', message: 'Failed to fetch' })
    );
    const { user } = renderImport();
    await pasteAndValidate(user, '{}');
    await waitFor(() => expect(errorText()).toBe('Error: Could not check the file: Failed to fetch.'));
  });

  it('an older check that answers last never replaces the newer one', async () => {
    // Paste Validate is disabled while its check runs, but the file tab is not: a file chosen
    // meanwhile starts a second check.
    const first = deferred();
    const second = deferred();
    const spy = vi
      .spyOn(api, 'importGrid')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { user } = renderImport();
    await pasteAndValidate(user, '{"first": 1}');
    await user.click(screen.getByRole('button', { name: /upload file/i }));
    const file = new File(['{"second": 2}'], 'second.json', { type: 'application/json' });
    await inAct(() => fireEvent.change(screen.getByLabelText(/choose json file/i), { target: { files: [file] } }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy.mock.calls[1][0]).toEqual({ text: '{"second": 2}' });
    await inAct(() => second.resolve({ size: 4, grid: Array.from({ length: 4 }, () => ['.', '.', '.', '.']) }));
    expect(await screen.findByText(/Size: 4×4/)).toBeInTheDocument();
    await inAct(() => first.resolve(REPLY));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText(/Size: 4×4/)).toBeInTheDocument();
    expect(screen.queryByText(/Size: 3×3/)).toBeNull();
  });

  it('a reply that lands while a newer file is still being read is dropped (PR 142 review)', async () => {
    // File A's check is in flight; file B is picked and its read has not finished. A's reply
    // must not show A's preview or offer A for import.
    const first = deferred();
    const spy = vi.spyOn(api, 'importGrid').mockReturnValueOnce(first.promise);
    const realRead = FileReader.prototype.readAsText;
    const held = [];
    vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (blob) {
      if (blob.name === 'b.json') held.push(this);
      else realRead.call(this, blob);
    });
    const { user } = renderImport();
    await user.click(screen.getByRole('button', { name: /upload file/i }));
    const input = screen.getByLabelText(/choose json file/i);
    const a = new File(['{"a": 1}'], 'a.json', { type: 'application/json' });
    await inAct(() => fireEvent.change(input, { target: { files: [a] } }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    const b = new File(['{"b": 2}'], 'b.json', { type: 'application/json' });
    await inAct(() => fireEvent.change(input, { target: { files: [b] } }));
    expect(held).toHaveLength(1);
    await inAct(() => first.resolve(REPLY));
    expect(screen.queryByText(/Size: 3×3/)).toBeNull();
    expect(screen.queryByRole('button', IMPORT_BTN)).toBeNull();
  });

  it('an older check that fails last never shows its error over the newer preview', async () => {
    const first = deferred();
    vi.spyOn(api, 'importGrid')
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(REPLY);
    const { user } = renderImport();
    await pasteAndValidate(user, '{"first": 1}');
    await user.click(screen.getByRole('button', { name: /upload file/i }));
    const file = new File(['{}'], 'second.json', { type: 'application/json' });
    await inAct(() => fireEvent.change(screen.getByLabelText(/choose json file/i), { target: { files: [file] } }));
    expect(await screen.findByText(/Size: 3×3/)).toBeInTheDocument();
    await inAct(() => first.reject(new ApiError({ status: 400, code: 'INVALID_GRID', message: 'stale refusal' })));
    await new Promise((r) => setTimeout(r, 50));
    expect(errorText()).toBeUndefined();
  });
});

describe('ExportPanel JSON comes from the CLI (#114)', () => {
  const props = {
    grid: [
      [{ letter: 'C' }, { letter: 'A' }, { letter: 'T' }],
      [{ letter: '' }, { isBlack: true }, { letter: '' }],
      [{ letter: '' }, { letter: '' }, { letter: '' }],
    ],
    gridSize: 3,
    numbering: { '0,0': 1 },
    clues: { '0,0,across': { text: 'Feline', answer: 'CAT' } },
  };
  const CONTENT = '{\n  "written": "by the CLI"\n}\n';

  it('sends {size, grid, clues} and downloads the reply content byte for byte', async () => {
    const spy = vi.spyOn(api, 'exportGrid').mockResolvedValue({ content: CONTENT });
    const downloads = captureDownloads();
    try {
      const user = userEvent.setup();
      render(<ExportPanel {...props} />);
      await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
      await waitFor(() => expect(downloads.blobs).toHaveLength(1));
      expect(spy).toHaveBeenCalledWith({ size: 3, grid: GRID, clues: props.clues });
      expect(await readBlob(downloads.blobs[0])).toBe(CONTENT);
    } finally {
      downloads.restore();
    }
  });

  it('the JSON preview shows the reply content', async () => {
    vi.spyOn(api, 'exportGrid').mockResolvedValue({ content: CONTENT });
    const user = userEvent.setup();
    render(<ExportPanel {...props} />);
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    expect(await screen.findByText(/written/)).toHaveTextContent('"written": "by the CLI"');
  });

  it('a 400 shows the CLI message, downloads nothing, and the button comes back', async () => {
    vi.spyOn(api, 'exportGrid').mockRejectedValue(
      new ApiError({ status: 400, code: 'INVALID_GRID', message: 'Invalid clue "9,9,across": bad' })
    );
    const downloads = captureDownloads();
    try {
      const user = userEvent.setup();
      render(<ExportPanel {...props} />);
      await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
      await waitFor(() => expect(errorText()).toBe('Error: Invalid clue "9,9,across": bad'));
      expect(downloads.blobs).toHaveLength(0);
      expect(screen.getByRole('button', { name: /^export$/i })).toBeEnabled();
    } finally {
      downloads.restore();
    }
  });

  it('any other failure shows `Could not export the grid: <message>.`, and the next try clears it', async () => {
    const spy = vi
      .spyOn(api, 'exportGrid')
      .mockRejectedValueOnce(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Grid export failed' }))
      .mockResolvedValueOnce({ content: CONTENT });
    const downloads = captureDownloads();
    try {
      const user = userEvent.setup();
      render(<ExportPanel {...props} />);
      await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
      await waitFor(() => expect(errorText()).toBe('Error: Could not export the grid: Grid export failed.'));
      await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
      await waitFor(() => expect(downloads.blobs).toHaveLength(1));
      expect(errorText()).toBeUndefined();
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      downloads.restore();
    }
  });

  it('a JSON preview that answers after a Text preview does not replace it (PR 142 review)', async () => {
    const pending = deferred();
    vi.spyOn(api, 'exportGrid').mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    render(<ExportPanel {...props} />);
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    await user.selectOptions(screen.getByLabelText(/export format/i), 'text');
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    const textPreview = document.querySelector('.preview-content').textContent;
    expect(textPreview).toMatch(/Crossword Puzzle/);
    await inAct(() => pending.resolve({ content: CONTENT }));
    expect(document.querySelector('.preview-content').textContent).toBe(textPreview);
  });

  it('an older JSON preview that fails last neither shows its error nor clears the newer preview', async () => {
    const older = deferred();
    vi.spyOn(api, 'exportGrid')
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce({ content: CONTENT });
    const user = userEvent.setup();
    render(<ExportPanel {...props} />);
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    expect(document.querySelector('.preview-content').textContent).toBe(CONTENT);
    await inAct(() =>
      older.reject(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'late' }))
    );
    expect(errorText()).toBeUndefined();
    expect(document.querySelector('.preview-content').textContent).toBe(CONTENT);
  });

  it('a refused JSON preview shows the message and no preview', async () => {
    vi.spyOn(api, 'exportGrid').mockRejectedValue(
      new ApiError({ status: 400, code: 'INVALID_GRID', message: 'refused' })
    );
    const user = userEvent.setup();
    render(<ExportPanel {...props} />);
    await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
    expect(errorText()).toBe('Error: refused');
    expect(document.querySelector('.preview-content')).toBeNull();
  });

  // Milestone 1, Task 3 (spec section 3, Decision 6). The panel is given the document's set as
  // `theme`, as it is given `clues`; what the request carries is read off the request body.
  describe('the theme set (milestone 1, Task 3)', () => {
    const THEME = { entries: [{ text: 'TINAFEY' }, { text: 'AMYPOEHLER' }] };
    let bodies;
    beforeEach(() => {
      bodies = [];
      server.use(
        http.post('/api/grid/export', async ({ request }) => {
          const body = await request.json();
          bodies.push(body);
          return HttpResponse.json({ content: '{}\n' });
        })
      );
    });

    const exportJson = async (extraProps) => {
      const downloads = captureDownloads();
      try {
        const user = userEvent.setup();
        render(<ExportPanel {...props} {...extraProps} />);
        await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
        await waitFor(() => expect(downloads.blobs).toHaveLength(1));
      } finally {
        downloads.restore();
      }
    };

    it('the JSON export request carries `theme` equal to the document\'s set', async () => {
      await exportJson({ theme: THEME });
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toHaveProperty('theme');
      expect(bodies[0].theme).toStrictEqual(THEME);
    });

    it('the JSON preview request carries it too', async () => {
      const user = userEvent.setup();
      render(<ExportPanel {...props} theme={THEME} />);
      await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toHaveProperty('theme');
      expect(bodies[0].theme).toStrictEqual(THEME);
    });

    it('with no set, the request has no `theme` key', async () => {
      await exportJson({});
      expect(bodies).toHaveLength(1);
      expect('theme' in bodies[0]).toBe(false);
    });

    it('the text export makes no request and does not print the set', async () => {
      const downloads = captureDownloads();
      try {
        const user = userEvent.setup();
        render(<ExportPanel {...props} theme={THEME} />);
        await user.selectOptions(screen.getByLabelText(/export format/i), 'text');
        await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
        await waitFor(() => expect(downloads.blobs).toHaveLength(1), { timeout: 3000 });
        expect(await readBlob(downloads.blobs[0])).not.toMatch(/TINAFEY|AMYPOEHLER/);
        expect(bodies).toHaveLength(0);
      } finally {
        downloads.restore();
      }
    });
  });

  describe('theme marks (novice-readiness spec 3.10)', () => {
    let bodies;
    beforeEach(() => {
      bodies = [];
      server.use(
        http.post('/api/grid/export', async ({ request }) => {
          bodies.push(await request.json());
          return HttpResponse.json({ content: '{}\n' });
        })
      );
    });

    const exportJson = async (extraProps) => {
      const downloads = captureDownloads();
      try {
        const user = userEvent.setup();
        render(<ExportPanel {...props} {...extraProps} />);
        await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
        await waitFor(() => expect(downloads.blobs).toHaveLength(1));
      } finally {
        downloads.restore();
      }
    };

    const marked = (letter) => ({ letter, isThemeLocked: true });
    // Marked and unmarked letters, a marked empty square and a marked black square.
    const markedGrid = [
      [{ letter: 'C' }, marked('A'), marked('T')],
      [marked('O'), marked(''), { isBlack: true, isThemeLocked: true, letter: '' }],
      [{ letter: 'W' }, { letter: '' }, { letter: '' }],
    ];
    const LETTERED_MARKS = [[0, 1], [0, 2], [1, 0]];

    it('the JSON export request holds `theme_cells` for the marked squares that hold a letter', async () => {
      await exportJson({ grid: markedGrid });
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toHaveProperty('theme_cells');
      expect(byRowThenCol(bodies[0].theme_cells)).toStrictEqual(LETTERED_MARKS);
    });

    it('the JSON preview request holds `theme_cells` too', async () => {
      const user = userEvent.setup();
      render(<ExportPanel {...props} grid={markedGrid} />);
      await inAct(() => user.click(screen.getByRole('button', { name: /preview/i })));
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toHaveProperty('theme_cells');
      expect(byRowThenCol(bodies[0].theme_cells)).toStrictEqual(LETTERED_MARKS);
    });

    it('a mark on an empty square is left out of `theme_cells`', async () => {
      const grid = [
        [marked('C'), { letter: 'A' }, { letter: 'T' }],
        [{ letter: '' }, { isBlack: true }, marked('')],
        [{ letter: '' }, { letter: '' }, { letter: '' }],
      ];
      await exportJson({ grid });
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toHaveProperty('theme_cells');
      expect(bodies[0].theme_cells).toStrictEqual([[0, 0]]);
    });

    it('with no square marked, the request has no `theme_cells` key', async () => {
      await exportJson({});
      expect(bodies).toHaveLength(1);
      expect('theme_cells' in bodies[0]).toBe(false);
    });

    it('with only an empty square marked, the request has no `theme_cells` key', async () => {
      const grid = [
        [{ letter: 'C' }, { letter: 'A' }, { letter: 'T' }],
        [marked(''), { isBlack: true }, { letter: '' }],
        [{ letter: '' }, { letter: '' }, { letter: '' }],
      ];
      await exportJson({ grid });
      expect(bodies).toHaveLength(1);
      expect('theme_cells' in bodies[0]).toBe(false);
    });
  });
});

describe('ExportPanel printable pages come from the CLI', () => {
  const props = {
    grid: [
      [{ letter: 'C' }, { letter: 'A' }, { letter: 'T' }],
      [{ letter: '' }, { isBlack: true }, { letter: '' }],
      [{ letter: '' }, { letter: '' }, { letter: '' }],
    ],
    gridSize: 3,
    clues: { '0,0,across': { text: 'Feline', answer: 'CAT' } },
    theme: { title: 'Pets', entries: [] },
  };
  const PAGE = '<!DOCTYPE html>\n<p>by the CLI</p>\n';
  let downloads;
  let names;
  beforeEach(() => {
    downloads = captureDownloads();
    names = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      names.push(this.download);
    });
  });
  afterEach(() => downloads.restore());

  const exportAs = async (user, format) => {
    await user.selectOptions(screen.getByLabelText(/export format/i), format);
    await inAct(() => user.click(screen.getByRole('button', { name: /^export$/i })));
  };

  it.each([
    ['Puzzle (printable)', false, 'crossword-puzzle.html'],
    ['Solution (printable)', true, 'crossword-solution.html'],
  ])('%s sends the document and downloads the page as it is', async (option, solution, file) => {
    const bodies = [];
    server.use(
      http.post('/api/grid/export', async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ content: PAGE, warnings: [] });
      })
    );
    render(<ExportPanel {...props} />);
    await exportAs(userEvent.setup(), option);
    await waitFor(() => expect(downloads.blobs).toHaveLength(1));
    expect(bodies).toStrictEqual([
      { size: 3, grid: GRID, clues: props.clues, theme: props.theme, format: 'html', solution },
    ]);
    expect(await readBlob(downloads.blobs[0])).toBe(PAGE);
    expect(names).toStrictEqual([file]);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('names the entries to look at after the download, until the next export', async () => {
    vi.spyOn(api, 'exportGrid')
      .mockResolvedValueOnce({ content: PAGE, warnings: ['No clue: 3 Across.', 'Clue written for other letters: 1 Down.'] })
      .mockResolvedValueOnce({ content: PAGE, warnings: [] });
    const user = userEvent.setup();
    render(<ExportPanel {...props} />);
    await exportAs(user, 'Puzzle (printable)');
    await waitFor(() => expect(downloads.blobs).toHaveLength(1));
    const shown = Array.from(screen.getByRole('status').querySelectorAll('li')).map((el) => el.textContent);
    expect(shown).toStrictEqual(['No clue: 3 Across.', 'Clue written for other letters: 1 Down.']);
    await exportAs(user, 'Puzzle (printable)');
    await waitFor(() => expect(downloads.blobs).toHaveLength(2));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a refusal shows the CLI message and downloads nothing', async () => {
    vi.spyOn(api, 'exportGrid').mockRejectedValue(
      new ApiError({ status: 400, code: 'INVALID_GRID', message: 'Invalid clue "9,9,across": bad' })
    );
    render(<ExportPanel {...props} />);
    await exportAs(userEvent.setup(), 'Solution (printable)');
    await waitFor(() => expect(errorText()).toBe('Error: Invalid clue "9,9,across": bad'));
    expect(downloads.blobs).toHaveLength(0);
  });
});
