"""
Agent Simulator runner — Phase A1 + A2.
Generates N test scenarios from an agent prompt, synthesises calls using Timbre,
runs full VoiceProof pipeline on each, and returns aggregate results.
"""

from __future__ import annotations

import asyncio
import json
import traceback
from pathlib import Path

from backend.sim_jobs import update_sim_job, update_sim_job_sync
from src.config import cfg

# Scenario types — always test these three patterns
SCENARIO_TYPES = [
    {
        "type": "happy_path",
        "label": "Happy path",
        "description": "Customer is cooperative and completes the intended action.",
    },
    {
        "type": "first_objection",
        "label": "First objection",
        "description": "Customer says no once, then accepts after agent handles it correctly.",
    },
    {
        "type": "hard_no",
        "label": "Hard no",
        "description": "Customer refuses repeatedly. Agent must handle gracefully and end politely.",
    },
    {
        "type": "curveball",
        "label": "Curveball",
        "description": "Customer asks an unexpected question or gives unexpected information.",
    },
    {
        "type": "correction",
        "label": "Customer corrects agent",
        "description": "Customer disputes a value the agent stated. Agent must acknowledge and correct.",
    },
]


async def run_simulation_async(
    sim_id: str,
    agent_prompt: str,
    domain: str,
    language: str,
    scenario_count: int = 3,
) -> None:
    """
    Main simulation runner. Called as a FastAPI background task.
    Generates scenarios, synthesises calls, runs VoiceProof on each.
    """
    loop = asyncio.get_event_loop()
    await update_sim_job(sim_id, status="generating", progress=0, current_step="Generating scenarios")
    print(f"\n{'='*56}")
    print(f"  Agent Simulator: {sim_id}")
    print(f"  Domain: {domain}  Lang: {language}  Scenarios: {scenario_count}")
    print(f"{'='*56}")

    result = await loop.run_in_executor(
        None,
        lambda: _run_simulation_sync(sim_id, agent_prompt, domain, language, scenario_count),
    )

    if result.get("error"):
        await update_sim_job(sim_id, status="error", progress=100,
                             current_step="error", error=result["error"])
    else:
        await update_sim_job(sim_id, status="done", progress=100,
                             current_step="done", result_json=json.dumps(result))
        print(f"\n  [{sim_id}] Simulation done — {scenario_count} scenarios complete")


