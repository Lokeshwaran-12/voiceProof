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

const SECTION_BG = [
  { bg: '#f5f0ff', stripe: 'linear-gradient(160deg,#ede9fe 0%,#f5f0ff 40%,#fff 100%)', accent: '#7c3aed' },
  { bg: '#fff8f0', stripe: 'linear-gradient(160deg,#ffedd5 0%,#fff8f0 40%,#fff 100%)', accent: '#f97316' },
]

const vColor = v => v === 'PASS' ? '#16a34a' : v === 'BLOCK' ? '#dc2626' : '#f97316'
const vBg    = v => v === 'PASS' ? '#dcfce7' : v === 'BLOCK' ? '#fee2e2' : '#ffedd5'

const up = (d = 0) => ({
  hidden:  { opacity: 0, y: 40 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.65, delay: d, ease: [0.22, 1, 0.36, 1] } },
})

function getUnifiedProgress(status) {
  if (!status) return { pct: 2, stepKey: 'audio_agent', subText: 'Starting batch analysis…', total: 1, done: 0 }
  const total  = status.total || 1
  const done   = status.done || 0
  const fStats = status.file_statuses || []

  if (status.status === 'done') {
    return { pct: 100, stepKey: 'complete', subText: 'Complete', total, done: total }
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
    ? `Call ${Math.min(done + 1, total)} of ${total} · ${rawStep || 'Processing'}`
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
  const total      = status.total || rows.length || 0
  const passCount  = rows.filter(r => r.Verdict === 'PASS').length
  const blockCount = rows.filter(r => r.Verdict === 'BLOCK').length
  const avgScore   = rows.length > 0
    ? Math.round(rows.reduce((sum, r) => sum + (Number(r.Score) || 0), 0) / rows.length)
    : 0
  const allPass    = passCount === total && total > 0

  /* ── If still running: show single unified progress card (matches SimulatorPage) ── */
  if (!isDone) {
    const bp = getUnifiedProgress(status)
    return (
      <div className="hero-warm" style={{ minHeight: 'calc(100vh - 57px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px' }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          className="card" style={{ width: '100%', maxWidth: 520, padding: '24px 28px' }}>
          <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <motion.div animate={{ scale: [1, 1.3, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}
                  style={{ width: 7, height: 7, borderRadius: '50%', background: '#7c3aed' }} />
                <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.08em' }}>
                  Batch analysis running
                </span>
              </div>
              <button onClick={() => navigate('/')}
                style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, border: '1px solid var(--border)',
                  background: '#fff', cursor: 'pointer', color: 'var(--muted)' }}>
                ← Back
              </button>
            </div>
            <h3 className="serif" style={{ fontSize: 20, color: 'var(--ink)', marginBottom: 2 }}>
              Batch Analysis · {bp.total} call{bp.total !== 1 ? 's' : ''}
            </h3>
            <p style={{ fontSize: 12, color: 'var(--muted)' }}>Report & CSV will open automatically when complete.</p>
          </div>

          <ProgressTracker
            currentStep={bp.stepKey}
            progress={bp.pct}
            steps={BATCH_STEPS}
            activeSubOverride={bp.subText}
          />
        </motion.div>
      </div>
    )
  }

  /* ── Done: Full Batch Analysis Report & CSV Page ── */
  return (
    <div style={{ background: '#faf9f7', minHeight: 'calc(100vh - 57px)', paddingBottom: 80 }}>

      {/* ══════════ HERO SECTION ══════════ */}
      <div style={{ background: '#fff', borderBottom: '1px solid #f0ede8', padding: '56px 8vw 52px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5vw', alignItems: 'center' }}>

          {/* LEFT */}
          <motion.div variants={up(0)} initial="hidden" animate="visible">
            <button onClick={() => navigate('/')}
              style={{ fontSize: 12, color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 5 }}>
              ← New batch analysis
            </button>

            <div style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 12 }}>
              Batch Analysis Report · {total} call{total !== 1 ? 's' : ''}
            </div>

            <h1 className="serif" style={{ fontSize: 'clamp(32px, 4.2vw, 52px)', lineHeight: 1.08, letterSpacing: '-.02em', color: '#111', marginBottom: 16 }}>
              {allPass ? 'Every call passed quality checks.' : `${passCount} of ${total} calls passed.`}
            </h1>

            <p style={{ fontSize: 14, color: '#6b7280', lineHeight: 1.7, maxWidth: 440, marginBottom: 28 }}>
              Each recording was evaluated across Meaning, Flow, Sound, and Compliance. Review the per-call analysis below or download the consolidated CSV report.
            </p>

            {/* Primary CTA buttons */}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 36 }}>
              <a
                href={`${API}/batch/${batchId}/csv`}
                target="_blank"
                rel="noreferrer"
                style={{
                  padding: '11px 22px', borderRadius: 10, background: 'var(--ink)', color: '#fff',
                  fontWeight: 600, fontSize: 13, textDecoration: 'none',
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
                }}>
                <span>↓</span> Download CSV Report
              </a>
              <button
                onClick={() => navigate('/')}
                style={{
                  padding: '11px 20px', borderRadius: 10, border: '1px solid var(--border)',
                  background: '#fff', color: 'var(--ink)', fontWeight: 500, fontSize: 13, cursor: 'pointer',
                }}>
                Upload More Calls
              </button>
            </div>

            {/* KPI Stats */}
            <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
              {[
                { l: 'Avg audio score', v: avgScore },
                { l: 'Passed',          v: passCount },
                { l: 'Blocked',         v: blockCount },
                { l: 'Total calls',     v: total },
              ].map(({ l, v }) => (
                <div key={l} style={{ borderLeft: '2px solid #e5e7eb', paddingLeft: 16 }}>
                  <div className="serif" style={{ fontSize: 30, color: '#111', lineHeight: 1 }}>{v}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>{l}</div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* RIGHT — Call overview card */}
          <motion.div
            initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
            <div style={{ background: '#faf9f7', borderRadius: 18, border: '1px solid #f0ede8', overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid #f0ede8', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#111' }}>Call overview</span>
                <span style={{ fontSize: 11, color: '#9ca3af' }}>{rows.length} recordings evaluated</span>
              </div>

              <div style={{ padding: '6px 0', maxHeight: 320, overflowY: 'auto' }}>
                {rows.map((row, i) => {
                  const score  = Number(row.Score) || 0
                  const accent = SECTION_BG[i % 2].accent
                  return (
                    <div key={row.Filename || i} style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '10px 20px',
                      borderBottom: i < rows.length - 1 ? '1px solid #f0ede8' : 'none',
                    }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: vColor(row.Verdict), flexShrink: 0 }} />
                      <span style={{
                        fontSize: 13, fontWeight: 500, color: '#111', flex: 1,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }} title={row.Filename}>
                        {row.Filename}
                      </span>
                      <div style={{ width: 80, height: 4, background: '#e8e4de', borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                          transition={{ duration: 0.75, delay: 0.25 + i * 0.06, ease: 'easeOut' }}
                          style={{ height: '100%', background: `linear-gradient(90deg,${accent},#f97316)`, borderRadius: 2 }}
                        />
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: vColor(row.Verdict), minWidth: 28, textAlign: 'right' }}>
                        {row.Score}
                      </span>
                      <span style={{
                        fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
                        background: vBg(row.Verdict), color: vColor(row.Verdict),
                      }}>
                        {row.Verdict}
                      </span>
                    </div>
                  )
                })}
              </div>

              <div style={{ padding: '12px 20px', background: '#f0ede8', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, color: '#6b7280' }}>↓</span>
                  <span style={{ fontSize: 11, color: '#6b7280' }}>Scroll for per-call analysis & CSV table</span>
                </div>
                <a href={`${API}/batch/${batchId}/csv`} target="_blank" rel="noreferrer"
                  style={{ fontSize: 11, fontWeight: 700, color: '#7c3aed', textDecoration: 'none' }}>
                  Download CSV →
                </a>
              </div>
            </div>
          </motion.div>

        </div>
      </div>

      {/* ══════════ PER-CALL REPORT SECTIONS ══════════ */}
      {rows.map((row, i) => {
        const theme      = SECTION_BG[i % 2]
        const isPass     = row.Verdict === 'PASS'
        const issuesList = (row['Key Issues'] && row['Key Issues'] !== 'None')
          ? row['Key Issues'].split(';').map(s => s.trim()).filter(Boolean)
          : []

        return (
          <div key={row.Filename || i} style={{
            background: theme.stripe,
            borderTop: '1px solid rgba(0,0,0,0.04)',
            padding: '56px 8vw',
            position: 'relative',
            overflow: 'hidden',
          }}>
            {/* Ghost index */}
            <div aria-hidden style={{
              position: 'absolute', right: '4vw', top: '50%', transform: 'translateY(-50%)',
              fontSize: '22vw', fontFamily: '"DM Serif Display",serif', fontWeight: 400,
              color: 'rgba(0,0,0,0.03)', lineHeight: 1, pointerEvents: 'none', userSelect: 'none',
            }}>
              {i + 1}
            </div>

            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5vw',
              maxWidth: 1100, margin: '0 auto', alignItems: 'center', position: 'relative', zIndex: 1,
            }}>
              {/* LEFT: Score + Supervisor Feedback */}
              <motion.div variants={up(0)} initial="hidden" whileInView="visible" viewport={{ once: true, margin: '-40px' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: theme.accent, textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>
                  Call {i + 1} of {rows.length} · {row.Language || 'Auto'} · {row['Time(s)'] ? `${row['Time(s)']}s` : ''}
                </div>
                <h2 className="serif" style={{
                  fontSize: 'clamp(22px, 2.8vw, 34px)', lineHeight: 1.15,
                  letterSpacing: '-.01em', color: '#111', marginBottom: 18,
                  wordBreak: 'break-word',
                }}>
                  {row.Filename}
                </h2>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                    <span className="serif" style={{ fontSize: 52, color: vColor(row.Verdict), lineHeight: 1 }}>
                      {row.Score}
                    </span>
                    <span style={{ fontSize: 13, color: '#9ca3af' }}>/100</span>
                  </div>
                  <span style={{
                    fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 20,
                    background: vBg(row.Verdict), color: vColor(row.Verdict),
                  }}>
                    {row.Verdict}
                  </span>
                </div>

                {row.Feedback && (
                  <p style={{
                    fontSize: 13, color: '#374151', lineHeight: 1.65,
                    borderLeft: `3px solid ${theme.accent}`, paddingLeft: 14,
                  }}>
                    "{row.Feedback}"
                  </p>
                )}
              </motion.div>

              {/* RIGHT: Call details card */}
              <motion.div
                initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.6, delay: 0.1 }}>
                <div style={{
                  background: '#fff', borderRadius: 18,
                  boxShadow: '0 14px 40px rgba(0,0,0,0.07)', overflow: 'hidden',
                  border: '1px solid rgba(0,0,0,0.05)',
                }}>
                  <div style={{ height: 3, background: `linear-gradient(90deg,${theme.accent},${i % 2 === 0 ? '#f97316' : '#7c3aed'})` }} />
                  <div style={{ padding: '20px 22px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#111' }}>Call Quality Breakdown</span>
                      <span style={{
                        fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 6,
                        background: row.Compliance === 'PASS' ? '#f0fdf4' : row.Compliance === 'FAIL' ? '#fff1f2' : '#faf9f7',
                        color: row.Compliance === 'PASS' ? '#16a34a' : row.Compliance === 'FAIL' ? '#dc2626' : '#6b7280',
                      }}>
                        Compliance: {row.Compliance || 'OK'}
                      </span>
                    </div>

                    {/* Key metrics grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                      {[
                        { label: 'Amounts Spoken', val: row['Amounts Found'] || '—' },
                        { label: 'Call Outcome',   val: (row.Outcome || '—').replace(/_/g, ' ') },
                        { label: 'Language',       val: row.Language || '—' },
                        { label: 'Confidence',     val: row.Confidence || '—' },
                      ].map(({ label, val }) => (
                        <div key={label} style={{ padding: '10px 12px', background: '#faf9f7', borderRadius: 10, border: '1px solid #f0ede8' }}>
                          <div style={{ fontSize: 10, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 3 }}>
                            {label}
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#111', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={String(val)}>
                            {val}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Key Issues */}
                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8 }}>
                        Key Issues Detected
                      </div>
                      {issuesList.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {issuesList.map((iss, idx) => (
                            <div key={idx} style={{
                              display: 'flex', alignItems: 'center', gap: 8,
                              padding: '7px 10px', background: '#fff1f2', borderRadius: 8,
                              border: '1px solid #fecdd3', fontSize: 12, color: '#991b1b', fontWeight: 500,
                            }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#dc2626', flexShrink: 0 }} />
                              <span>{iss}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{
                          padding: '9px 12px', background: '#f0fdf4', borderRadius: 8,
                          border: '1px solid #bbf7d0', fontSize: 12, color: '#166534', fontWeight: 500,
                        }}>
                          ✓ No critical logic, flow, or compliance issues found.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        )
      })}

      {/* ══════════ CSV REPORT TABLE SECTION ══════════ */}
      {rows.length > 0 && (
        <div style={{ maxWidth: 1100, margin: '48px auto 0', padding: '0 8vw' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 4 }}>
                Spreadsheet Export
              </div>
              <h2 className="serif" style={{ fontSize: 24, color: 'var(--ink)' }}>
                CSV Report Preview ({rows.length} rows)
              </h2>
            </div>
            <a
              href={`${API}/batch/${batchId}/csv`}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: '10px 20px', borderRadius: 10, background: '#7c3aed', color: '#fff',
                fontWeight: 600, fontSize: 13, textDecoration: 'none',
                display: 'inline-flex', alignItems: 'center', gap: 8,
              }}>
              ↓ Download CSV File
            </a>
          </div>

          <div className="card" style={{ overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#faf9f7', borderBottom: '2px solid var(--border)' }}>
                  {['File', 'Score', 'Verdict', 'Supervisor Feedback', 'Key Issues', 'Compliance', 'Amounts', 'Time'].map(h => (
                    <th key={h} style={{
                      padding: '12px 14px', textAlign: 'left', fontSize: 11,
                      fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase',
                      letterSpacing: '.05em', whiteSpace: h === 'Supervisor Feedback' ? 'normal' : 'nowrap',
                      minWidth: h === 'Supervisor Feedback' ? 260 : 'auto',
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} style={{
                    borderBottom: '1px solid var(--border)',
                    background: i % 2 === 0 ? '#fff' : '#faf9f7',
                    verticalAlign: 'top',
                  }}>
                    <td style={{
                      padding: '12px 14px', fontWeight: 600, maxWidth: 180,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }} title={row.Filename}>
                      {row.Filename}
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 700, color: vColor(row.Verdict), whiteSpace: 'nowrap' }}>
                      {row.Score}
                    </td>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                      <span style={{
                        padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                        background: vBg(row.Verdict), color: vColor(row.Verdict),
                      }}>
                        {row.Verdict}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', fontSize: 12, lineHeight: 1.55, color: 'var(--ink)', maxWidth: 360 }}>
                      {row.Feedback || '—'}
                    </td>
                    <td style={{
                      padding: '12px 14px', fontSize: 12, maxWidth: 200,
                      color: row['Key Issues'] === 'None' ? 'var(--muted)' : '#dc2626',
                    }}>
                      {row['Key Issues'] || '—'}
                    </td>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                      <span style={{
                        fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                        background: row.Compliance === 'PASS' ? '#f0fdf4' : row.Compliance === 'FAIL' ? '#fff1f2' : '#faf9f7',
                        color: row.Compliance === 'PASS' ? '#16a34a' : row.Compliance === 'FAIL' ? '#dc2626' : 'var(--muted)',
                      }}>
                        {row.Compliance}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', color: 'var(--muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                      {row['Amounts Found'] || '—'}
                    </td>
                    <td style={{ padding: '12px 14px', color: 'var(--muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                      {row['Time(s)']}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
