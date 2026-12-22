"""
Pytest configuration and shared fixtures.

This module defines pytest fixtures and configuration that are shared
across all test modules in the test suite.
"""

import sys
from pathlib import Path

import pytest

# Add backend and backend/tests to Python path for imports
backend_dir = Path(__file__).parent.parent
tests_dir = Path(__file__).parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))
if str(tests_dir) not in sys.path:
    sys.path.insert(0, str(tests_dir))


def pytest_configure(config):
    """Configure pytest with custom markers."""
    config.addinivalue_line("markers", "slow: marks tests as slow (deselect with '-m \"not slow\"')")
    config.addinivalue_line("markers", "integration: marks tests as integration tests")
    config.addinivalue_line("markers", "unit: marks tests as unit tests")


@pytest.fixture(scope="session")
def cli_available():
    """
    Check if CLI is available for integration tests.

    Returns:
        bool: True if CLI is available, False otherwise
    """
    try:
        from backend.core.cli_adapter import get_adapter

        adapter = get_adapter()
        return adapter.health_check()
    except Exception:
        return False


@pytest.fixture(scope="session")
def skip_if_no_cli(cli_available):
    """Skip test if CLI is not available."""
    if not cli_available:
        pytest.skip("CLI not available - skipping integration test")


@pytest.fixture(autouse=True)
def no_billed_request(monkeypatch):
    """No test reaches the Anthropic API: the developer's key is hidden, and opening a client fails.

    A test of the theme assistant's turns puts its stand-in in place of ``open_client``.
    """

    def refuse():
        raise AssertionError("a test opened a client to the Anthropic API")

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr("backend.assistant.loop.open_client", refuse)


@pytest.fixture(autouse=True)
def no_real_verdicts(tmp_path_factory, monkeypatch):
    """Each test's verdicts file is an absent one of its own, so that a real ``my_verdicts.txt`` changes no test.

    A test of the verdicts sets ``CROSSWORD_VERDICTS_FILE`` again. The folder is not ``tmp_path``, which
    tests list as their own.
    """
    absent = tmp_path_factory.mktemp("no_verdicts") / "my_verdicts.txt"
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(absent))