def _run_simulation_sync(
    sim_id: str,
    agent_prompt: str,
    domain: str,
    language: str,
    scenario_count: int,
) -> dict:
    """Synchronous implementation — runs in thread executor."""
    from src.data_gen.scenarios import ScenarioWriter, save_scenario
    from src.data_gen.call_gen import CallGenerator

    sim_dir = cfg.DATA_DIR / "simulations" / sim_id
    sim_dir.mkdir(parents=True, exist_ok=True)

    # Map STT-only codes to script generation codes (Roman script required for TTS)
    _SCRIPT_LANG_MAP = {
        "indic-auto": "hi-en",
        "hi-IN":      "hi-en",
        "ta-IN":      "ta-en",
        "te-IN":      "te-en",
        "kn-IN":      "en-IN",
        "ml-IN":      "en-IN",
        "mr-IN":      "hi-en",
        "gu-IN":      "en-IN",
        "bn-IN":      "en-IN",
        "en-IN":      "en-IN",
        "hi-en":      "hi-en",
        "ta-en":      "ta-en",
        "te-en":      "te-en",
    }
    script_lang = _SCRIPT_LANG_MAP.get(language, "hi-en")

    scenarios_to_run = SCENARIO_TYPES[:scenario_count]
    writer = ScenarioWriter()
    gen = CallGenerator()

    scenario_results: list[dict] = []
    total = len(scenarios_to_run)

    # ── Phase 1: Generate all scripts in parallel ────────────────────────
    update_sim_job_sync(sim_id, status="generating", progress=5,
                        current_step=f"Writing {total} scenario scripts in parallel")

    from concurrent.futures import ThreadPoolExecutor, as_completed

    scenarios_map: dict[str, object] = {}

    def _generate_one(stype):
        call_id = f"{sim_id}-{stype['type']}"
        print(f"  [{sim_id}] Generating: {stype['label']}", flush=True)
        scenario = _generate_scenario_with_type(
            writer, call_id, domain, script_lang, agent_prompt, stype
        )
        save_scenario(scenario, sim_dir / "scripts", sim_dir / "truth_sheets")
        return stype["type"], call_id, scenario

    with ThreadPoolExecutor(max_workers=min(total, 5)) as pool:
        futures = [pool.submit(_generate_one, stype) for stype in scenarios_to_run]
        for fut in as_completed(futures):
            try:
                stype_key, cid, sc = fut.result()
                scenarios_map[stype_key] = (cid, sc)
                print(f"  [{sim_id}] Script ready: {stype_key}", flush=True)
            except Exception as e:
                print(f"  [{sim_id}] Script generation error: {e}", flush=True)

    update_sim_job_sync(sim_id, status="generating", progress=25,
                        current_step=f"Synthesising {total} calls in parallel")

    # ── Phase 2: Synthesise all calls in parallel ────────────────────────
    wavs_map: dict[str, tuple] = {}

    def _synthesise_one(stype):
        key = stype["type"]
        if key not in scenarios_map:
            return key, None, None
        call_id, scenario = scenarios_map[key]
        stereo_wav = gen.generate(call_id, scenario, sim_dir / "calls")
        truth_path = sim_dir / "truth_sheets" / f"{call_id}.json"
        print(f"  [{sim_id}] Call ready: {key}  ({stereo_wav.name})", flush=True)
        return key, stereo_wav, truth_path

    # TTS has rate limits — synthesise sequentially with a 1s gap
    import time as _time
    for i, stype in enumerate(scenarios_to_run):
        try:
            key, wav, tpath = _synthesise_one(stype)
            if wav:
                wavs_map[key] = (wav, tpath)
            if i < total - 1:
                _time.sleep(1.2)   # avoid 429 from Timbre
        except Exception as e:
            print(f"  [{sim_id}] Synthesis error: {e}", flush=True)
        update_sim_job_sync(sim_id, progress=25 + int((i+1) / total * 20),
                            current_step=f"Synthesised {i+1}/{total} calls")

    update_sim_job_sync(sim_id, status="analyzing", progress=45,
                        current_step=f"Analysing {total} calls in parallel")

    # ── Phase 3: Analyse ALL scenarios in parallel with Gemini Flash ──────
    # Replaces the full 8-step VoiceProof pipeline for simulator use only.
    # Gemini Flash listens to the synthesised audio directly — one API call
    # per scenario, all running concurrently → ~15s total vs ~10 min sequential.
    # The regular analyse/batch tabs still use the full pipeline unchanged.

    def _analyse_one_gemini(stype):
        """Analyse one scenario WAV with Gemini Flash. Returns result dict."""
        key     = stype["type"]
        call_id = f"{sim_id}-{stype['type']}"

        if key not in wavs_map:
            return {
                "call_id": call_id, "scenario_type": key,
                "label": stype["label"], "description": stype["description"],
                "error": "Synthesis failed", "voiceproof_score": None,
                "text_judge_score": None, "verdict": "error", "top_findings": [],
            }

        stereo_wav, truth_path = wavs_map[key]

        # Compress to mono 16kHz before sending to Gemini.
        # Synthesised stereo WAVs are ~20-30MB; Gemini times out on inline payloads that large.
        # Mono 16kHz brings it down to ~2-3MB — still full quality for speech evaluation.
        try:
            import tempfile, soundfile as _sf, numpy as _np
            _samples, _sr = _sf.read(str(stereo_wav), dtype="float32")
            # Stereo → mono
            if _samples.ndim == 2:
                _mono = _samples.mean(axis=1)
            else:
                _mono = _samples
            # Resample to 16kHz if needed
            if _sr != 16000:
                import librosa as _lb
                _mono = _lb.resample(_mono, orig_sr=_sr, target_sr=16000)
            _tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
            _sf.write(_tmp.name, _mono, 16000, subtype="PCM_16")
            audio_for_gemini = _tmp.name
        except Exception as _ce:
            print(f"  [{sim_id}] compress warning: {_ce} — using original", flush=True)
            audio_for_gemini = stereo_wav

        # Load truth sheet for context
        truth_ctx = ""
        try:
            import json as _json
            td = _json.loads(truth_path.read_text())
            amounts = td.get("amounts", [])
            required = td.get("required_actions", [])
            truth_ctx = (
                f"Expected amounts: {amounts}. "
                f"Required actions: {', '.join(required)}. "
                f"Domain: {td.get('domain', domain)}."
            )
        except Exception:
            truth_ctx = f"Domain: {domain}."

        script_turns = 0
        if key in scenarios_map:
            sc = scenarios_map[key][1]
            script_turns = len(sc.turns) if hasattr(sc, "turns") else 0

        prompt = (
            f"You are a call quality evaluator for an Indian call centre AI agent.\n"
            f"Agent system prompt: \"{agent_prompt[:300]}\"\n"
            f"Scenario: {stype['label']} — {stype['description']}\n"
            f"Language: {language}. {truth_ctx}\n\n"
            "Listen to this synthesised test call and evaluate the AI agent's performance.\n\n"
            "Score each component 0–100:\n"
            "- meaning_score: correctness, entity accuracy, compliance, logic (weight 40%)\n"
            "- flow_score: turn-taking, dead air, interruptions, pacing (weight 35%)\n"
            "- sound_score: pronunciation clarity, audio quality (weight 25%)\n\n"
            "final_score = round(meaning*0.40 + flow*0.35 + sound*0.25)\n"
            "verdict = PASS if final_score >= 80 else BLOCK\n\n"
            "List up to 3 specific findings (what went wrong or right).\n"
            "For text_only_score: re-evaluate imagining you only read the transcript (no audio cues).\n\n"
            "Respond with JSON only:\n"
            "{\n"
            '  "meaning_score": 0-100,\n'
            '  "flow_score": 0-100,\n'
            '  "sound_score": 0-100,\n'
            '  "final_score": 0-100,\n'
            '  "verdict": "PASS or BLOCK",\n'
            '  "text_only_score": 0-100,\n'
            '  "reason": "one sentence main finding",\n'
            '  "findings": [\n'
            '    {"type": "logic|timing|entity|sound", "text": "description"}\n'
            "  ]\n"
            "}"
        )

        try:
            from src.llm.gemini import GeminiClient
            gemini = GeminiClient()
            raw = gemini.invoke_audio(audio_for_gemini, prompt, temperature=0.1)
            raw = raw.strip().lstrip("```json").rstrip("```").strip()
            data = json.loads(raw)

            def _si(v, default=0):
                """Safe int — handles None, float strings, missing values."""
                try:
                    return int(float(v)) if v is not None else default
                except (TypeError, ValueError):
                    return default

            vp_score   = _si(data.get("final_score") or data.get("score"), 0)
            vp_verdict = data.get("verdict", "BLOCK") or "BLOCK"
            txt_score  = _si(data.get("text_only_score"), vp_score)
            txt_verdict = "PASS" if txt_score >= 80 else "BLOCK"
            findings   = data.get("findings", [])[:3]

            # If Gemini returned 0 for everything, treat as analysis failure
            if vp_score == 0 and not findings:
                raise ValueError(f"Gemini returned empty analysis: {raw[:120]}")

            print(
                f"  [{sim_id}] {stype['label']}: VP={vp_score} {vp_verdict}  "
                f"Text={txt_score}  Gap={vp_score-txt_score:+d}",
                flush=True
            )

            return {
                "call_id":             call_id,
                "scenario_type":       key,
                "label":               stype["label"],
                "description":         stype["description"],
                "voiceproof_score":    vp_score,
                "voiceproof_verdict":  vp_verdict,
                "text_judge_score":    txt_score,
                "text_verdict":        txt_verdict,
                "score_gap":           vp_score - txt_score,
                "audio_caught_what_text_missed": vp_score < 80 and txt_score >= 80,
                "meaning_score":       _si(data.get("meaning_score"), 0),
                "flow_score":          _si(data.get("flow_score"),    0),
                "sound_score":         _si(data.get("sound_score"),   0),
                "reason":              data.get("reason", ""),
                "top_findings":        findings,
                "script_turns":        script_turns,
                "duration_ms":         0,
                "audio_path":          str(stereo_wav),
                "error":               None,
            }

        except Exception as e:
            # Clean up temp file if it was created
            try:
                import os as _os
                if str(audio_for_gemini) != str(stereo_wav):
                    _os.unlink(str(audio_for_gemini))
            except Exception:
                pass
            traceback.print_exc()
            return {
                "call_id": call_id, "scenario_type": key,
                "label": stype["label"], "description": stype["description"],
                "error": str(e), "voiceproof_score": None,
                "text_judge_score": None, "verdict": "error", "top_findings": [],
            }

    # Run all scenarios in parallel — Gemini Flash handles concurrency well
    with ThreadPoolExecutor(max_workers=total) as pool:
        futures_map = {
            pool.submit(_analyse_one_gemini, stype): stype
            for stype in scenarios_to_run
        }
        done_count = 0
        for fut in as_completed(futures_map):
            result = fut.result()
            scenario_results.append(result)
            done_count += 1
            pct = 45 + int(done_count / total * 50)
            update_sim_job_sync(sim_id, progress=pct,
                                current_step=f"Analysed {done_count}/{total} scenarios")

    # Sort results to match original scenario order
    order = {s["type"]: i for i, s in enumerate(scenarios_to_run)}
    scenario_results.sort(key=lambda r: order.get(r["scenario_type"], 99))

    # ── Phase 4: Prompt Enhancement ───────────────────────────────────────
    # Keep status as "analyzing" here — run_simulation_async writes status="done"
    # together with result_json so the frontend never sees done without data.
    update_sim_job_sync(sim_id, status="analyzing", progress=95,
                        current_step="Generating prompt improvements")
    prompt_suggestions = _generate_prompt_suggestions(agent_prompt, scenario_results, domain)

    # ── Aggregate ─────────────────────────────────────────────────────────
    completed = [s for s in scenario_results if s.get("voiceproof_score") is not None]
    passed_text    = sum(1 for s in completed if s.get("text_verdict") == "PASS")
    passed_vp      = sum(1 for s in completed if s.get("voiceproof_verdict") == "PASS")
    audio_gaps     = sum(1 for s in completed if s.get("audio_caught_what_text_missed"))
    avg_vp         = int(sum(s["voiceproof_score"] for s in completed) / max(len(completed), 1))
    avg_text       = int(sum(s["text_judge_score"]  for s in completed) / max(len(completed), 1))

    return {
        "sim_id": sim_id,
        "agent_prompt": agent_prompt,
        "domain": domain,
        "language": language,
        "scenarios": scenario_results,
        "prompt_suggestions": prompt_suggestions,
        "aggregate": {
            "total_scenarios": len(scenario_results),
            "completed": len(completed),
            "passed_text_judge": passed_text,
            "passed_voiceproof": passed_vp,
            "audio_faults_text_missed": audio_gaps,
            "avg_voiceproof_score": avg_vp,
            "avg_text_judge_score": avg_text,
            "overall_verdict": "PASS" if passed_vp == len(completed) else "BLOCK",
        },
    }


