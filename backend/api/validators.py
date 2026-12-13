"""
Request validation functions for API endpoints.

This module validates incoming request data before processing in service layer.
"""


def normalize_grid_to_cli(grid, reference_grid=None):
    """
    Convert a grid from any client cell format to CLI string format.

    Accepted cell formats:
    - CLI strings: '#' (black), '.' or '' (empty), 'A'-'Z' (letter)
    - Frontend dicts: {"letter": "A", "isBlack": false, ...}
    - Single-letter lists: ["A"] / ["."] (legacy AutofillPanel resume format)

    Args:
        grid: 2D list of cells in any supported format
        reference_grid: Optional CLI-format grid with the same shape. Cell
            formats that carry no black-square information (strings without
            '#', lists) inherit '#' cells from the reference grid — this
            keeps black squares intact when the client round-trips a grid
            through a lossy format.

    Returns:
        2D list of CLI-format string cells ('#', '.', or a letter)

    Raises:
        ValueError: If the grid or any cell is malformed
    """
    if not isinstance(grid, list) or not grid:
        raise ValueError("Grid must be a non-empty 2D array")

    cli_grid = []
    for r, row in enumerate(grid):
        if not isinstance(row, list):
            raise ValueError("Grid must be a 2D array (array of arrays)")
        cli_row = []
        for c, cell in enumerate(row):
            has_black_info = False

            if isinstance(cell, dict):
                has_black_info = True
                if cell.get("isBlack", False):
                    value = "#"
                else:
                    letter = (cell.get("letter") or "").strip()
                    value = letter.upper() if letter and letter != "." else "."
            elif isinstance(cell, (list, tuple)):
                inner = cell[0] if cell else "."
                if not isinstance(inner, str):
                    raise ValueError(f"Invalid grid cell at ({r},{c}): {cell!r}")
                inner = inner.strip()
                value = inner.upper() if inner and inner != "." else "."
                if value == "#":
                    has_black_info = True
            elif isinstance(cell, str):
                stripped = cell.strip()
                if stripped == "#":
                    value = "#"
                    has_black_info = True
                elif stripped in ("", "."):
                    value = "."
                else:
                    value = stripped.upper()
            else:
                raise ValueError(f"Invalid grid cell at ({r},{c}): {cell!r}")

            if value not in ("#", ".") and not (len(value) == 1 and value.isalpha()):
                raise ValueError(f"Invalid grid cell at ({r},{c}): {cell!r}")

            # Preserve black squares from the reference grid for lossy formats
            if (
                not has_black_info
                and value == "."
                and reference_grid is not None
                and r < len(reference_grid)
                and c < len(reference_grid[r])
                and reference_grid[r][c] == "#"
            ):
                value = "#"

            cli_row.append(value)
        cli_grid.append(cli_row)

    return cli_grid


def validate_pattern_request(data: dict) -> dict:
    """
    Validate pattern search request.

    Checks:
    - pattern exists and is string
    - wordlists is list of strings (if provided)
    - max_results is integer 1-100 (if provided)

    Args:
        data: Request data dictionary

    Returns:
        Validated data dict

    Raises:
        ValueError: With specific message about validation failure
    """
    if not data:
        raise ValueError("Request body is required")

    if "pattern" not in data:
        raise ValueError("Field 'pattern' is required")

    if not isinstance(data["pattern"], str):
        raise ValueError("Field 'pattern' must be string")

    if "wordlists" in data:
        if not isinstance(data["wordlists"], list):
            raise ValueError("Field 'wordlists' must be array")
        if not all(isinstance(w, str) for w in data["wordlists"]):
            raise ValueError("Field 'wordlists' must contain strings")

    if "max_results" in data:
        if not isinstance(data["max_results"], int):
            raise ValueError("Field 'max_results' must be integer")
        if not 1 <= data["max_results"] <= 100:
            raise ValueError("Field 'max_results' must be 1-100")

    return data


def validate_grid_request(data: dict) -> dict:
    """
    Validate grid numbering request.

    Checks:
    - size exists and is an integer from 3 to 50
    - grid exists and is 2D array
    - numbering (if provided) is dictionary

    Args:
        data: Request data dictionary

    Returns:
        Validated data dict

    Raises:
        ValueError: With specific message about validation failure
    """
    if not data:
        raise ValueError("Request body is required")

    if "size" not in data:
        raise ValueError("Field 'size' is required")

    if not isinstance(data["size"], int):
        raise ValueError("Field 'size' must be integer")

    # Phase 3: Allow non-standard sizes (CLI handles validation)
    if data["size"] < 3 or data["size"] > 50:
        raise ValueError("Field 'size' must be between 3 and 50")

    if "grid" not in data:
        raise ValueError("Field 'grid' is required")

    if not isinstance(data["grid"], list):
        raise ValueError("Field 'grid' must be array")

    # Validate grid is 2D array
    for row in data["grid"]:
        if not isinstance(row, list):
            raise ValueError("Field 'grid' must be 2D array (array of arrays)")

    if "numbering" in data:
        if not isinstance(data["numbering"], dict):
            raise ValueError("Field 'numbering' must be object")

    return data


