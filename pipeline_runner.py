"""
Async pipeline runner.
Progress is written to SQLite synchronously from the pipeline thread
so the frontend poll always gets accurate step/percent updates.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any

from backend.jobs import update_job, update_job_sync
from src.pipeline import run_pipeline
from src.config import cfg

_ws_connections: dict[str, list[Any]] = {}

def register_ws(job_id: str, ws) -> None:
    _ws_connections.setdefault(job_id, []).append(ws)

def unregister_ws(job_id: str, ws) -> None:
    conns = _ws_connections.get(job_id, [])
    if ws in conns:
        conns.remove(ws)

async def _broadcast(job_id: str, payload: dict) -> None:
    dead = []
    for ws in _ws_connections.get(job_id, []):
        try:
            await ws.send_json(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        unregister_ws(job_id, ws)

async def run_pipeline_async(
    job_id: str,
    call_id: str,
    stereo_wav: Path,
    truth_sheet_path: Path,
    language: str = "hi-en",
    action_log: dict | None = None,
) -> None:
    """
    Runs the pipeline in a thread pool executor.
    progress_cb writes directly to SQLite (sync) so the frontend always
    sees accurate step/percent without async scheduling tricks.
    """

    loop = asyncio.get_event_loop()

    def sync_progress_cb(step: str, pct: int) -> None:
        """Called from the pipeline thread — writes directly to SQLite and broadcasts over WS."""
        print(f"  [{call_id}] [{pct:3d}%] {step}", flush=True)
        update_job_sync(job_id, status="running", progress=pct, current_step=step)
        try:
            asyncio.run_coroutine_threadsafe(
                _broadcast(job_id, {"step": step, "progress": pct, "status": "running"}),
                loop,
            )
        except Exception:
            pass

    await update_job(job_id, status="running", progress=0, current_step="starting")
    print(f"\n{'='*56}", flush=True)
    print(f"  VoiceProof — Starting analysis: {call_id}", flush=True)
    print(f"  Job ID: {job_id}", flush=True)
    print(f"{'='*56}", flush=True)

    result = await loop.run_in_executor(
        None,
        lambda: run_pipeline(
            call_id=call_id,
            stereo_wav=stereo_wav,
            truth_sheet_path=truth_sheet_path,
            language=language,
            action_log=action_log,
            run_round_trip=False,
            run_text_judge=True,
            progress_cb=sync_progress_cb,
            save=True,
        ),
    )

    if result.error:
        print(f"\n  [{call_id}] ERROR: {result.error}", flush=True)
        update_job_sync(job_id, status="error", progress=100,
                        current_step="error", error=result.error)
        await _broadcast(job_id, {"step": "error", "progress": 100, "error": result.error})
    else:
        report_path = cfg.REPORTS_DIR / f"{call_id}.json"
        report_json = report_path.read_text() if report_path.exists() else "{}"

        import json as _json
        score = _json.loads(report_json).get("score", {})
        print(f"\n{'='*56}", flush=True)
        print(f"  [{call_id}] DONE", flush=True)
        print(f"  Score  : {score.get('total', '?')}/100  ({score.get('verdict', '?')})", flush=True)
        print(f"  Reason : {score.get('reason', '')}", flush=True)
        print(f"  Time   : {result.duration_s}s", flush=True)
        print(f"{'='*56}\n", flush=True)

        await update_job(job_id, status="done", progress=100,
                         current_step="done", report_json=report_json)
        await _broadcast(job_id, {"step": "done", "progress": 100})
