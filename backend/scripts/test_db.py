"""
Test-database isolation helpers.

Automated tests (pytest) and the Playwright E2E backend must NEVER touch the
development database. This module is the single place that enforces that rule.

What it does:
  * Picks a dedicated test DSN from TEST_POSTGRES_DSN (default:
    postgresql://thinkbook:thinkbook@localhost:5432/thinkbook_lm_test).
  * Refuses to continue unless the test database name ends in "_test" AND is
    not the same server/port/database as the development DSN.
  * Creates the test database if it does not exist (CREATE DATABASE only).
  * Applies the project's SQL migrations to the test database only.

What it never does: DROP, TRUNCATE, DELETE or otherwise modify any database
other than the *_test one. There is intentionally no code here that connects
to the development database for anything.

Manual use (from backend/, venv active):
    python -m scripts.test_db            # create test DB if missing + migrate it
    python -m scripts.test_db --check    # only validate the configuration
"""

from __future__ import annotations

import argparse
import os
import sys

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

TEST_DSN_ENV = "TEST_POSTGRES_DSN"
DEFAULT_TEST_DSN = "postgresql://thinkbook:thinkbook@localhost:5432/thinkbook_lm_test"
REQUIRED_SUFFIX = "_test"


class UnsafeTestDatabase(RuntimeError):
    """Raised when the configured test database could be the dev database."""


def _identity(dsn: str) -> tuple[str, str, str]:
    d = conninfo_to_dict(dsn)
    host = d.get("host") or d.get("hostaddr") or "localhost"
    if host in ("127.0.0.1", "::1"):
        host = "localhost"
    return host, str(d.get("port") or "5432"), d.get("dbname") or ""


def get_test_dsn() -> str:
    return os.environ.get(TEST_DSN_ENV, DEFAULT_TEST_DSN)


def assert_safe_test_dsn(test_dsn: str, dev_dsn: str) -> None:
    """Raise UnsafeTestDatabase unless test_dsn is clearly a separate *_test database."""
    t_host, t_port, t_db = _identity(test_dsn)
    d_host, d_port, d_db = _identity(dev_dsn)
    if not t_db.endswith(REQUIRED_SUFFIX):
        raise UnsafeTestDatabase(
            f"Refusing to run: test database name {t_db!r} must end with {REQUIRED_SUFFIX!r}."
        )
    if (t_host, t_port, t_db) == (d_host, d_port, d_db):
        raise UnsafeTestDatabase(
            f"Refusing to run: test DSN points at the development database {d_db!r}."
        )
    if t_db == d_db and t_host == d_host and t_port == d_port:  # pragma: no cover
        raise UnsafeTestDatabase("Test and development databases are identical.")


def ensure_test_database(test_dsn: str) -> None:
    """CREATE the test database if it is missing. Never drops or alters anything."""
    _, _, dbname = _identity(test_dsn)
    if not dbname.endswith(REQUIRED_SUFFIX):
        raise UnsafeTestDatabase(f"Refusing to create non-test database {dbname!r}.")
    try:
        with psycopg.connect(test_dsn, connect_timeout=5):
            return  # already exists and reachable
    except psycopg.OperationalError as exc:
        if "does not exist" not in str(exc):
            raise
    admin = conninfo_to_dict(test_dsn)
    admin["dbname"] = "postgres"
    with psycopg.connect(**admin, autocommit=True, connect_timeout=5) as conn:
        conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(dbname)))


def prepare_test_database(dev_dsn: str) -> str:
    """Validate, create (if missing) and migrate the test database. Returns its DSN."""
    test_dsn = get_test_dsn()
    assert_safe_test_dsn(test_dsn, dev_dsn)
    ensure_test_database(test_dsn)
    # Point settings at the test DB (env vars override backend/.env) and migrate.
    os.environ["POSTGRES_DSN"] = test_dsn
    from app.config import get_settings

    get_settings.cache_clear()
    assert get_settings().postgres_dsn == test_dsn
    from scripts import migrate

    migrate.run()
    return test_dsn


def current_dev_dsn() -> str:
    """The DSN the app would use outside tests (from env/.env), read-only."""
    # Snapshot once per process tree: after prepare_test_database() the settings
    # point at the test DB, and later callers must still compare against dev.
    snap = os.environ.get("_THINKBOOK_DEV_DSN_SNAPSHOT")
    if snap:
        return snap
    from app.config import get_settings

    dsn = get_settings().postgres_dsn
    os.environ["_THINKBOOK_DEV_DSN_SNAPSHOT"] = dsn
    return dsn


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Prepare the isolated PostgreSQL test database.")
    parser.add_argument("--check", action="store_true", help="Only validate the configuration.")
    args = parser.parse_args()
    dev = current_dev_dsn()
    try:
        if args.check:
            assert_safe_test_dsn(get_test_dsn(), dev)
            print(f"OK: test DB {_identity(get_test_dsn())[2]!r} is separate from dev DB {_identity(dev)[2]!r}.")
        else:
            prepare_test_database(dev)
            print(f"Test database ready: {_identity(get_test_dsn())[2]!r}")
    except UnsafeTestDatabase as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(2)
