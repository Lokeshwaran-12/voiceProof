"""
Simulation job store.
Tracks Agent Simulator runs: scenario generation + per-scenario pipeline.
Separate table from analysis jobs so they don't mix in history.
"""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import aiosqlite

from backend.jobs import DB_PATH, update_job_sync   # reuse same DB file

SimStatus = Literal["queued", "generating", "analyzing", "done", "error"]

CREATE_SIM_TABLE = """
CREATE TABLE IF NOT EXISTS sim_jobs (
    sim_id        TEXT PRIMARY KEY,
    status        TEXT NOT NULL DEFAULT 'queued',
    progress      INTEGER NOT NULL DEFAULT 0,
    current_step  TEXT NOT NULL DEFAULT 'queued',
    agent_prompt  TEXT NOT NULL,
    domain        TEXT NOT NULL,
    language      TEXT NOT NULL,
    scenario_count INTEGER NOT NULL DEFAULT 3,
    created_at    REAL NOT NULL,
    finished_at   REAL,
    result_json   TEXT,
    error         TEXT
);
"""


@dataclass
class SimJob:
    sim_id: str
    status: SimStatus
    progress: int
    current_step: str
    agent_prompt: str
    domain: str
    language: str
    scenario_count: int
    created_at: float
    finished_at: float | None
    result_json: str | None
    error: str | None


async def init_sim_db() -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(CREATE_SIM_TABLE)
        await db.commit()


async def create_sim_job(
    agent_prompt: str,
    domain: str,
    language: str,
    scenario_count: int,
) -> str:
    sim_id = str(uuid.uuid4())[:8]
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO sim_jobs (sim_id, agent_prompt, domain, language, scenario_count, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (sim_id, agent_prompt, domain, language, scenario_count, time.time()),
        )
        await db.commit()
    return sim_id


async def update_sim_job(
    sim_id: str,
    status: SimStatus | None = None,
    progress: int | None = None,
    current_step: str | None = None,
    result_json: str | None = None,
    error: str | None = None,
) -> None:
    fields, values = [], []
    if status is not None:        fields.append("status = ?");       values.append(status)
    if progress is not None:      fields.append("progress = ?");     values.append(progress)
    if current_step is not None:  fields.append("current_step = ?"); values.append(current_step)
    if result_json is not None:   fields.append("result_json = ?");  values.append(result_json)
    if error is not None:         fields.append("error = ?");        values.append(error)
    if status in ("done", "error"):
        fields.append("finished_at = ?"); values.append(time.time())
    if not fields:
        return
    values.append(sim_id)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(f"UPDATE sim_jobs SET {', '.join(fields)} WHERE sim_id = ?", values)
        await db.commit()


def update_sim_job_sync(sim_id: str, **kwargs) -> None:
    """Sync version for use from pipeline threads."""
    import sqlite3 as _sqlite3
    fields, values = [], []
    for k, v in kwargs.items():
        fields.append(f"{k} = ?")
        values.append(v)
    if kwargs.get("status") in ("done", "error"):
        fields.append("finished_at = ?"); values.append(time.time())
    if not fields:
        return
    values.append(sim_id)
    with _sqlite3.connect(DB_PATH) as conn:
        conn.execute(f"UPDATE sim_jobs SET {', '.join(fields)} WHERE sim_id = ?", values)
        conn.commit()


async def get_sim_job(sim_id: str) -> SimJob | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM sim_jobs WHERE sim_id = ?", (sim_id,)) as cur:
            row = await cur.fetchone()
    if row is None:
        return None
    return SimJob(
        sim_id=row["sim_id"], status=row["status"], progress=row["progress"],
        current_step=row["current_step"], agent_prompt=row["agent_prompt"],
        domain=row["domain"], language=row["language"],
        scenario_count=row["scenario_count"], created_at=row["created_at"],
        finished_at=row["finished_at"], result_json=row["result_json"],
        error=row["error"],
    )


async def list_sim_jobs(limit: int = 20) -> list[SimJob]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM sim_jobs ORDER BY created_at DESC LIMIT ?", (limit,)
        ) as cur:
            rows = await cur.fetchall()
    return [
        SimJob(
            sim_id=r["sim_id"], status=r["status"], progress=r["progress"],
            current_step=r["current_step"], agent_prompt=r["agent_prompt"],
            domain=r["domain"], language=r["language"],
            scenario_count=r["scenario_count"], created_at=r["created_at"],
            finished_at=r["finished_at"], result_json=r["result_json"],
            error=r["error"],
        )
        for r in rows
    ]