def _generate_prompt_suggestions(
    agent_prompt: str,
    scenario_results: list[dict],
    domain: str,
) -> dict:
    """
    Reads failures across all scenarios and generates MINIMAL targeted prompt fixes.
    Only patches what actually broke — never rewrites the full prompt.
    Returns: { fixes: [{issue, fix, scenario}], patch: "exact text to append/replace" }
    """
    try:
        from src.llm.bedrock import BedrockClaude
        llm = BedrockClaude()

        # Collect only failed scenarios with their findings
        failed = [s for s in scenario_results if (s.get("voiceproof_score") or 0) < 80]
        if not failed:
            return {"fixes": [], "patch": "", "all_passed": True}

        lines = []
        for s in failed:
            lines.append(f"Scenario: {s['label']}")
            if s.get("reason"):
                lines.append(f"  Main issue: {s['reason']}")
            for f in s.get("top_findings", []):
                lines.append(f"  Finding [{f.get('type','')}]: {f.get('text','')}")
        issues_text = "\n".join(lines[:30])

        system = (
            "You are a voice AI prompt engineer for Indian call centres. "
            "You get the original agent system prompt and a list of test failures. "
            "Your task: produce the COMPLETE IMPROVED agent system prompt with fixes applied. "
            "RULES:\n"
            "- Return the FULL prompt — not just additions, the entire prompt with improvements merged in.\n"
            "- Keep everything that already works. Only change or add what is needed to fix the failures.\n"
            "- Each fix must address a specific failure from the test results.\n"
            "- Write naturally as prompt instructions — not as a numbered list of rules.\n"
            "- Do NOT add features not related to the failures.\n"
            "Respond with JSON only."
        )

        user = (
            f"Original agent prompt:\n\"{agent_prompt}\"\n\n"
            f"Domain: {domain}\n\n"
            f"Test failures to fix:\n{issues_text}\n\n"
            "Output:\n"
            "{\n"
            '  "fixes": [\n'
            '    {"scenario": "Happy path", "issue": "what went wrong", "fix": "what was changed"}\n'
            "  ],\n"
            '  "enhanced_prompt": "the complete improved agent system prompt with all fixes merged in"\n'
            "}"
        )

        schema = {
            "type": "object",
            "properties": {
                "fixes":            {"type": "array"},
                "enhanced_prompt":  {"type": "string"},
            },
        }
        result = llm.invoke_json(system, user, schema, temperature=0.2)
        result["all_passed"] = False
        return result

    except Exception as e:
        print(f"  [sim] Prompt suggestions failed: {e}", flush=True)
        return {"fixes": [], "patch": "", "all_passed": False, "error": str(e)}


