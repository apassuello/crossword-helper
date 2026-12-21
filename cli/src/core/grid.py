"""
Grid data structure for crossword puzzles.

Uses a NumPy int8 array for O(1) cell access and enforces grid-size constraints. The
following constraints are opt-in, not automatic -- see each method's docstring:
- 180° rotational symmetry (default; `set_black_square(..., enforce_symmetry=False)` opts out)
- Minimum 3-letter words
- All white squares must be connected (NOT enforced by Grid itself; GridValidator._check_connectivity
  applies this as a separate, opt-in check -- see validator.py)
- Standard sizes: 11×11, 15×15, 21×21
"""

from typing import Dict, List, Optional, Set, Tuple

import numpy as np

from .cell_types import BLACK_CELL as BLACK_STR  # '#'
from .cell_types import EMPTY_CELL as EMPTY_STR  # '.'
from .cell_types import WILDCARD  # '?'
from .cell_types import is_black, is_empty

# Cell encoding constants for NumPy array
BLACK_SQUARE = -1  # Internal encoding for black squares
EMPTY_CELL = 0  # Internal encoding for empty cells


class Grid:
    """Crossword grid with NumPy backing and constraint enforcement."""

    def __init__(self, size: int, validate_size: bool = True):
        """
        Initialize empty grid.

        Args:
            size: Grid dimension (11, 15, or 21 for standard grids)
            validate_size: If True, enforce standard sizes (default: True)

        Raises:
            ValueError: If size is not valid and validate_size is True
        """
        if validate_size and size not in [11, 15, 21]:
            raise ValueError(f"Grid size must be 11, 15, or 21, got {size}")

        self.size = size
        # Initialize with all empty cells
        self.cells = np.zeros((size, size), dtype=np.int8)
        self._numbering: Optional[Dict[Tuple[int, int], int]] = None
        # Track locked cells (theme word cells that cannot be overwritten)
        self.locked_cells: Set[Tuple[int, int]] = set()

    def set_black_square(self, row: int, col: int, enforce_symmetry: bool = True):
        """
        Set a black square at position.

        Args:
            row: Row index (0-based)
            col: Column index (0-based)
            enforce_symmetry: If True, also set symmetric position

        A locked cell is never blacked out: the call raises when the cell is
        locked or, with ``enforce_symmetry``, when its 180° partner is, before
        either cell is written (novice-readiness spec 0.2.4 §2.1 (D2)).

        Raises:
            ValueError: If position is out of bounds, or the cell (or its
                symmetric partner, when enforced) is locked
        """
        self._validate_position(row, col)

        if (row, col) in self.locked_cells:
            raise ValueError(f"Cannot place a black square on locked cell ({row}, {col})")
        if enforce_symmetry:
            partner = (self.size - 1 - row, self.size - 1 - col)
            if partner in self.locked_cells:
                raise ValueError(f"Cannot place a black square at ({row}, {col}): its symmetric partner {partner} is locked")

        self.cells[row, col] = BLACK_SQUARE

        if enforce_symmetry:
            # 180° rotation: (row, col) → (size-1-row, size-1-col)
            sym_row = self.size - 1 - row
            sym_col = self.size - 1 - col
            self.cells[sym_row, sym_col] = BLACK_SQUARE

        # Invalidate cached numbering
        self._numbering = None

    def open_square(self, row: int, col: int) -> None:
        """
        Make the black square at position an empty one. Its 180° partner is left as it is.

        Raises:
            ValueError: If position is out of bounds or the square is not black
        """
        self._validate_position(row, col)
        if not self.is_black(row, col):
            raise ValueError(f"Cannot open ({row}, {col}): it is not a black square")
        self.cells[row, col] = EMPTY_CELL
        self._numbering = None

    def set_letter(self, row: int, col: int, letter: str, lock: bool = False):
        """
        Set a letter at position.

        Args:
            row: Row index (0-based)
            col: Column index (0-based)
            letter: Single letter A-Z
            lock: If True, lock this cell so it cannot be overwritten

        A locked cell keeps its letter: setting the same letter (any case)
        succeeds, a different one raises and leaves the cell unchanged
        (novice-readiness spec 0.2.4 §2.1 (D3)).

        Raises:
            ValueError: If position is out of bounds, letter invalid, or the
                cell is locked and holds a different letter
        """
        self._validate_position(row, col)

        if len(letter) != 1 or not letter.isalpha():
            raise ValueError(f"Letter must be single character A-Z, got '{letter}'")

        upper = letter.upper()
        # len(upper) too: "ß".upper() is "SS", which sorts between "A" and "Z"
        # and then crashed ord() with a TypeError (audit S3-2).
        if len(upper) != 1 or not ("A" <= upper <= "Z"):
            raise ValueError(f"Letter must be A-Z, got '{letter}' (non-ASCII)")

        if (row, col) in self.locked_cells and self.get_cell(row, col) != upper:
            raise ValueError(f"Cannot overwrite locked cell ({row}, {col}): holds '{self.get_cell(row, col)}', got '{upper}'")

        # Encode: A=1, B=2, ..., Z=26
        self.cells[row, col] = ord(upper) - ord("A") + 1

        # Lock cell if requested (theme words)
        if lock:
            self.locked_cells.add((row, col))

        # Invalidate cached numbering
        self._numbering = None

    def get_cell(self, row: int, col: int) -> str:
        """
        Get cell contents as string.

        Args:
            row: Row index
            col: Column index

        Returns:
            '#' for black square
            '.' for empty cell
            'A'-'Z' for letters
        """
        self._validate_position(row, col)

        value = self.cells[row, col]

        if value == BLACK_SQUARE:
            return BLACK_STR  # '#'
        elif value == EMPTY_CELL:
            return EMPTY_STR  # '.'
        else:
            # Decode: 1=A, 2=B, ..., 26=Z
            return chr(value - 1 + ord("A"))

    def is_black(self, row: int, col: int) -> bool:
        """Check if position is a black square."""
        return self.cells[row, col] == BLACK_SQUARE

    def is_empty(self, row: int, col: int) -> bool:
        """Check if position is empty."""
        return self.cells[row, col] == EMPTY_CELL

    def has_letter(self, row: int, col: int) -> bool:
        """Check if position has a letter."""
        return self.cells[row, col] > 0

    def is_locked(self, row: int, col: int) -> bool:
        """
        Check if position is locked (theme word cell).

        Args:
            row: Row index (0-based)
            col: Column index (0-based)

        Returns:
            True if cell is locked, False otherwise
        """
        return (row, col) in self.locked_cells

    def get_black_squares(self) -> Set[Tuple[int, int]]:
        """Get all black square positions."""
        black_positions = set()
        for row in range(self.size):
            for col in range(self.size):
                if self.is_black(row, col):
                    black_positions.add((row, col))
        return black_positions

    def check_symmetry(self) -> bool:
        """
        Check if grid has 180° rotational symmetry.

        Returns:
            True if symmetric, False otherwise
        """
        for row in range(self.size):
            for col in range(self.size):
                sym_row = self.size - 1 - row
                sym_col = self.size - 1 - col

                # Check if black squares match
                if self.is_black(row, col) != self.is_black(sym_row, sym_col):
                    return False

        return True

    def enumerate_white_runs(self) -> List[Tuple[List[Tuple[int, int]], int, str]]:
        """
        Enumerate all maximal runs of contiguous white squares, across and down,
        with NO minimum-length filter (unlike get_word_slots, which filters
        length >= 3). Shared run-walk so callers describe the same grid
        consistently instead of hand-rolling a second walker.

        Returns:
            List of (cells, length, direction) tuples where:
            - cells: list of (row, col) positions in the run, in reading order
            - length: number of cells in the run
            - direction: 'across' or 'down'
        """
        runs = []

        # Find across runs
        for row in range(self.size):
            col = 0
            while col < self.size:
                if not self.is_black(row, col):
                    # Found start of potential run
                    cells = []

                    while col < self.size and not self.is_black(row, col):
                        cells.append((row, col))
                        col += 1

                    runs.append((cells, len(cells), "across"))
                else:
                    col += 1

        # Find down runs
        for col in range(self.size):
            row = 0
            while row < self.size:
                if not self.is_black(row, col):
                    # Found start of potential run
                    cells = []

                    while row < self.size and not self.is_black(row, col):
                        cells.append((row, col))
                        row += 1

                    runs.append((cells, len(cells), "down"))
                else:
                    row += 1

        return runs

    def get_word_slots(self, min_length: int = 3) -> List[Dict]:
        """
        Get all across and down word slots.

        Args:
            min_length: Minimum run length to include (default: 3). The default
                hides 1-2 cell runs because autofill must not treat them as
                fillable slots; validation passes min_length=1 precisely to see
                them, since a run shorter than 3 is the error it reports
                (cli/src/core/validator.py).

        Returns:
            List of word slot dictionaries with keys:
            - direction: 'across' or 'down'
            - row: Starting row
            - col: Starting column
            - length: Word length
            - pattern: Current cell values joined (e.g., 'C.T'); an empty
              square is '.', not '?'
        """
        slots = []

        for cells, length, direction in self.enumerate_white_runs():
            # Only add if length >= min_length
            if length < min_length:
                continue

            start_row, start_col = cells[0]
            pattern = "".join(self.get_cell(r, c) for (r, c) in cells)

            slots.append(
                {
                    "direction": direction,
                    "row": start_row,
                    "col": start_col,
                    "length": length,
                    "pattern": pattern,
                }
            )

        return slots

    def get_filled_words(self, min_length: int = 3) -> Set[str]:
        """
        Get the words already complete on the grid.

        A fill must not repeat one of these in another slot. A solver that
        starts its used-word set empty on a partly filled grid (a resumed pause,
        or a fill over entries the user typed) would otherwise be free to place
        a word the grid already holds.

        Args:
            min_length: Minimum slot length, as for get_word_slots (default: 3)

        Returns:
            Set of the uppercase words in every slot with no empty cell
        """
        words = set()
        for slot in self.get_word_slots(min_length):
            pattern = self.get_pattern_for_slot(slot)
            if WILDCARD not in pattern:
                words.add(pattern)
        return words

    def snapshot_slot(self, slot: Dict) -> Dict[Tuple[int, int], int]:
        """Save a slot's cells, for restore_cells to put back exactly.

        remove_word cannot undo a placement exactly: it keeps every letter a
        complete crossing uses, so undoing a word that completed a crossing
        leaves that letter on the grid. Use this pair to try a word and undo it.
        """
        across = slot["direction"] == "across"
        cells = [(slot["row"], slot["col"] + i) if across else (slot["row"] + i, slot["col"]) for i in range(slot["length"])]
        return {pos: int(self.cells[pos]) for pos in cells}

    def restore_cells(self, saved: Dict[Tuple[int, int], int]) -> None:
        """Put back cells saved by snapshot_slot."""
        for pos, value in saved.items():
            self.cells[pos] = value
        self._numbering = None

    def get_crossing_slots(self, slot: Dict, min_length: int = 3) -> List[Dict]:
        """
        Get the perpendicular slots that cross a slot, one per crossed cell.

        Args:
            slot: Slot dict with 'row', 'col', 'length', 'direction'
            min_length: Minimum run length to include, as for get_word_slots (default: 3)

        Returns:
            Slot dicts ('direction', 'row', 'col', 'length') in the slot's cell order
        """
        across = slot["direction"] == "across"
        dr, dc = (1, 0) if across else (0, 1)  # step along the perpendicular
        crossings = []
        for i in range(slot["length"]):
            row, col = (slot["row"], slot["col"] + i) if across else (slot["row"] + i, slot["col"])
            while row - dr >= 0 and col - dc >= 0 and not is_black(self.get_cell(row - dr, col - dc)):
                row, col = row - dr, col - dc
            length = 0
            while row + dr * length < self.size and col + dc * length < self.size:
                if is_black(self.get_cell(row + dr * length, col + dc * length)):
                    break
                length += 1
            if length >= min_length:
                crossings.append({"direction": "down" if across else "across", "row": row, "col": col, "length": length})
        return crossings

    def to_dict(self, include_locks: bool = False) -> Dict:
        """
        Export grid to dictionary format.

        The default output carries no locks, so ``-o`` files and progress snapshots
        are unchanged. The two solver round trips and the pause states
        (``_save_degenerate_pause_state``, ``StateManager.capture_csp_state``) set
        ``include_locks``, which adds ``"locked"``: the locked cells as
        ``[row, col]`` lists sorted row-major, ``[]`` when none
        (novice-readiness spec 0.2.4 §2.1 (C10); spec 0.2.31 §2.1 for pause states).

        Args:
            include_locks: If True, add the ``"locked"`` key

        Returns:
            Dictionary with grid data
        """
        grid_2d = []
        for row in range(self.size):
            row_data = []
            for col in range(self.size):
                row_data.append(self.get_cell(row, col))
            grid_2d.append(row_data)

        data = {
            "size": self.size,
            "grid": grid_2d,
            "black_squares": len(self.get_black_squares()),
            "is_symmetric": self.check_symmetry(),
        }
        if include_locks:
            data["locked"] = [[row, col] for row, col in sorted(self.locked_cells)]
        return data

    @classmethod
    def from_dict(cls, data: Dict, strict_size: bool = True) -> "Grid":
        """
        Create grid from dictionary format.

        Supports both webapp and CLI formats:
        - webapp format: {"grid": [[...]], "size": N}
        - CLI format: {"grid": [[...]], "size": N, "black_squares": M, "is_symmetric": bool}

        An optional ``"locked": [[r, c], ...]`` key is applied in its own pass
        after every cell is populated; absent, ``locked_cells`` is empty. Each
        entry must be a 2-element list of ints naming an in-bounds cell that
        holds a letter, else ``ValueError`` -- the list is never trimmed.
        Duplicate entries collapse (novice-readiness spec 0.2.4 §2.1 (C12)).

        Args:
            data: Dictionary with 'size' and 'grid' keys
            strict_size: If False, auto-detect size from grid data (allows non-standard sizes)

        Returns:
            Grid instance

        Raises:
            ValueError: If grid data is invalid or incompatible with size
        """
        # Get grid data
        if "grid" not in data:
            raise ValueError("Dictionary must contain 'grid' key")

        grid_data = data["grid"]

        # Determine size. An int, not a bool or a float: 15.0 passed every check
        # below and then crashed np.zeros with a TypeError (audit S3-8).
        if "size" in data:
            size = data["size"]
            if not isinstance(size, int) or isinstance(size, bool):
                raise ValueError(f"Grid size must be an integer, got {size!r}")
        else:
            # Auto-detect from grid dimensions
            if not grid_data or not isinstance(grid_data, list):
                raise ValueError("Grid data must be non-empty 2D array")
            size = len(grid_data)

        # Validate grid dimensions
        if not isinstance(grid_data, list):
            raise ValueError(f"Grid must be a list of rows, got {type(grid_data).__name__}")
        if len(grid_data) != size:
            raise ValueError(f"Grid must be {size}×{size}, got {len(grid_data)} rows")

        for row_idx, row in enumerate(grid_data):
            if not isinstance(row, list) or len(row) != size:
                expected_cols = size
                actual_cols = len(row) if isinstance(row, list) else 0
                raise ValueError(f"Grid row {row_idx} must have {expected_cols} columns, got {actual_cols}")

        # Create grid (with size validation if strict)
        if strict_size and size not in [11, 15, 21]:
            raise ValueError(
                f"Grid size must be 11, 15, or 21 for standard crosswords, got {size}. "
                "Set strict_size=False to allow non-standard sizes."
            )

        grid = cls.__new__(cls)
        grid.size = size
        grid.cells = np.zeros((size, size), dtype=np.int8)
        grid._numbering = None
        grid.locked_cells = set()  # Initialize empty locked cells

        # Populate cells
        for row in range(size):
            for col in range(size):
                cell = grid_data[row][col]
                # #67: reject what the branches below would crash on (non-strings
                # at .isalpha(), multi-letter strings at ord()) with the ValueError
                # this method's docstring promises, naming the cell.
                if not isinstance(cell, str):
                    raise ValueError(f"Grid cell ({row}, {col}) must be a string, got {cell!r}")
                if len(cell) > 1 or (cell.isalpha() and not cell.isascii()):
                    raise ValueError(f"Grid cell ({row}, {col}) must be a single letter A-Z, '#', '.' or '', got {cell!r}")
                if cell == "#":
                    grid.cells[row, col] = BLACK_SQUARE
                elif cell == ".":
                    grid.cells[row, col] = EMPTY_CELL
                elif cell.isalpha():
                    grid.cells[row, col] = ord(cell.upper()) - ord("A") + 1
                elif cell == "":
                    # Handle empty string as empty cell
                    grid.cells[row, col] = EMPTY_CELL
                else:
                    # Any other single character (a "?" wildcard, a space) reads
                    # as empty, silently: the web app sends only "#", "." and A-Z.
                    grid.cells[row, col] = EMPTY_CELL

        # Locks: a separate pass, after every cell is populated (C12).
        if "locked" in data:
            grid.locked_cells = grid._parse_locked(data["locked"])

        return grid

    def _parse_locked(self, locked, ignore_letterless: bool = False) -> Set[Tuple[int, int]]:
        """
        Validate a ``"locked"`` value and return it as a set of cells.

        Raises ``ValueError`` on any malformed, out-of-bounds or letterless
        entry rather than dropping it (novice-readiness spec 0.2.4 §2.1 (C12)).
        With ``ignore_letterless`` a square that holds no letter, empty or black,
        is left out of the set instead; every other fault still raises.
        """
        if not isinstance(locked, list):
            raise ValueError(f"'locked' must be a list of [row, col] pairs, got {locked!r}")
        cells: Set[Tuple[int, int]] = set()
        for entry in locked:
            if (
                not isinstance(entry, list)
                or len(entry) != 2
                or not all(isinstance(v, int) and not isinstance(v, bool) for v in entry)
            ):
                raise ValueError(f"'locked' entry must be a [row, col] pair of ints, got {entry!r}")
            row, col = entry
            if not (0 <= row < self.size and 0 <= col < self.size):
                raise ValueError(f"'locked' cell ({row}, {col}) is out of bounds for {self.size}×{self.size} grid")
            if not self.has_letter(row, col):
                if ignore_letterless:
                    continue
                raise ValueError(f"'locked' cell ({row}, {col}) holds no letter")
            cells.add((row, col))
        return cells

    def _validate_position(self, row: int, col: int):
        """Validate that position is within grid bounds."""
        if not (0 <= row < self.size and 0 <= col < self.size):
            raise ValueError(f"Position ({row}, {col}) out of bounds for {self.size}×{self.size} grid")

    def get_pattern_for_slot(self, slot: Dict) -> str:
        """
        Get current pattern for a slot (with filled letters).

        Args:
            slot: Slot dict with 'row', 'col', 'length', 'direction'

        Returns:
            Pattern string (e.g., "?I?A" where ? is empty, letters are filled)
        """
        pattern = []
        row, col = slot["row"], slot["col"]
        length = slot["length"]
        direction = slot["direction"]

        for i in range(length):
            if direction == "across":
                cell = self.get_cell(row, col + i)
            else:  # down
                cell = self.get_cell(row + i, col)

            if is_empty(cell):
                pattern.append(WILDCARD)  # '.' -> '?'
            elif is_black(cell):
                # Shouldn't happen in a valid slot
                pattern.append(WILDCARD)
            else:
                # Letter
                pattern.append(cell)

        return "".join(pattern)

    def place_word(self, word: str, row: int, col: int, direction: str, lock: bool = False) -> None:
        """
        Place word in grid.

        Args:
            word: Word to place (uppercase letters)
            row: Starting row
            col: Starting column
            direction: 'across' or 'down'
            lock: If True, lock all cells of this word (theme words)

        Raises:
            ValueError: If word doesn't fit in grid, direction is invalid, or would overwrite locked cells
        """
        # CRITICAL: Ensure word contains only letters (no wildcards or empty markers)
        if WILDCARD in word:
            raise ValueError(f"Cannot place wildcard '{WILDCARD}' in grid. Word: {word}")
        if EMPTY_STR in word:
            raise ValueError(f"Cannot place empty marker '{EMPTY_STR}' in grid. Word: {word}")
        # ASCII letters only, checked before upper() and before any cell is
        # written: isalpha() alone let a non-ASCII letter through to set_letter,
        # which raised mid-loop with the earlier letters already placed, and
        # "ß".upper() is "SS", which made the placed word longer (audit S3-1, S3-2).
        if not (word.isascii() and word.isalpha()):
            raise ValueError(f"Word must contain only letters A-Z. Got: {word}")
        word = word.upper()

        # Validate direction
        if direction not in ("across", "down"):
            raise ValueError(f"Direction must be 'across' or 'down', got '{direction}'")

        # Validate word fits in grid bounds
        if direction == "across":
            end_col = col + len(word) - 1
            if end_col >= self.size:
                raise ValueError(
                    f"Word '{word}' (length {len(word)}) at ({row}, {col}) "
                    f"extends beyond grid (end col {end_col} >= {self.size})"
                )
            self._validate_position(row, col)  # Validate start position
        else:  # down
            end_row = row + len(word) - 1
            if end_row >= self.size:
                raise ValueError(
                    f"Word '{word}' (length {len(word)}) at ({row}, {col}) "
                    f"extends beyond grid (end row {end_row} >= {self.size})"
                )
            self._validate_position(row, col)  # Validate start position

        # THEME PRESERVATION: Check if any cell is locked
        for i in range(len(word)):
            if direction == "across":
                cell_pos = (row, col + i)
            else:  # down
                cell_pos = (row + i, col)

            if cell_pos in self.locked_cells:
                # Get existing letter
                existing_letter = self.get_cell(cell_pos[0], cell_pos[1])
                # Allow if same letter (crossing theme words)
                if word[i] != existing_letter:
                    raise ValueError(
                        f"Cannot place '{word}' at ({row},{col}) {direction}: "
                        f"would overwrite locked cell at {cell_pos} "
                        f"('{existing_letter}' != '{word[i]}')"
                    )

        # Place word (now safe)
        for i, letter in enumerate(word):
            if direction == "across":
                self.set_letter(row, col + i, letter, lock=lock)
            else:  # down
                self.set_letter(row + i, col, letter, lock=lock)

    def remove_word(self, row: int, col: int, length: int, direction: str) -> None:
        """
        Remove word from grid (set cells to empty).

        CRITICAL FIX FOR BEAM SEARCH BACKTRACKING:
        Only removes cells that are NOT shared with other filled perpendicular slots.
        This prevents grid corruption during backtracking when a word is removed but
        its cells are still needed by intersecting words that were placed later.

        Example:
            1. Place "CAT" across at (0,0) → (0,0)='C', (0,1)='A', (0,2)='T'
            2. Place "TOE" down at (0,2) → (0,2)='T', (1,2)='O', (2,2)='E' (shares (0,2))
            3. Remove "CAT" → Only clear (0,0), (0,1); preserve (0,2) used by "TOE"

        Args:
            row: Starting row
            col: Starting column
            length: Word length
            direction: 'across' or 'down'

        Raises:
            ValueError: If removal would extend beyond grid or direction is invalid
        """
        # Validate direction
        if direction not in ("across", "down"):
            raise ValueError(f"Direction must be 'across' or 'down', got '{direction}'")

        # Validate removal fits in grid bounds
        if direction == "across":
            end_col = col + length - 1
            if end_col >= self.size:
                raise ValueError(
                    f"Remove operation (length {length}) at ({row}, {col}) "
                    f"extends beyond grid (end col {end_col} >= {self.size})"
                )
            self._validate_position(row, col)  # Validate start position
        else:  # down
            end_row = row + length - 1
            if end_row >= self.size:
                raise ValueError(
                    f"Remove operation (length {length}) at ({row}, {col}) "
                    f"extends beyond grid (end row {end_row} >= {self.size})"
                )
            self._validate_position(row, col)  # Validate start position

        # THEME PRESERVATION + INTERSECTION PRESERVATION:
        # Remove word but preserve:
        # 1. Locked cells (theme words)
        # 2. Cells shared with filled perpendicular slots
        for i in range(length):
            if direction == "across":
                cell_pos = (row, col + i)
            else:  # down
                cell_pos = (row + i, col)

            # Skip locked cells (theme words)
            if cell_pos not in self.locked_cells:
                # Check if this cell is used by a filled perpendicular slot
                if not self._is_cell_in_filled_perpendicular_slot(cell_pos[0], cell_pos[1], direction):
                    self.cells[cell_pos] = EMPTY_CELL

        # Invalidate cached numbering
        self._numbering = None

    def _is_cell_in_filled_perpendicular_slot(self, row: int, col: int, original_direction: str) -> bool:
        """
        Check if a cell is part of a completely filled perpendicular slot.

        This is used during word removal to determine if a cell should be preserved
        because it's shared with an intersecting word.

        Args:
            row: Cell row position
            col: Cell column position
            original_direction: Direction of the word being removed ('across' or 'down')

        Returns:
            True if the cell is part of a filled perpendicular slot, False otherwise
        """
        # Determine perpendicular direction
        perpendicular_direction = "down" if original_direction == "across" else "across"

        # Get all slots in the perpendicular direction
        all_slots = self.get_word_slots()

        for slot in all_slots:
            if slot["direction"] != perpendicular_direction:
                continue

            slot_row = slot["row"]
            slot_col = slot["col"]
            slot_length = slot["length"]

            # Check if this cell is part of this slot
            is_in_slot = False
            if perpendicular_direction == "across":
                if slot_row == row and slot_col <= col < slot_col + slot_length:
                    is_in_slot = True
            else:  # down
                if slot_col == col and slot_row <= row < slot_row + slot_length:
                    is_in_slot = True

            if not is_in_slot:
                continue

            # Check if this slot is completely filled
            is_filled = True
            for i in range(slot_length):
                if perpendicular_direction == "across":
                    cell_value = self.cells[slot_row, slot_col + i]
                else:  # down
                    cell_value = self.cells[slot_row + i, slot_col]

                # A cell is filled if it has a letter (value > 0)
                # Black squares (-1) or empty cells (0) mean not filled
                if cell_value <= 0:
                    is_filled = False
                    break

            # If we found a filled perpendicular slot containing this cell, preserve it
            if is_filled:
                return True

        return False

    def get_empty_slots(self) -> List[Dict]:
        """
        Get all word slots that are not completely filled.

        Returns:
            List of slot dicts that have at least one empty cell
        """
        empty_slots = []

        all_slots = self.get_word_slots()

        for slot in all_slots:
            # Check actual cell values, not pattern strings
            # A cell is filled if it's a black square (-1) OR a positive value (letter)
            # Anything else (0, None, unexpected values) = empty
            row, col = slot["row"], slot["col"]
            length = slot["length"]
            direction = slot["direction"]

            has_empty = False
            for i in range(length):
                if direction == "across":
                    cell_value = self.cells[row, col + i]
                else:  # down
                    cell_value = self.cells[row + i, col]

                # Inverse logic: if NOT (black square OR positive letter), then empty
                if not (cell_value == BLACK_SQUARE or cell_value > 0):
                    has_empty = True
                    break

            if has_empty:
                empty_slots.append(slot)

        return empty_slots

    def clone(self) -> "Grid":
        """
        Create deep copy of grid.

        Returns:
            New Grid instance with same state
        """
        new_grid = Grid(self.size, validate_size=False)  # Skip validation for cloning
        new_grid.cells = self.cells.copy()
        new_grid.locked_cells = self.locked_cells.copy()
        return new_grid

    def clear_unlocked(self) -> None:
        """
        Clear all unlocked cells (set to empty).

        This preserves locked cells (theme words) while clearing
        all other letter cells. Black squares are not affected.
        """
        for row in range(self.size):
            for col in range(self.size):
                # Skip black squares
                if self.cells[row, col] == BLACK_SQUARE:
                    continue
                # Skip locked cells (theme words)
                if (row, col) in self.locked_cells:
                    continue
                # Clear unlocked cells
                self.cells[row, col] = EMPTY_CELL

        # Invalidate cached numbering
        self._numbering = None

    def __str__(self) -> str:
        """String representation of grid."""
        lines = []
        for row in range(self.size):
            line = []
            for col in range(self.size):
                line.append(self.get_cell(row, col))
            lines.append(" ".join(line))
        return "\n".join(lines)
