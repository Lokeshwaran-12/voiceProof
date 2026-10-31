import { useParams, useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import ProgressTracker from '../components/ProgressTracker'
import { api } from '../hooks/useJob'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const BATCH_STEPS = [
  { key: 'audio_agent',   label: 'Audio agent analysis',  sub: 'Gemini identifies channels, dead air, turns' },
  { key: 'transcribing',  label: 'Transcribing calls',    sub: 'Prisma STT — word-level speaker timestamps' },
  { key: 'flow_meaning',  label: 'Flow & meaning check',  sub: 'Timing, entities, logic judge, compliance' },
  { key: 'sound_scoring', label: 'Sound & scoring',       sub: 'Fragility probe, weighted score & feedback' },
  { key: 'complete',      label: 'Complete',              sub: 'Results & CSV report ready' },
]

function getUnifiedProgress(status) {
  if (!status) return { pct: 2, stepKey: 'audio_agent', subText: 'Starting batch analysis…', total: 1, done: 0 }
  const total  = status.total || 1
  const done   = status.done || 0
  const fStats = status.file_statuses || []

  if (status.status === 'done') {
    return { pct: 100, stepKey: 'complete', subText: `All ${total} calls evaluated & exported to CSV`, total, done: total }
  }

  const avgPct = fStats.length > 0
    ? Math.round(fStats.reduce((acc, fs) => acc + (fs.state === 'done' ? 100 : (fs.pct || 0)), 0) / fStats.length)
    : (status.pct || 0)
  const pct = Math.max(3, Math.min(97, avgPct))

  const activeFile = fStats.find(fs => fs.state === 'processing')
  const rawStep = activeFile?.step || ''

  let stepKey = 'audio_agent'
  if (pct >= 78 || (['Sound check', 'Scoring', 'Saving'].includes(rawStep) && done >= Math.floor(total / 2))) {
    stepKey = 'sound_scoring'
  } else if (pct >= 52 || ['Flow analysis', 'Meaning check'].includes(rawStep)) {
    stepKey = 'flow_meaning'
  } else if (pct >= 24 || ['Transcribing agent', 'Transcribing caller'].includes(rawStep)) {
    stepKey = 'transcribing'
  }

  const subText = activeFile
    ? `Call ${Math.min(done + 1, total)} of ${total} (${activeFile.filename}) · ${rawStep || 'Processing'}`
    : `${done} of ${total} calls analysed`

  return { pct, stepKey, subText, total, done }
}

export default function BatchResultPage() {
  const { batchId } = useParams()
  const navigate    = useNavigate()
  const [status, setStatus] = useState(null)
  const [error,  setError]  = useState('')
  const pollRef = useRef(null)

  useEffect(() => {
    if (!batchId) return
    const poll = async () => {
      try {
        const { data } = await api.get(`/batch/${batchId}/status`)
        setStatus(data)
        if (data.status === 'done') clearInterval(pollRef.current)
      } catch (e) {
        if (e?.response?.status === 404) {
          clearInterval(pollRef.current)
          setError(`Batch ${batchId} not found — server may have restarted.`)
        }
      }
    }
    poll()
    pollRef.current = setInterval(poll, 2000)
    return () => clearInterval(pollRef.current)
  }, [batchId])

  if (error) return (
    <div style={{ maxWidth: 600, margin: '80px auto', padding: '0 24px', textAlign: 'center' }}>
      <div style={{ fontSize: 40, marginBottom: 16 }}>⚠️</div>
      <h2 className="serif" style={{ fontSize: 24, color: 'var(--ink)', marginBottom: 8 }}>Batch not found</h2>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>{error}</p>
      <button onClick={() => navigate('/')}
        style={{ padding: '10px 24px', borderRadius: 10, background: 'var(--ink)',
          color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer', fontSize: 14 }}>
        ← Upload new batch
      </button>
    </div>
  )

  if (!status) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center',
      height: '80vh', flexDirection: 'column', gap: 16 }}>
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
        style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid #ede9fe', borderTopColor: '#7c3aed' }} />
      <span style={{ fontSize: 13, color: 'var(--muted)' }}>Loading batch report…</span>
    </div>
  )

  const isDone     = status.status === 'done'
  const rows       = status.rows || []
  const bp         = getUnifiedProgress(status)
  const total      = bp.total
  const passCount  = rows.filter(r => r.Verdict === 'PASS').length
  const blockCount = rows.filter(r => r.Verdict === 'BLOCK').length
  const avgScore   = rows.length > 0
    ? Math.round(rows.reduce((sum, r) => sum + (Number(r.Score) || 0), 0) / rows.length)
    : 0

  const stepIdx = isDone
    ? BATCH_STEPS.length
    : Math.max(0, BATCH_STEPS.findIndex(s => s.key === bp.stepKey))

  return (
    <div style={{ background: '#faf8f5', minHeight: 'calc(100vh - 57px)', padding: '36px 4vw 72px' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto' }}>

        {/* ══════════ TOP HEADER ══════════ */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 20, marginBottom: 24 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%',
                background: isDone ? '#7c3aed' : '#f97316',
                animation: isDone ? 'none' : 'pulseDot 1.4s ease infinite',
                display: 'inline-block',
              }} />
              <span style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.1em' }}>
                Parallel Batch Evaluation & CSV Report
              </span>
            </div>
            <h1 className="serif" style={{ fontSize: 'clamp(28px, 3.4vw, 44px)', lineHeight: 1.08, letterSpacing: '-.02em', color: '#111', marginBottom: 6 }}>
              {isDone
                ? `Batch Evaluation Complete (${total} recording${total !== 1 ? 's' : ''}).`
                : `Evaluating ${bp.done} of ${total} recordings…`}
            </h1>
            <p style={{ fontSize: 14, color: '#6b7280', margin: 0 }}>
              Evaluate every call in parallel across audio, logic, and compliance, and export detailed feedback straight to a single CSV.
            </p>
          </div>

          {/* Right Pill Bar / Actions */}
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: '#13111c', padding: '6px 8px', borderRadius: 12,
            boxShadow: '0 8px 24px rgba(19,17,28,0.12)',
          }}>
            <button
              onClick={() => navigate('/')}
              style={{
                padding: '7px 14px', borderRadius: 8, border: 'none',
                background: 'transparent', color: '#9ca3af', fontSize: 12, fontWeight: 500,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
              }}>
              <span style={{ fontSize: 10, opacity: 0.7 }}>01</span> New Upload
            </button>
            <div style={{
              padding: '7px 14px', borderRadius: 8,
              background: !isDone ? '#6d28d9' : 'transparent',
              color: !isDone ? '#fff' : '#9ca3af',
              fontSize: 12, fontWeight: !isDone ? 600 : 500,
              display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <span style={{ fontSize: 10, opacity: 0.7 }}>02</span> Parallel Analysis
            </div>
            {isDone ? (
              <a
                href={`${API}/batch/${batchId}/csv`}
                target="_blank"
                rel="noreferrer"
                style={{
                  padding: '7px 16px', borderRadius: 8,
                  background: 'linear-gradient(135deg, #7c3aed, #6d28d9)',
                  color: '#fff', fontSize: 12, fontWeight: 600, textDecoration: 'none',
                  display: 'flex', alignItems: 'center', gap: 6,
                  boxShadow: '0 2px 10px rgba(124,58,237,0.4)',
                }}>
                <span style={{ fontSize: 10, opacity: 0.85 }}>03</span> ↓ Download CSV Report
              </a>
            ) : (
              <div style={{
                padding: '7px 14px', borderRadius: 8, color: '#6b7280',
                fontSize: 12, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6,
              }}>
                <span style={{ fontSize: 10, opacity: 0.7 }}>03</span> CSV Report
              </div>
            )}
          </div>
        </div>

        {/* ══════════ ABOVE CSV: UNIFIED PROGRESS & SUMMARY CARD ══════════ */}
        <motion.div
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          className="card"
          style={{
            padding: '20px 24px', marginBottom: 24,
            background: '#fff', borderRadius: 16, border: '1px solid #e5e2dc',
          }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {isDone ? (
                <div style={{
                  width: 22, height: 22, borderRadius: '50%', background: '#16a34a',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  <svg width="10" height="10" viewBox="0 0 10 10">
                    <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  </svg>
                </div>
              ) : (
                <div style={{
                  width: 10, height: 10, borderRadius: '50%', background: '#7c3aed',
                  animation: 'pulseDot 1.4s ease infinite',
                }} />
              )}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>
                  {isDone ? `Batch Analysis Progress — 100% Complete` : `Batch Analysis Progress — ${bp.pct}%`}
                </div>
                <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1 }}>
                  {bp.subText}
                </div>
              </div>
            </div>

            {/* Summary KPI badges */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#f3f4f6', color: '#374151' }}>
                {bp.done} / {total} Calls
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0' }}>
                {passCount} PASS
              </span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#fff1f2', color: '#dc2626', border: '1px solid #fecdd3' }}>
                {blockCount} BLOCK
              </span>
              {rows.length > 0 && (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6, background: '#faf5ff', color: '#7c3aed', border: '1px solid #e9d5ff' }}>
                  Avg Score: {avgScore}/100
                </span>
              )}
            </div>
          </div>

          {/* Unified smooth progress bar */}
          <div style={{ height: 6, background: '#f0ede8', borderRadius: 3, overflow: 'hidden', marginBottom: 16 }}>
            <motion.div
              animate={{ width: `${bp.pct}%` }}
              transition={{ duration: 0.6 }}
              style={{
                height: '100%',
                background: isDone ? 'linear-gradient(90deg, #16a34a, #7c3aed)' : 'linear-gradient(90deg, #f97316, #7c3aed)',
                borderRadius: 3,
              }}
            />
          </div>

          {/* Unified 5-step horizontal pipeline progress strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
            {BATCH_STEPS.map((st, i) => {
              const done   = isDone || i < stepIdx
              const active = !isDone && i === stepIdx
              return (
                <div key={st.key} style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 10px', borderRadius: 8,
                  background: active ? '#faf5ff' : done ? '#f9f8f6' : '#fcfbf9',
                  border: active ? '1px solid #d8b4fe' : done ? '1px solid #e5e2dc' : '1px solid #f0ede8',
                  opacity: (!done && !active) ? 0.45 : 1,
                }}>
                  <div style={{
                    width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: done ? '#111827' : active ? '#7c3aed' : '#e5e7eb',
                  }}>
                    {done ? (
                      <svg width="8" height="8" viewBox="0 0 10 10">
                        <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                      </svg>
                    ) : active ? (
                      <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />
                    ) : (
                      <span style={{ fontSize: 8, fontWeight: 700, color: '#6b7280' }}>{i + 1}</span>
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontSize: 11, fontWeight: active ? 700 : 600,
                      color: active ? '#5b21b6' : done ? '#111827' : '#6b7280',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {st.label}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </motion.div>

        {/* ══════════ CSV REPORT WINDOW (MATCHING SCREENSHOT) ══════════ */}
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}
          style={{
            borderRadius: 16,
            overflow: 'hidden',
            border: '1px solid #1e1b2e',
            boxShadow: '0 20px 50px rgba(19, 17, 28, 0.12)',
            background: '#fff',
          }}>

          {/* Dark macOS Window Header */}
          <div style={{
            background: '#13111c',
            padding: '12px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}>
            {/* Left: Traffic lights + filename pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#ff5f56', display: 'inline-block' }} />
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#ffbd2e', display: 'inline-block' }} />
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#27c93f', display: 'inline-block' }} />
              </div>

              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                background: '#1f1c2e', border: '1px solid #2e2942',
                padding: '5px 12px', borderRadius: 8,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 12, color: '#e5e7eb', fontWeight: 500,
              }}>
                <span style={{ fontSize: 13 }}>📊</span>
                <span>voiceproof_batch_{batchId}.csv</span>
              </div>
            </div>

            {/* Right: Metadata badges + Download button */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{
                fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
                padding: '4px 10px', borderRadius: 6,
                background: 'rgba(124, 58, 237, 0.18)', border: '1px solid rgba(124, 58, 237, 0.45)',
                color: '#c4b5fd', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}>
                11 COLUMNS EXPORTED
              </span>

              {blockCount > 0 ? (
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
                  padding: '4px 10px', borderRadius: 6,
                  background: 'rgba(220, 38, 38, 0.18)', border: '1px solid rgba(220, 38, 38, 0.45)',
                  color: '#fca5a5', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                }}>
                  {blockCount} FAILED (BLOCK) CALL{blockCount !== 1 ? 'S' : ''} HIGHLIGHTED WITH ROOT-CAUSE FEEDBACK
                </span>
              ) : (
                <span style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
                  padding: '4px 10px', borderRadius: 6,
                  background: 'rgba(22, 163, 74, 0.18)', border: '1px solid rgba(22, 163, 74, 0.45)',
                  color: '#86efac', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                }}>
                  ALL CALLS PASSED QUALITY THRESHOLD
                </span>
              )}

              {isDone && (
                <a
                  href={`${API}/batch/${batchId}/csv`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    fontSize: 11, fontWeight: 700, padding: '5px 12px', borderRadius: 6,
                    background: '#7c3aed', color: '#fff', textDecoration: 'none',
                  }}>
                  ↓ Export CSV
                </a>
              )}
            </div>
          </div>

          {/* Table Content */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{
                  background: '#f8f7f4',
                  borderBottom: '1px solid #e5e2dc',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: 10,
                  fontWeight: 700,
                  color: '#6b7280',
                  letterSpacing: '.08em',
                  textTransform: 'uppercase',
                }}>
                  <th style={{ padding: '12px 18px', whiteSpace: 'nowrap' }}>Filename</th>
                  <th style={{ padding: '12px 14px', whiteSpace: 'nowrap', textAlign: 'center' }}>Score</th>
                  <th style={{ padding: '12px 14px', whiteSpace: 'nowrap', textAlign: 'center' }}>Verdict</th>
                  <th style={{ padding: '12px 18px', minWidth: 340 }}>Detailed AI Feedback (Audio + Logic + Entity Synthesis)</th>
                  <th style={{ padding: '12px 16px', minWidth: 180 }}>Key Issues</th>
                  <th style={{ padding: '12px 14px', whiteSpace: 'nowrap', textAlign: 'center' }}>Compliance</th>
                  <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>Amounts Found</th>
                  <th style={{ padding: '12px 18px', whiteSpace: 'nowrap' }}>Lang / Time</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '48px 24px', textAlign: 'center', color: '#6b7280', fontSize: 13 }}>
                      Analysing audio files… rows will populate here as calls complete.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, i) => {
                    const isPass = row.Verdict === 'PASS'
                    const isBlock = row.Verdict === 'BLOCK'
                    const rawIssues = (row['Key Issues'] && row['Key Issues'] !== 'None')
                      ? row['Key Issues'].split(';').map(s => s.trim()).filter(Boolean)
                      : []

                    return (
                      <tr key={row.Filename || i} style={{
                        background: isBlock ? '#fff8f9' : '#ffffff',
                        borderBottom: '1px solid #ece9e2',
                        verticalAlign: 'middle',
                      }}>
                        {/* 1. FILENAME */}
                        <td style={{ padding: '16px 18px', maxWidth: 210 }}>
                          <div style={{
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            fontSize: 12, fontWeight: 700, color: '#111827',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            marginBottom: 3,
                          }} title={row.Filename}>
                            {row.Filename}
                          </div>
                          <div style={{
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            fontSize: 10, color: '#9ca3af',
                          }}>
                            batch_{batchId} · #{i + 1}
                          </div>
                        </td>

                        {/* 2. SCORE */}
                        <td style={{ padding: '16px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span className="serif" style={{
                            fontSize: 22, fontWeight: 700,
                            color: isPass ? '#16a34a' : isBlock ? '#dc2626' : '#f97316',
                          }}>
                            {row.Score}
                          </span>
                        </td>

                        {/* 3. VERDICT */}
                        <td style={{ padding: '16px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            letterSpacing: '.04em',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            background: isPass ? '#f0fdf4' : isBlock ? '#fff1f2' : '#fff7ed',
                            color: isPass ? '#16a34a' : isBlock ? '#dc2626' : '#ea580c',
                            border: isPass ? '1px solid #bbf7d0' : isBlock ? '1px solid #fecdd3' : '1px solid #fed7aa',
                          }}>
                            {row.Verdict}
                          </span>
                        </td>

                        {/* 4. DETAILED AI FEEDBACK (Plain text — no word highlights) */}
                        <td style={{
                          padding: '16px 18px',
                          fontSize: 13,
                          lineHeight: 1.6,
                          color: '#1f2937',
                          maxWidth: 460,
                        }}>
                          {row.Feedback || '—'}
                        </td>

                        {/* 5. KEY ISSUES */}
                        <td style={{ padding: '16px 16px', maxWidth: 230 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                            {rawIssues.length > 0 ? (
                              rawIssues.map((iss, idx) => (
                                <span key={idx} style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  padding: '3px 8px',
                                  borderRadius: 5,
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                  background: isBlock ? '#fff1f2' : '#fef3c7',
                                  color: isBlock ? '#dc2626' : '#b45309',
                                  border: isBlock ? '1px solid #fecdd3' : '1px solid #fde68a',
                                }}>
                                  {iss}
                                </span>
                              ))
                            ) : (
                              <span style={{
                                fontSize: 10,
                                fontWeight: 600,
                                padding: '3px 8px',
                                borderRadius: 5,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                background: '#f0fdf4',
                                color: '#16a34a',
                                border: '1px solid #bbf7d0',
                              }}>
                                No Issues
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 6. COMPLIANCE */}
                        <td style={{ padding: '16px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: 5,
                            fontSize: 10,
                            fontWeight: 700,
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            background: row.Compliance === 'PASS' ? '#f0fdf4' : row.Compliance === 'FAIL' ? '#fff1f2' : '#f3f4f6',
                            color: row.Compliance === 'PASS' ? '#16a34a' : row.Compliance === 'FAIL' ? '#dc2626' : '#4b5563',
                            border: row.Compliance === 'PASS' ? '1px solid #bbf7d0' : row.Compliance === 'FAIL' ? '1px solid #fecdd3' : '1px solid #e5e7eb',
                          }}>
                            {row.Compliance || 'PASS'}
                          </span>
                        </td>

                        {/* 7. AMOUNTS FOUND */}
                        <td style={{
                          padding: '16px 16px',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#111827',
                          whiteSpace: 'nowrap',
                        }}>
                          {row['Amounts Found'] || '—'}
                        </td>

                        {/* 8. LANG / TIME */}
                        <td style={{
                          padding: '16px 18px',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: 11,
                          lineHeight: 1.45,
                          color: '#4b5563',
                          whiteSpace: 'nowrap',
                        }}>
                          <div>{row.Language || 'auto'} · {row.Confidence || 'High'}</div>
                          <div style={{ color: '#6b7280' }}>{row['Time(s)'] ?? 0}s</div>
                          <div style={{ color: '#6b7280', textTransform: 'capitalize' }}>
                            {(row.Outcome || 'completed').replace(/_/g, ' ')}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Export Footer Bar (Matches screenshot) */}
          <div style={{
            background: '#faf8f5',
            borderTop: '1px solid #e5e2dc',
            padding: '12px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 11,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{
                padding: '3px 10px', borderRadius: 6,
                background: '#f3e8ff', color: '#7c3aed',
                fontWeight: 700, fontSize: 10, letterSpacing: '.05em',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}>
                ✓ EXPORT READY · UTF-8 CSV
              </span>
              <span style={{ color: '#4b5563', fontWeight: 500 }}>
                <strong style={{ color: '#111827' }}>Columns:</strong> Filename · Score · Verdict · Feedback · Key Issues · Compliance · Amounts Found · Language · Outcome · Confidence · Time(s)
              </span>
            </div>

            <a
              href={`${API}/batch/${batchId}/csv`}
              target="_blank"
              rel="noreferrer"
              style={{
                color: '#7c3aed', fontWeight: 700, textDecoration: 'none',
                display: 'inline-flex', alignItems: 'center', gap: 4,
              }}>
              {rows.length} rows exported · {blockCount} failed calls flagged — Download CSV →
            </a>
          </div>
        </motion.div>

      </div>
    </div>
  )
}
