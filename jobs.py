"""
SQLite job store — Phase 8.
Tracks analysis jobs: status, progress, report JSON.
Uses aiosqlite for async access from FastAPI.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import aiosqlite

DB_PATH = Path(__file__).parent.parent / "data" / "jobs.db"

JobStatus = Literal["queued", "running", "done", "error"]


@dataclass
class Job:
    job_id: str
    status: JobStatus
    progress: int          # 0–100
    current_step: str
    call_id: str
    created_at: float
    finished_at: float | None
    report_json: str | None
    error: str | None


CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS jobs (
    job_id       TEXT PRIMARY KEY,
    status       TEXT NOT NULL DEFAULT 'queued',
    progress     INTEGER NOT NULL DEFAULT 0,
    current_step TEXT NOT NULL DEFAULT 'queued',
    call_id      TEXT NOT NULL,
    created_at   REAL NOT NULL,
    finished_at  REAL,
    report_json  TEXT,
    error        TEXT
);
"""


async def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(CREATE_TABLE)
        await db.commit()


async def create_job(call_id: str) -> str:
    job_id = str(uuid.uuid4())[:8]
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO jobs (job_id, call_id, created_at, status) VALUES (?, ?, ?, 'queued')",
            (job_id, call_id, time.time()),
        )
        await db.commit()
    return job_id


async def update_job(
    job_id: str,
    status: JobStatus | None = None,
    progress: int | None = None,
    current_step: str | None = None,
    report_json: str | None = None,
    error: str | None = None,
) -> None:
    fields: list[str] = []
    values: list = []

    if status is not None:
        fields.append("status = ?")
        values.append(status)
    if progress is not None:
        fields.append("progress = ?")
        values.append(progress)
    if current_step is not None:
        fields.append("current_step = ?")
        values.append(current_step)
    if report_json is not None:
        fields.append("report_json = ?")
        values.append(report_json)
    if error is not None:
        fields.append("error = ?")
        values.append(error)
    if status in ("done", "error"):
        fields.append("finished_at = ?")
        values.append(time.time())

    if not fields:
        return

    values.append(job_id)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            f"UPDATE jobs SET {', '.join(fields)} WHERE job_id = ?",
            values,
        )
        await db.commit()


async def get_job(job_id: str) -> Job | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)) as cur:
            row = await cur.fetchone()
    if row is None:
        return None
    return Job(
        job_id=row["job_id"],
        status=row["status"],
        progress=row["progress"],
        current_step=row["current_step"],
        call_id=row["call_id"],
        created_at=row["created_at"],
        finished_at=row["finished_at"],
        report_json=row["report_json"],
        error=row["error"],
    )


def update_job_sync(
    job_id: str,
    status: str | None = None,
    progress: int | None = None,
    current_step: str | None = None,
    error: str | None = None,
) -> None:
    """Synchronous SQLite update — safe to call from any thread (no event loop needed)."""
    import sqlite3 as _sqlite3
    fields: list[str] = []
    values: list = []
    if status is not None:
        fields.append("status = ?"); values.append(status)
    if progress is not None:
        fields.append("progress = ?"); values.append(progress)
    if current_step is not None:
        fields.append("current_step = ?"); values.append(current_step)
    if error is not None:
        fields.append("error = ?"); values.append(error)
    if status in ("done", "error"):
        fields.append("finished_at = ?"); values.append(time.time())
    if not fields:
        return
    values.append(job_id)
    with _sqlite3.connect(DB_PATH) as conn:
        conn.execute(f"UPDATE jobs SET {', '.join(fields)} WHERE job_id = ?", values)
        conn.commit()


async def list_jobs(limit: int = 50) -> list[Job]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)
        ) as cur:
            rows = await cur.fetchall()
    return [
        Job(
            job_id=r["job_id"], status=r["status"], progress=r["progress"],
            current_step=r["current_step"], call_id=r["call_id"],
            created_at=r["created_at"], finished_at=r["finished_at"],
            report_json=r["report_json"], error=r["error"],
        )
        for r in rows
    ]
