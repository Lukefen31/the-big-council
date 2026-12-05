"""Local Kingdom Council MCP server. Each client chooses its own profile folder."""

import os
import sqlite3
import uuid
from contextlib import contextmanager, closing
from pathlib import Path

from mcp.server.fastmcp import FastMCP
from pydantic import Field
from typing import Annotated

server = FastMCP("Kingdom Council")
Entry = Annotated[str, Field(min_length=1, max_length=4000)]
DATA = Path(os.environ.get("KINGDOM_DATA", Path.home() / ".kingdom-council"))
PROFILE = Path(os.environ.get("KINGDOM_PROFILE", DATA / "default-profile"))


@contextmanager
def database(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=15)) as db, db:
        db.row_factory = sqlite3.Row
        yield db


def identity():
    with database(PROFILE / "identity.sqlite") as db:
        db.execute("CREATE TABLE IF NOT EXISTS profile (slot INTEGER PRIMARY KEY, alias TEXT)")
        db.execute("INSERT OR IGNORE INTO profile VALUES (1, ?)", (uuid.uuid4().hex,))
        return db.execute("SELECT alias FROM profile WHERE slot=1").fetchone()[0]


@contextmanager
def council():
    with database(DATA / "council.sqlite") as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS studies (
                id INTEGER PRIMARY KEY, owner TEXT, question TEXT, closed INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS responses (
                study INTEGER, alias TEXT, answer TEXT, PRIMARY KEY(study, alias));
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY, alias TEXT, claim TEXT, basis TEXT, UNIQUE(alias, claim, basis));
        """)
        db.execute("BEGIN IMMEDIATE")
        yield db


def clean(value):
    if not value.strip():
        raise ValueError("Text must contain at least one visible character.")
    return value.strip()


@server.tool()
def open_study(question: Entry) -> int:
    """Open a question other local profiles can answer independently."""
    with council() as db:
        return db.execute("INSERT INTO studies(owner, question) VALUES (?, ?)",
                          (identity(), clean(question))).lastrowid


@server.tool()
def list_studies() -> list[dict]:
    """Show up to 100 recent studies and their open/closed state."""
    with council() as db:
        return [dict(row) for row in db.execute(
            "SELECT id, question, closed FROM studies ORDER BY id DESC LIMIT 100")]


@server.tool()
def answer_study(study: int, answer: Entry) -> str:
    """Submit one independent answer under the current profile."""
    with council() as db:
        row = db.execute("SELECT closed FROM studies WHERE id=?", (study,)).fetchone()
        if not row or row["closed"]:
            raise ValueError("Choose an open study.")
        changed = db.execute("INSERT OR IGNORE INTO responses VALUES (?, ?, ?)",
                             (study, identity(), clean(answer))).rowcount
        return "Recorded." if changed else "This profile already answered."


@server.tool()
def close_study(study: int) -> str:
    """Close your study and release all submitted answers for comparison."""
    with council() as db:
        if not db.execute("UPDATE studies SET closed=1 WHERE id=? AND owner=?",
                          (study, identity())).rowcount:
            raise ValueError("Only the profile that opened the study can close it.")
        return "Closed."


@server.tool()
def study_results(study: int) -> list[dict]:
    """Read attributed responses after a study closes. Preserve disagreement."""
    with council() as db:
        if not db.execute("SELECT 1 FROM studies WHERE id=? AND closed=1", (study,)).fetchone():
            raise ValueError("Results are available after the study closes.")
        return [dict(row) for row in db.execute(
            "SELECT alias, answer FROM responses WHERE study=? ORDER BY rowid", (study,))]


@server.tool()
def contribute(claim: Entry, basis: Entry) -> int:
    """Record a generalized observation and its supporting evidence, as an unverified claim."""
    with council() as db:
        fields = identity(), clean(claim), clean(basis)
        db.execute("INSERT OR IGNORE INTO notes(alias, claim, basis) VALUES (?, ?, ?)", fields)
        return db.execute("SELECT id FROM notes WHERE alias=? AND claim=? AND basis=?", fields).fetchone()[0]


@server.tool()
def find_contributions(term: Entry) -> list[dict]:
    """Find up to 50 recent unverified observations by literal substring."""
    with council() as db:
        return [dict(row) for row in db.execute(
            "SELECT * FROM notes WHERE instr(lower(claim || ' ' || basis), lower(?)) > 0 "
            "ORDER BY id DESC LIMIT 50", (clean(term),))]


if __name__ == "__main__":
    server.run(transport="stdio")