def validate_normalize_request(data: dict) -> dict:
    """
    Validate convention normalization request.

    Checks:
    - text exists and is string
    - text is not empty
    - text length is reasonable (<= 100 chars)

    Args:
        data: Request data dictionary

    Returns:
        Validated data dict

    Raises:
        ValueError: With specific message about validation failure
    """
    if not data:
        raise ValueError("Request body is required")

    if "text" not in data:
        raise ValueError("Field 'text' is required")

    if not isinstance(data["text"], str):
        raise ValueError("Field 'text' must be string")

    if not data["text"].strip():
        raise ValueError("Field 'text' cannot be empty")

    if len(data["text"]) > 100:
        raise ValueError("Field 'text' must be at most 100 characters")

    return data


def validate_fill_request(data: dict) -> dict:
    """
    Validate autofill request (Phase 3.3).

    Checks:
    - grid exists and is 2D array
    - size exists and is valid (3-50)
    - wordlists is list of strings
    - timeout is reasonable (10-1800 seconds)
    - min_score is valid (0-100)

    Args:
        data: Request data dictionary

    Returns:
        Validated data dict

    Raises:
        ValueError: With specific message about validation failure
    """
    if not data:
        raise ValueError("Request body is required")

    # Validate grid (reuse grid validation logic)
    if "grid" not in data:
        raise ValueError("Field 'grid' is required")

    if not isinstance(data["grid"], list):
        raise ValueError("Field 'grid' must be array")

    for row in data["grid"]:
        if not isinstance(row, list):
            raise ValueError("Field 'grid' must be 2D array (array of arrays)")

    # Validate size
    if "size" not in data:
        raise ValueError("Field 'size' is required")

    if not isinstance(data["size"], int):
        raise ValueError("Field 'size' must be integer")

    if data["size"] < 3 or data["size"] > 50:
        raise ValueError("Field 'size' must be between 3 and 50")

    # Validate wordlists
    if "wordlists" in data:
        if not isinstance(data["wordlists"], list):
            raise ValueError("Field 'wordlists' must be array")
        if not all(isinstance(w, str) for w in data["wordlists"]):
            raise ValueError("Field 'wordlists' must contain strings")
        if len(data["wordlists"]) == 0:
            raise ValueError("Field 'wordlists' must contain at least one word list")

    # Validate timeout
    if "timeout" in data:
        if not isinstance(data["timeout"], int):
            raise ValueError("Field 'timeout' must be integer")
        if not 10 <= data["timeout"] <= 1800:
            raise ValueError("Field 'timeout' must be between 10 and 1800 seconds")

    # Validate min_score
    if "min_score" in data:
        if not isinstance(data["min_score"], int):
            raise ValueError("Field 'min_score' must be integer")
        if not 0 <= data["min_score"] <= 100:
            raise ValueError("Field 'min_score' must be between 0 and 100")

    # Validate locked_cells (novice-readiness spec 0.2.5 section 2.2). Presence of
    # the key is tested, not truthiness: null is refused, only absence is valid.
    if "locked_cells" in data:
        locked = data["locked_cells"]
        if not isinstance(locked, list):
            raise ValueError("Field 'locked_cells' must be array of [row, col] pairs")
        size = data["size"]
        for cell in locked:
            if not isinstance(cell, list) or len(cell) != 2:
                raise ValueError("Field 'locked_cells' entries must be [row, col] pairs")
            # bool is an int subclass; the CLI's Grid._parse_locked rejects it, so mirror that
            if not all(isinstance(v, int) and not isinstance(v, bool) for v in cell):
                raise ValueError("Field 'locked_cells' coordinates must be integers")
            if not all(0 <= v < size for v in cell):
                raise ValueError(f"Field 'locked_cells' coordinates must be within 0..{size - 1}")

    # Validate theme_entries (Phase 3.2)
    if "theme_entries" in data:
        if not isinstance(data["theme_entries"], dict):
            raise ValueError("Field 'theme_entries' must be object")

        # Validate each theme entry
        for key, word in data["theme_entries"].items():
            if not isinstance(key, str):
                raise ValueError("Theme entry keys must be strings in format '(row,col,direction)'")
            if not isinstance(word, str):
                raise ValueError("Theme entry values must be strings (words)")

            # Validate key format: "(row,col,direction)"
            if not key.startswith("(") or not key.endswith(")"):
                raise ValueError(f"Theme entry key '{key}' must be in format '(row,col,direction)'")

            # Basic validation - just check it has 3 comma-separated parts
            key_content = key.strip("()")
            parts = key_content.split(",")
            if len(parts) != 3:
                raise ValueError(f"Theme entry key '{key}' must have format '(row,col,direction)'")

    return data
