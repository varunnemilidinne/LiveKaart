"""Unit tests run against a throwaway local Postgres, never the real database.

The `db` fixture starts one in Docker (container livekaart-test-db) when none is
running, and fails with the reason if it cannot. CI provides it as a service.
Stop it afterwards with: docker stop livekaart-test-db
"""
import os
import shutil
import subprocess
import time
from urllib.parse import urlparse

import pytest

TEST_DB = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/postgres")
if urlparse(TEST_DB).hostname not in ("localhost", "127.0.0.1"):
    raise RuntimeError("TEST_DATABASE_URL must point at a local database")

# Set before backend.database is imported, so the app's engine uses it too
os.environ["DATABASE_URL"] = TEST_DB
os.environ.pop("DATABASE_POOL_URL", None)


CONTAINER = "livekaart-test-db"


def _start_local_db():
    """Start (or create) the test container and wait until Postgres accepts connections."""
    if shutil.which("docker") is None:
        pytest.fail("No test database on localhost:5432 and Docker is not installed")
    if subprocess.run(["docker", "start", CONTAINER], capture_output=True).returncode != 0:
        run = subprocess.run(
            ["docker", "run", "-d", "--name", CONTAINER, "-p", "5432:5432",
             "-e", "POSTGRES_PASSWORD=postgres", "postgres:16"],
            capture_output=True, text=True)
        if run.returncode != 0:
            pytest.fail(f"Could not start the test database: {run.stderr.strip()}")
    for _ in range(60):
        ready = subprocess.run(["docker", "exec", CONTAINER, "pg_isready", "-q"],
                               capture_output=True)
        if ready.returncode == 0:
            return
        time.sleep(1)
    pytest.fail("The test database did not become ready within 60 seconds")


@pytest.fixture(scope="session")
def db():
    from sqlalchemy.exc import OperationalError
    from sqlmodel import SQLModel, create_engine

    import backend.models  # noqa: F401  (registers the tables)

    # name the driver: newer SQLAlchemy defaults to psycopg 3, which is not installed
    engine = create_engine(TEST_DB.replace("postgresql://", "postgresql+psycopg2://", 1))
    try:
        try:
            SQLModel.metadata.create_all(engine)
        except OperationalError:
            _start_local_db()
            for _ in range(10):   # pg_isready can pass a moment before logins work
                try:
                    SQLModel.metadata.create_all(engine)
                    break
                except OperationalError:
                    time.sleep(1)
            else:
                pytest.fail("The test database started but refused connections")
    finally:
        engine.dispose()
