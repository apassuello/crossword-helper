"""Whether the theme assistant can run on this machine (theme-assistant spec, section 4.2)."""

import os
import sys
from typing import List

PYTHON = sys.version_info[:2]


def missing_items() -> List[str]:
    """What stops the assistant, in the order the view explains it. Calls no outside service."""
    if PYTHON < (3, 10):
        return ["python"]
    missing = []
    try:
        import anthropic  # noqa: F401
    except ImportError:
        missing.append("package")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        missing.append("credentials")
    return missing