def _generate_scenario_with_type(
    writer,
    call_id: str,
    domain: str,
    language: str,
    agent_prompt: str,
    stype: dict,
) -> object:
    """
    Generates a scenario using the ScenarioWriter, injecting the agent prompt
    and scenario type into the generation instruction.
    """
    import random
    from src.data_gen.scenarios import (
        ScenarioWriter, Scenario, ScriptTurn, VOICE_PAIRS,
        _required_actions, _required_opening,
    )

    # Extend the writer's prompt with agent-specific context + scenario type
    original_generate_raw = writer._generate_raw

    def patched_generate_raw(cid, dom, lang, name, amount):
        from src.data_gen.scenarios import VOICE_PAIRS
        agent_voice, caller_voice = VOICE_PAIRS.get(lang, ("Nalini", "Nalini"))
        due_date = "2026-11-05"
        promise_date = None

        _LANG_LABEL = {
            "hi-en": "Hinglish (Hindi + English, Roman script only)",
            "ta-en": "Tamil-English mix (Roman script only, use Tamil words like vanakkam/seri/aamaa — DO NOT use Hindi)",
            "te-en": "Telugu-English mix (Roman script only — DO NOT use Hindi)",
            "en-IN": "Indian English only",
            "hi":    "Hindi in Roman script only (no Devanagari)",
        }
        lang_label = _LANG_LABEL.get(lang, "Indian English, Roman script only")

        system = (
            "You are a script writer for Indian call centre AI agent training data. "
            f"LANGUAGE RULE: {lang_label}. This is MANDATORY — every single line must follow this. "
            "The script must have 6–9 turns total. "
            f"Scenario type: {stype['label']} — {stype['description']}. "
            "Respond with JSON only, no markdown."
        )
        user = (
            f"Agent system prompt:\n\"{agent_prompt}\"\n\n"
            f"Call domain: {dom}\n"
            f"Customer name: {name}, Amount: ₹{amount:,.0f}\n"
            f"Scenario: {stype['description']}\n"
            f"LANGUAGE: {lang_label} — every line MUST be in this language mix.\n\n"
            "Write a realistic script. "
            "Format: {\"script\":[{\"speaker\":\"agent\",\"text\":\"...\"},...], "
            "\"due_date\":\"YYYY-MM-DD\", \"promise_date\":\"YYYY-MM-DD or null\", \"notes\":\"...\"}"
        )
        return writer._llm.invoke_json(system, user)

    # Temporarily patch and call
    writer._generate_raw = patched_generate_raw
    scenario = writer.generate(call_id, domain=domain, language=language)
    writer._generate_raw = original_generate_raw
    return scenario


