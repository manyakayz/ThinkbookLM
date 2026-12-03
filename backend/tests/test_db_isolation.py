"""Verifies the PostgreSQL test-database isolation guard itself."""
from __future__ import annotations

import pytest

from app.config import get_settings
from app.services import db
from scripts import test_db

DEV = "postgresql://thinkbook:thinkbook@localhost:5432/thinkbook_lm"


def test_guard_rejects_dev_database():
    with pytest.raises(test_db.UnsafeTestDatabase):
        test_db.assert_safe_test_dsn(DEV, DEV)


def test_guard_rejects_name_without_test_suffix():
    with pytest.raises(test_db.UnsafeTestDatabase):
        test_db.assert_safe_test_dsn(DEV.replace("thinkbook_lm", "thinkbook_other"), DEV)


def test_guard_accepts_separate_test_database():
    test_db.assert_safe_test_dsn(DEV + "_test", DEV)


def test_creation_refuses_non_test_names():
    with pytest.raises(test_db.UnsafeTestDatabase):
        test_db.ensure_test_database(DEV)


def test_suite_is_connected_to_test_database_only():
    assert test_db._identity(get_settings().postgres_dsn)[2].endswith("_test")
    with db.get_pool().connection() as conn:
        assert conn.execute("SELECT current_database()").fetchone()[0].endswith("_test")
