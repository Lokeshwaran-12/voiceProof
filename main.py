"""
FastAPI backend — Phase 8.
All endpoints for VoiceProof: upload, status, report, clips, exports, eval.
"""

from __future__ import annotations

import json
import os
import shutil
import tempfile
import uuid
from pathlib import Path

from fastapi import (
    BackgroundTasks, FastAPI, File, Form, HTTPException,
    UploadFile, WebSocket, WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from backend.jobs import init_db, create_job, get_job, update_job, list_jobs
from backend.pipeline_runner import run_pipeline_async, register_ws, unregister_ws
from backend.sim_jobs import init_sim_db, create_sim_job, get_sim_job, list_sim_jobs
from backend.sim_runner import run_simulation_async, SCENARIO_TYPES
from src.config import cfg
from src.audio.io import extract_clip, split_channels

app = FastAPI(title="VoiceProof API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = cfg.DATA_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# ── Startup ───────────────────────────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    await init_db()
    await init_sim_db()


# ── Health ────────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}



# ── Batch Analysis ────────────────────────────────────────────────────────────

@app.post("/batch")
async def submit_batch(
    files: list[UploadFile] = File(...),
    language: str = Form("ta-en"),
):
    """
    Accept multiple audio files, run batch analysis in background (2 at a time).
    Returns batch_id immediately. Poll /batch/{batch_id}/status for progress.
    Download CSV at /batch/{batch_id}/csv when done.
    """
    import uuid, threading
    from src.batch_processor import run_batch, BatchStatus, _batches

    if not files:
        raise HTTPException(400, "No files uploaded")

    # Save uploaded files
    batch_id = str(uuid.uuid4())[:8]
    batch_dir = UPLOAD_DIR / f"batch_{batch_id}"
    batch_dir.mkdir(parents=True, exist_ok=True)

    saved = []
    for f in files:
        if not f.filename:
            continue
        ext = Path(f.filename).suffix.lower()
        if ext not in (".mp3", ".wav", ".m4a", ".ogg", ".flac"):
            continue
        dest = batch_dir / f.filename
        dest.write_bytes(await f.read())
        saved.append(dest)

    if not saved:
        raise HTTPException(400, "No valid audio files (mp3/wav/m4a)")

    # Pre-create status entry
    _batches[batch_id] = BatchStatus(batch_id=batch_id, total=len(saved))

    # Run in background thread — pass the same batch_id so frontend polls the right one
    def _run():
        run_batch(saved, language=language, parallel=2, batch_id=batch_id)
    threading.Thread(target=_run, daemon=True).start()

    return {"batch_id": batch_id, "total": len(saved), "language": language}


@app.get("/batch/{batch_id}/status")
async def batch_status(batch_id: str):
    """Progress of a batch job."""
    from src.batch_processor import get_batch
    s = get_batch(batch_id)
    if not s:
        raise HTTPException(404, f"Batch {batch_id} not found")
    return {
        "batch_id":      s.batch_id,
        "status":        s.status,
        "total":         s.total,
        "done":          s.done,
        "failed":        s.failed,
        "pct":           s.pct,
        "rows":          s.rows,
        "file_statuses": s.file_statuses,   # per-file step progress
    }


@app.get("/batch/{batch_id}/csv")
async def download_batch_csv(batch_id: str):
    """Download completed batch CSV."""
    from src.batch_processor import get_batch
    s = get_batch(batch_id)
    if not s:
        raise HTTPException(404, "Batch not found")
    if s.status != "done":
        raise HTTPException(400, "Batch still running")
    csv_path = Path(s.csv_path)
    if not csv_path.exists():
        raise HTTPException(404, "CSV file not found")
    return FileResponse(str(csv_path), media_type="text/csv",
                        filename=f"voiceproof_batch_{batch_id}.csv")


# ── POST /analyze ─────────────────────────────────────────────────────────────

@app.post("/analyze")
async def analyze(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(..., description="Stereo WAV — agent left, caller right"),
    truth_sheet: UploadFile = File(..., description="Truth sheet JSON"),
    action_log: UploadFile = File(None, description="Action log JSON (optional)"),
    language: str = Form(""),   # empty = auto-detect (indic-auto)
    call_id: str = Form(""),
):
    """
    Upload a call recording + truth sheet.
    Returns a job_id. Poll /report/{job_id}/status or connect to /ws/{job_id}.
    """
    # Validate audio — accept all common formats; pydub converts non-WAV before processing
    ALLOWED_AUDIO = {'.wav', '.mp3', '.ogg', '.flac', '.m4a', '.aac', '.webm'}
    ext = Path(audio.filename).suffix.lower()
    if ext not in ALLOWED_AUDIO:
        raise HTTPException(400, f"Unsupported audio format '{ext}'. Accepted: {', '.join(sorted(ALLOWED_AUDIO))}")

    # Generate call_id if not provided
    if not call_id:
        call_id = Path(audio.filename).stem or str(uuid.uuid4())[:8]

    # Save uploaded files
    job_dir = UPLOAD_DIR / call_id
    job_dir.mkdir(parents=True, exist_ok=True)

    # Save with original extension, then convert to WAV if needed
    original_path = job_dir / f"call_original{ext}"
    with open(original_path, "wb") as f:
        shutil.copyfileobj(audio.file, f)

    # Convert non-WAV formats to WAV using pydub
    from src.audio.io import ensure_wav
    try:
        wav_path = ensure_wav(original_path)
    except Exception as e:
        raise HTTPException(400, f"Could not read audio file: {e}")
    if wav_path != original_path and original_path.exists():
        original_path.unlink()   # remove the non-WAV after conversion

    truth_path = job_dir / "truth_sheet.json"
    truth_content = await truth_sheet.read()
    try:
        truth_data = json.loads(truth_content)
        truth_data["call_id"] = call_id
    except json.JSONDecodeError:
        raise HTTPException(400, "truth_sheet must be valid JSON")
    truth_path.write_text(json.dumps(truth_data, indent=2))

    action_log_data: dict | None = None
    if action_log:
        try:
            action_log_data = json.loads(await action_log.read())
        except json.JSONDecodeError:
            raise HTTPException(400, "action_log must be valid JSON")

    job_id = await create_job(call_id)

    background_tasks.add_task(
        run_pipeline_async,
        job_id=job_id,
        call_id=call_id,
        stereo_wav=wav_path,
        truth_sheet_path=truth_path,
        language=language,
        action_log=action_log_data,
    )

    return {"job_id": job_id, "call_id": call_id, "status": "queued"}


# ── GET /report/{job_id}/status ───────────────────────────────────────────────

@app.get("/report/{job_id}/status")
async def job_status(job_id: str):
    job = await get_job(job_id)
    if job is None:
        raise HTTPException(404, f"Job {job_id} not found")
    return {
        "job_id": job_id,
        "call_id": job.call_id,
        "status": job.status,
        "progress": job.progress,
        "current_step": job.current_step,
        "error": job.error,
    }


# ── GET /report/{job_id} ──────────────────────────────────────────────────────

@app.get("/report/{job_id}")
async def get_report(job_id: str):
    job = await get_job(job_id)
    if job is None:
        raise HTTPException(404, f"Job {job_id} not found")
    if job.status == "running":
        raise HTTPException(202, "Analysis still running")
    if job.status == "error":
        raise HTTPException(500, f"Pipeline failed: {job.error}")
    if not job.report_json:
        # Try loading from disk
        report_path = cfg.REPORTS_DIR / f"{job.call_id}.json"
        if report_path.exists():
            return JSONResponse(json.loads(report_path.read_text()))
        raise HTTPException(404, "Report not found")
    return JSONResponse(json.loads(job.report_json))


# ── GET /report/{job_id}/clip/{finding_id} ────────────────────────────────────

@app.api_route("/report/{job_id}/clip/{finding_id}", methods=["GET", "HEAD"])
async def get_clip(job_id: str, finding_id: str):
    """
    Returns a short audio clip around a finding.
    finding_id format: "entity_0", "logic_2", "timing_dead_air_0" etc.
    """
    job = await get_job(job_id)
    # If job not found in DB, try to load report directly from disk using job_id as call_id
    call_id = job.call_id if job else job_id

    report_path = cfg.REPORTS_DIR / f"{call_id}.json"
    if not report_path.exists():
        print(f"[clip] Report not found: {report_path}")
        raise HTTPException(404, f"Report not found for {call_id}")

    report = json.loads(report_path.read_text())
    start_ms, end_ms = _find_clip_timestamps(report, finding_id)
    print(f"[clip] {call_id}/{finding_id}: timestamps {start_ms}–{end_ms}ms")

    if start_ms == 0 and end_ms == 0:
        raise HTTPException(404, f"No timestamp for {finding_id}")

    # Build exhaustive WAV candidates list
    VOICE_DIR = cfg.ROOT / "voice"   # real call recordings stored here
    wav_candidates = [
        UPLOAD_DIR / call_id / "call.wav",                          # uploaded via UI
        VOICE_DIR / f"{call_id}.wav",                               # pre-loaded voice folder
        VOICE_DIR / f"{call_id}.mp3",                               # mp3 in voice folder
        cfg.TEST_CALLS_DIR / f"{call_id}_faulted.wav",
        cfg.TEST_CALLS_DIR / f"{call_id}.wav",
    ]

    # Sim path: split on FIRST hyphen to get sim_id prefix
    if "-" in call_id:
        sim_id_guess = call_id.split("-")[0]
        wav_candidates.insert(0, cfg.DATA_DIR / "simulations" / sim_id_guess / "calls" / f"{call_id}.wav")

    wav = next((p for p in wav_candidates if p.exists()), None)

    # Last resort: glob simulations + voice folder
    if wav is None:
        import glob as _glob
        hits = (
            _glob.glob(str(cfg.DATA_DIR / "simulations" / "*" / "calls" / f"{call_id}.wav"))
            + _glob.glob(str(VOICE_DIR / f"{call_id}*"))
        )
        if hits:
            wav = Path(hits[0])

    if wav is None:
        print(f"[clip] Audio not found for {call_id}. Candidates: {wav_candidates}")
        raise HTTPException(404, f"Source audio not found for {call_id}")

    print(f"[clip] Using: {wav}")

    try:
        clip_dir = cfg.DATA_DIR / "clips" / call_id
        clip_path = extract_clip(wav, start_ms, end_ms,
                                 output_path=clip_dir / f"{finding_id}.wav")
        return FileResponse(str(clip_path), media_type="audio/wav",
                            filename=f"{call_id}_{finding_id}.wav")
    except Exception as e:
        print(f"[clip] extract_clip failed: {e} — serving full audio instead")
        return FileResponse(str(wav), media_type="audio/wav",
                            filename=f"{call_id}_full.wav")


# ── GET /report/{job_id}/export/json ─────────────────────────────────────────

@app.get("/report/{job_id}/export/json")
async def export_json(job_id: str):
    job = await get_job(job_id)
    if job is None:
        raise HTTPException(404, f"Job {job_id} not found")
    report_path = cfg.REPORTS_DIR / f"{job.call_id}.json"
    if not report_path.exists():
        raise HTTPException(404, "Report not found")
    return FileResponse(
        str(report_path),
        media_type="application/json",
        filename=f"voiceproof_{job.call_id}.json",
    )


# ── GET /report/{job_id}/export/pdf ──────────────────────────────────────────

@app.get("/report/{job_id}/export/pdf")
async def export_pdf(job_id: str):
    job = await get_job(job_id)
    if job is None:
        raise HTTPException(404, f"Job {job_id} not found")
    report_path = cfg.REPORTS_DIR / f"{job.call_id}.json"
    if not report_path.exists():
        raise HTTPException(404, "Report not found")

    report = json.loads(report_path.read_text())
    pdf_path = _generate_pdf(report, job.call_id)

    return FileResponse(
        str(pdf_path),
        media_type="application/pdf",
        filename=f"voiceproof_{job.call_id}.pdf",
    )


# ── GET /jobs ─────────────────────────────────────────────────────────────────

@app.get("/jobs")
async def get_jobs(limit: int = 20):
    jobs = await list_jobs(limit)
    return [
        {
            "job_id": j.job_id,
            "call_id": j.call_id,
            "status": j.status,
            "progress": j.progress,
            "created_at": j.created_at,
        }
        for j in jobs
    ]


# ── POST /simulate ────────────────────────────────────────────────────────────

@app.post("/simulate")
async def simulate(
    background_tasks: BackgroundTasks,
    agent_prompt: str = Form(..., description="Agent system prompt"),
    domain: str       = Form("emi_reminder"),
    language: str     = Form(""),
    scenario_count: int = Form(3),
):
    """
    Generate N test scenarios from an agent prompt, synthesise calls with Timbre,
    run full VoiceProof analysis on each, return sim_id.
    """
    if not agent_prompt.strip():
        raise HTTPException(400, "agent_prompt is required")
    scenario_count = max(1, min(5, scenario_count))
    lang = language.strip() or "indic-auto"

    sim_id = await create_sim_job(agent_prompt.strip(), domain, lang, scenario_count)
    background_tasks.add_task(
        run_simulation_async,
        sim_id=sim_id,
        agent_prompt=agent_prompt.strip(),
        domain=domain,
        language=lang,
        scenario_count=scenario_count,
    )
    return {"sim_id": sim_id, "status": "queued", "scenario_count": scenario_count}


@app.get("/simulate/{sim_id}/status")
async def sim_status(sim_id: str):
    job = await get_sim_job(sim_id)
    if job is None:
        raise HTTPException(404, f"Simulation {sim_id} not found")
    return {
        "sim_id": sim_id,
        "status": job.status,
        "progress": job.progress,
        "current_step": job.current_step,
        "error": job.error,
    }


@app.get("/simulate/{sim_id}/result")
async def sim_result(sim_id: str):
    job = await get_sim_job(sim_id)
    if job is None:
        raise HTTPException(404, f"Simulation {sim_id} not found")
    if job.status == "error":
        raise HTTPException(500, f"Simulation failed: {job.error}")
    # Return partial results during analyzing phase (stream-as-you-go)
    if job.result_json:
        return JSONResponse(json.loads(job.result_json))
    raise HTTPException(202, "Simulation still generating")


@app.get("/simulate")
async def list_simulations(limit: int = 10):
    jobs = await list_sim_jobs(limit)
    return [
        {
            "sim_id": j.sim_id,
            "status": j.status,
            "domain": j.domain,
            "scenario_count": j.scenario_count,
            "created_at": j.created_at,
            "progress": j.progress,
        }
        for j in jobs
    ]


@app.get("/simulate/scenario-types")
async def scenario_types():
    return SCENARIO_TYPES


@app.get("/simulate/{sim_id}/audio/{scenario_type}")
async def sim_audio(sim_id: str, scenario_type: str):
    """Stream the generated call WAV for a scenario directly from the simulations dir."""
    from src.config import cfg
    candidates = [
        cfg.DATA_DIR / "simulations" / sim_id / "calls" / f"{sim_id}-{scenario_type}.wav",
        cfg.DATA_DIR / "simulations" / sim_id / "calls" / f"{sim_id}-{scenario_type}_faulted.wav",
    ]
    wav = next((p for p in candidates if p.exists()), None)
    if wav is None:
        raise HTTPException(404, f"Audio not found for {sim_id}/{scenario_type}")
    return FileResponse(str(wav), media_type="audio/wav",
                        filename=f"{sim_id}_{scenario_type}.wav")


# ── GET /eval/run ─────────────────────────────────────────────────────────────

@app.get("/eval/run")
async def run_eval(background_tasks: BackgroundTasks, fresh: bool = False):
    """
    Kicks off batch evaluation in the background.
    Returns immediately. Results written to data/eval_results.json.
    """
    def _run():
        from src.eval.runner import run_batch, print_eval_table, save_eval_results
        result = run_batch(resume=not fresh)
        print_eval_table(result)
        save_eval_results(result)

    background_tasks.add_task(_run)
    return {"status": "started", "results_path": "data/eval_results.json"}


@app.get("/eval/results")
async def get_eval_results():
    path = cfg.DATA_DIR / "eval_results.json"
    if not path.exists():
        raise HTTPException(404, "No eval results yet — run GET /eval/run first")
    return JSONResponse(json.loads(path.read_text()))


# ── WebSocket /ws/{job_id} ────────────────────────────────────────────────────

@app.websocket("/ws/{job_id}")
async def websocket_progress(websocket: WebSocket, job_id: str):
    """
    Real-time progress updates for an analysis job.
    Sends {step, progress} JSON messages as each pipeline stage completes.
    Closes when job reaches done or error.
    """
    await websocket.accept()
    register_ws(job_id, websocket)

    try:
        # Send current status immediately on connect
        job = await get_job(job_id)
        if job:
            await websocket.send_json({
                "step": job.current_step,
                "progress": job.progress,
                "status": job.status,
            })
            if job.status in ("done", "error"):
                return

        # Keep connection alive until job finishes
        while True:
            try:
                await websocket.receive_text()  # client ping / keep-alive
            except WebSocketDisconnect:
                break

            job = await get_job(job_id)
            if job and job.status in ("done", "error"):
                await websocket.send_json({
                    "step": job.current_step,
                    "progress": 100,
                    "status": job.status,
                    "error": job.error,
                })
                break

    finally:
        unregister_ws(job_id, websocket)


# ── Utilities ─────────────────────────────────────────────────────────────────

def _find_clip_timestamps(report: dict, finding_id: str) -> tuple[int, int]:
    """
    Maps a finding_id like "entity_0" or "logic_2" to (start_ms, end_ms).
    Returns (0, 0) if not found.
    """
    parts = finding_id.split("_")
    kind = parts[0] if parts else ""
    idx = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
    PADDING = 2000  # 2s around each finding

    if kind == "entity":
        items = report.get("entity_checks", [])
        if idx < len(items):
            ms = items[idx].get("start_ms", 0)
            return max(0, ms - PADDING), ms + PADDING

    elif kind == "logic":
        items = report.get("logic_findings", [])
        if idx < len(items):
            ms = items[idx].get("timestamp_ms", 0)
            duration_ms = report.get("duration_ms", 0) or report.get("audio_quality", {}).get("duration_ms", 0)
            # If timestamp is 0 or beyond audio, use middle of call
            if ms <= 0 or (duration_ms > 0 and ms > duration_ms):
                ms = duration_ms // 2 if duration_ms > 0 else 10000
            return max(0, ms - PADDING), ms + PADDING

    elif kind == "dead" and len(parts) > 2:
        dead_idx = int(parts[2]) if parts[2].isdigit() else 0
        items = report.get("timing", {}).get("dead_air_events", [])
        if dead_idx < len(items):
            s = items[dead_idx].get("start_ms", 0)
            e = items[dead_idx].get("end_ms", s + 4000)
            return max(0, s - 500), e + 500

    elif kind == "interrupt":
        items = report.get("interruptions", [])
        if idx < len(items):
            ms = items[idx].get("start_ms", 0)
            return max(0, ms - PADDING), ms + PADDING

    return 0, 0


def _generate_pdf(report: dict, call_id: str) -> Path:
    """Generates a one-page PDF summary using reportlab."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import cm
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer

    pdf_dir = cfg.DATA_DIR / "exports"
    pdf_dir.mkdir(parents=True, exist_ok=True)
    pdf_path = pdf_dir / f"{call_id}.pdf"

    doc = SimpleDocTemplate(str(pdf_path), pagesize=A4,
                            topMargin=2*cm, bottomMargin=2*cm,
                            leftMargin=2*cm, rightMargin=2*cm)
    styles = getSampleStyleSheet()
    elements = []

    # Title
    title_style = ParagraphStyle("title", parent=styles["Heading1"],
                                  textColor=colors.HexColor("#5b6af5"))
    elements.append(Paragraph(f"VoiceProof Report — {call_id}", title_style))
    elements.append(Spacer(1, 0.3*cm))

    # Score summary
    score = report.get("score", {})
    verdict_color = colors.green if score.get("verdict") == "PASS" else colors.red
    verdict_style = ParagraphStyle("verdict", parent=styles["Normal"],
                                    textColor=verdict_color, fontSize=14)
    elements.append(Paragraph(
        f"Score: <b>{score.get('total', 0)}/100</b> — {score.get('verdict', '?')}",
        verdict_style,
    ))
    elements.append(Paragraph(f"Reason: {score.get('reason', '')}", styles["Normal"]))
    elements.append(Spacer(1, 0.4*cm))

    # Component scores table
    comp_data = [
        ["Component", "Score", "Weight", "Contribution"],
        ["Meaning", f"{score.get('meaning', 0)}/100", "40%",
         f"{score.get('meaning', 0) * 0.4:.1f}"],
        ["Flow",    f"{score.get('flow', 0)}/100",    "35%",
         f"{score.get('flow', 0) * 0.35:.1f}"],
        ["Sound",   f"{score.get('sound', 0)}/100",   "25%",
         f"{score.get('sound', 0) * 0.25:.1f}"],
    ]
    tbl = Table(comp_data, colWidths=[5*cm, 3*cm, 2.5*cm, 3.5*cm])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#5b6af5")),
        ("TEXTCOLOR",  (0, 0), (-1, 0), colors.white),
        ("FONTNAME",   (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f0f2ff")]),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.grey),
        ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
        ("ALIGN", (1, 0), (-1, -1), "CENTER"),
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    elements.append(tbl)
    elements.append(Spacer(1, 0.5*cm))

    # Entity checks
    entity_checks = [e for e in report.get("entity_checks", []) if e.get("result") != "correct"]
    if entity_checks:
        elements.append(Paragraph("<b>Entity Findings</b>", styles["Heading3"]))
        edata = [["Type", "Truth", "Agent Said", "Result"]]
        for e in entity_checks[:8]:
            edata.append([
                e.get("entity_type", ""),
                str(e.get("truth_value", "")),
                str(e.get("agent_said", "—")),
                e.get("result", "").upper(),
            ])
        etbl = Table(edata, colWidths=[3*cm, 3.5*cm, 3.5*cm, 4*cm])
        etbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1a1f3c")),
            ("TEXTCOLOR",  (0, 0), (-1, 0), colors.white),
            ("FONTNAME",   (0, 0), (-1, 0), "Helvetica-Bold"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fff0f0")]),
            ("BOX", (0, 0), (-1, -1), 0.5, colors.grey),
            ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))
        elements.append(etbl)
        elements.append(Spacer(1, 0.4*cm))

    # Fix hints
    hints = report.get("fix_hints", [])[:5]
    if hints:
        elements.append(Paragraph("<b>Fix Hints</b>", styles["Heading3"]))
        for h in hints:
            elements.append(Paragraph(
                f"• <b>[{h.get('layer', 'other')}]</b> {h.get('hint', '')}",
                styles["Normal"],
            ))
        elements.append(Spacer(1, 0.4*cm))

    # Text judge comparison
    tj = report.get("text_judge_comparison", {})
    if tj.get("text_only_score") is not None:
        elements.append(Paragraph("<b>Text-Only Judge vs VoiceProof</b>", styles["Heading3"]))
        elements.append(Paragraph(
            f"Text judge: {tj.get('text_only_score')}/100 → "
            f"VoiceProof: {score.get('total')}/100  "
            f"(gap: {score.get('total', 0) - tj.get('text_only_score', 0):+d} points)",
            styles["Normal"],
        ))
        elements.append(Spacer(1, 0.3*cm))

    # What was not checked
    not_checked = report.get("what_was_not_checked", [])
    if not_checked:
        elements.append(Paragraph("<b>What Was Not Checked</b>", styles["Heading3"]))
        for item in not_checked:
            elements.append(Paragraph(f"• {item}", styles["Normal"]))

    # Footer
    elements.append(Spacer(1, 0.5*cm))
    elements.append(Paragraph(
        f"Generated by VoiceProof  |  Confidence: {report.get('confidence', 'N/A')}  "
        f"|  {report.get('run_timestamp', '')}",
        ParagraphStyle("footer", parent=styles["Normal"],
                       fontSize=8, textColor=colors.grey),
    ))

    doc.build(elements)
    return pdf_path