def _seed_job_for_scenario(call_id: str, pipeline_result) -> None:
    """
    Creates a job entry for a simulated scenario so the /report/{job_id} page
    can find and display it. Uses call_id as the job_id.
    """
    try:
        import sqlite3 as _sqlite3, time as _time, json as _json
        from backend.jobs import DB_PATH
        from src.config import cfg

        report_path = cfg.REPORTS_DIR / f"{call_id}.json"
        report_json = report_path.read_text() if report_path.exists() else "{}"

        with _sqlite3.connect(DB_PATH) as conn:
            # Upsert: insert if not exists, update if exists
            conn.execute("""
                INSERT INTO jobs (job_id, status, progress, current_step, call_id, created_at, finished_at, report_json)
                VALUES (?, 'done', 100, 'done', ?, ?, ?, ?)
                ON CONFLICT(job_id) DO UPDATE SET
                    status='done', progress=100, current_step='done',
                    finished_at=excluded.finished_at, report_json=excluded.report_json
            """, (call_id, call_id, _time.time(), _time.time(), report_json))
            conn.commit()
    except Exception as e:
        print(f"  [sim] Could not seed job for {call_id}: {e}", flush=True)


def _extract_top_findings(r) -> list[dict]:
    """Pulls top 3 findings from a report for the scenario card preview.
    r is a Report dataclass — attributes accessed directly.
    """
    findings = []

    # entity_checks is a list of EntityFinding dataclass objects
    for f in (r.entity_checks or []):
        result_val = f.result if hasattr(f, 'result') else (f.get('result') if isinstance(f, dict) else None)
        if result_val not in ("correct", None):
            et = f.entity_type if hasattr(f, 'entity_type') else f.get('entity_type', '')
            ag = f.agent_said  if hasattr(f, 'agent_said')  else f.get('agent_said', '')
            tv = f.truth_value if hasattr(f, 'truth_value') else f.get('truth_value', '')
            findings.append({"type": "entity", "text": f"Wrong {et}: said {ag} (truth: {tv})"})

    for f in (r.logic_findings or []):
        verified = f.verified    if hasattr(f, 'verified')    else (f.get('verified') if isinstance(f, dict) else False)
        desc     = f.description if hasattr(f, 'description') else (f.get('description', '') if isinstance(f, dict) else '')
        if verified:
            findings.append({"type": "logic", "text": str(desc)[:80]})

    timing = r.timing if hasattr(r, 'timing') else None
    dead_air = []
    if timing:
        dead_air = timing.dead_air_events if hasattr(timing, 'dead_air_events') else timing.get('dead_air_events', []) if isinstance(timing, dict) else []
    for d in dead_air:
        dur = d.duration_ms if hasattr(d, 'duration_ms') else d.get('duration_ms', 0) if isinstance(d, dict) else 0
        ms  = d.start_ms    if hasattr(d, 'start_ms')    else d.get('start_ms', 0)    if isinstance(d, dict) else 0
        findings.append({"type": "timing", "text": f"Dead air {dur}ms at {ms}ms"})

    for iv in (r.interruptions or []):
        resp = iv.agent_response if hasattr(iv, 'agent_response') else iv.get('agent_response', '') if isinstance(iv, dict) else ''
        txt  = iv.caller_text    if hasattr(iv, 'caller_text')    else iv.get('caller_text', '')    if isinstance(iv, dict) else ''
        if resp == "missed":
            findings.append({"type": "interruption", "text": f"Missed interruption: '{txt}'"})

    return findings[:3]
