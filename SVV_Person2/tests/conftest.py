import os
import pytest

# Ensure all unit tests run in isolated in-memory mock repository mode
os.environ["DATABASE_MODE"] = "mock"

@pytest.fixture(autouse=True, scope="session")
def force_mock_mode_for_tests():
    os.environ["DATABASE_MODE"] = "mock"


@pytest.fixture(autouse=True)
def reset_dependency_overrides():
    yield
    from app.main import app
    app.dependency_overrides.clear()
