import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { api, useSimStatus } from '../hooks/useJob'

const DOMAINS = [
  { value: 'emi_reminder',          label: 'EMI Reminder' },
  { value: 'account_query',         label: 'Account Query' },
  { value: 'delivery_confirmation', label: 'Delivery Confirmation' },
  { value: 'appointment_booking',   label: 'Appointment Booking' },
  { value: 'sales',                 label: 'Sales' },
  { value: 'support',               label: 'Support' },
]

const LANG_OPTIONS = [
  { value: 'ta-en', label: 'Tamil + English' },
  { value: 'hi-en', label: 'Hindi + English (Hinglish)' },
  { value: 'kn-en', label: 'Kannada + English' },
  { value: 'en-IN', label: 'Indian English' },
  { value: '',      label: 'Auto-detect' },
]

const SIM_STEPS = [
  { key: 'generating',        label: 'Writing scripts',    sub: 'Claude writes scenarios from your prompt' },
  { key: 'Synthesised',       label: 'Synthesising calls', sub: 'Timbre speaks both agent and caller' },
  { key: 'Analysing',         label: 'Analysing calls',    sub: 'All scenarios evaluated in parallel' },
  { key: 'Generating prompt improvements', label: 'Enhancing prompt', sub: 'Targeted fixes from failures' },
  { key: 'done',              label: 'Complete',            sub: 'Results ready' },
]

const SCENARIO_NAMES = ['Happy path', 'First objection', 'Hard no', 'Curveball', 'Correction']

const labelStyle = {
  fontSize: 11, fontWeight: 600, color: 'var(--muted)',
  textTransform: 'uppercase', letterSpacing: '.05em',
  display: 'block', marginBottom: 6,
}
const inputStyle = {
  width: '100%', border: '1px solid var(--border)', borderRadius: 8,
  padding: '8px 12px', fontSize: 13, background: '#faf9f7',
  color: 'var(--ink)', outline: 'none', boxSizing: 'border-box',
}

export default function SimulatorPage() {
  const navigate = useNavigate()
  const [prompt,  setPrompt]  = useState('')
  const [domain,  setDomain]  = useState('emi_reminder')
  const [lang,    setLang]    = useState('ta-en')
  const [count,   setCount]   = useState(3)
  const [simId,   setSimId]   = useState(null)
  const [running, setRunning] = useState(false)
  const [error,   setError]   = useState('')

  const statusQ = useSimStatus(simId, running)
  const status  = statusQ.data

  // Auto-navigate when done
  if (status?.status === 'done' && running) {
    navigate(`/simulate/${simId}`)
  }
  if (status?.status === 'error' && running) {
    setRunning(false)
    setError(status.error || 'Simulation failed')
    setSimId(null)
  }

  const handleRun = async () => {
    if (!prompt.trim()) return
    setError('')
    setRunning(true)
    try {
      const fd = new FormData()
      fd.append('agent_prompt', prompt)
      fd.append('domain', domain)
      fd.append('language', lang)
      fd.append('scenario_count', String(count))
      const { data } = await api.post('/simulate', fd)
      setSimId(data.sim_id)
    } catch (e) {
      setRunning(false)
      setError(e.response?.data?.detail || 'Failed to start simulation')
    }
  }

  const currentStepIdx = SIM_STEPS.findIndex(s =>
    status?.current_step?.toLowerCase().includes(s.key.toLowerCase())
  )

  return (
    <div className="hero-warm" style={{ height: 'calc(100vh - 57px)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>

      {/* Two-column split — exact same structure as UploadPage */}
      <div style={{
        flex: 1,
        maxWidth: 1200, margin: '0 auto', width: '100%', padding: '0 40px',
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 64,
        alignItems: 'center',
        overflow: 'hidden',
      }}>

        {/* ── LEFT: Hero content ── */}
        <div style={{ paddingTop: 24, paddingBottom: 24 }}>

          {/* Badge */}
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .1 }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff', border: '1px solid var(--border)', borderRadius: 999, padding: '5px 14px', fontSize: 12, color: 'var(--muted)', marginBottom: 32, fontWeight: 500 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#7c3aed', animation: 'pulseDot 2s ease infinite', display: 'inline-block' }} />
            Test before your agent goes live
          </motion.div>

          {/* Heading */}
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .2 }}
            className="serif" style={{ fontSize: 'clamp(32px, 3.8vw, 52px)', lineHeight: 1.08, letterSpacing: '-.02em', marginBottom: 16, color: 'var(--ink)' }}>
            Build it.<br />Test it.<br />Fix it.
          </motion.h1>

          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .3 }}
            style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.65, marginBottom: 28, maxWidth: 420 }}>
            Paste your agent prompt. VoiceProof generates test calls, analyses each scenario with audio AI, and suggests exactly what to fix — before your agent talks to real customers.
          </motion.p>

          {/* Feature cards — same style as UploadPage */}
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .35 }}
            className="stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ['5 scenario types', 'Happy path, objection, hard no, curveball, and correction — all auto-generated.'],
              ['Parallel audio analysis', 'All scenarios analysed simultaneously — results in ~30 seconds.'],
              ['Targeted prompt fix', 'Only what failed gets fixed. No rewrites, no extra noise.'],
            ].map(([title, sub]) => (
              <motion.div key={title} className="card animate-slide-up"
                style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'linear-gradient(135deg,#f97316,#7c3aed)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', marginBottom: 1 }}>{title}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>

        {/* ── RIGHT: Form / Progress ── */}
        <div style={{ paddingTop: 16, paddingBottom: 16, overflowY: 'auto', maxHeight: 'calc(100vh - 120px)' }}>
          <AnimatePresence mode="wait">

            {/* Running — progress view */}
            {running ? (
              <motion.div key="progress"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                className="card" style={{ padding: '20px 24px' }}>

                <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <motion.div animate={{ scale: [1,1.3,1] }} transition={{ repeat: Infinity, duration: 1.4 }}
                      style={{ width: 7, height: 7, borderRadius: '50%', background: '#7c3aed' }} />
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.08em' }}>
                      Simulation running
                    </span>
                  </div>
                  <h3 className="serif" style={{ fontSize: 19, color: 'var(--ink)', marginBottom: 2 }}>
                    {DOMAINS.find(d => d.value === domain)?.label} · {count} scenario{count > 1 ? 's' : ''}
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>Navigates automatically when complete.</p>
                </div>

                {/* Progress bar */}
                <div style={{ height: 3, background: '#f0ede8', borderRadius: 2, marginBottom: 20, overflow: 'hidden' }}>
                  <motion.div animate={{ width: `${status?.progress || 0}%` }} transition={{ duration: 0.6 }}
                    style={{ height: '100%', background: 'linear-gradient(90deg,#f97316,#7c3aed)', borderRadius: 2 }} />
                </div>

                {/* Step list — same pattern as ProgressTracker */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {SIM_STEPS.map((step, i) => {
                    const done   = i < currentStepIdx || status?.status === 'done'
                    const active = i === currentStepIdx && status?.status !== 'done'
                    const pending = !done && !active
                    return (
                      <div key={step.key} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                          <div style={{
                            width: 20, height: 20, borderRadius: '50%',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: done ? 'var(--ink)' : active ? '#7c3aed' : '#f0ede8',
                            transition: 'background .3s',
                          }}>
                            {done
                              ? <svg width="9" height="9" viewBox="0 0 10 10"><path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none"/></svg>
                              : active
                              ? <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />
                              : <span style={{ fontSize: 8, fontWeight: 700, color: '#b0a99e' }}>{i + 1}</span>
                            }
                          </div>
                          {i < SIM_STEPS.length - 1 && (
                            <div style={{ width: 2, height: 22, background: done ? 'var(--ink)' : '#f0ede8', transition: 'background .4s', marginTop: 2 }} />
                          )}
                        </div>
                        <div style={{ paddingBottom: i < SIM_STEPS.length - 1 ? 6 : 0, paddingTop: 1, opacity: pending ? 0.35 : 1, transition: 'opacity .3s' }}>
                          <div style={{ fontSize: 12, fontWeight: active ? 600 : done ? 500 : 400, color: active ? '#5b21b6' : done ? 'var(--ink)' : 'var(--muted)' }}>
                            {step.label}
                          </div>
                          {(active || done) && (
                            <div style={{ fontSize: 10, color: active ? '#7c3aed' : 'var(--muted)', marginTop: 1 }}>
                              {active && status?.current_step ? status.current_step : step.sub}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </motion.div>

            ) : (

              /* Idle — input form */
              <motion.div key="form"
                initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                className="card" style={{ padding: '24px 28px' }}>

                <h3 className="serif" style={{ fontSize: 22, marginBottom: 20, color: 'var(--ink)' }}>
                  Configure simulation
                </h3>

                {/* Agent prompt */}
                <div style={{ marginBottom: 16 }}>
                  <label style={labelStyle}>Agent System Prompt</label>
                  <textarea
                    value={prompt}
                    onChange={e => setPrompt(e.target.value)}
                    rows={5}
                    placeholder={"You are Kavitha, an AI collections agent for FinBank...\n\nYour goal: remind customers about overdue EMI and get a promise-to-pay date.\n\nAlways speak in Tamil + English. End with 'Nandri, nalla naalaga irukattum'."}
                    style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6, fontFamily: 'inherit' }}
                  />
                  <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    Paste your agent's system prompt exactly as deployed.
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Domain</label>
                    <select value={domain} onChange={e => setDomain(e.target.value)} style={inputStyle}>
                      {DOMAINS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Language</label>
                    <select value={lang} onChange={e => setLang(e.target.value)} style={inputStyle}>
                      {LANG_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                </div>

                {/* Scenario count */}
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>
                    Scenarios: <span style={{ color: 'var(--ink)', fontWeight: 700 }}>{count}</span>
                  </label>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    {[1, 2, 3, 4, 5].map(n => (
                      <button key={n} onClick={() => setCount(n)} style={{
                        width: 36, height: 36, borderRadius: 8,
                        border: `1px solid ${n === count ? '#7c3aed' : 'var(--border)'}`,
                        background: n === count ? '#7c3aed' : '#faf9f7',
                        color: n === count ? '#fff' : 'var(--ink)',
                        fontWeight: 600, fontSize: 13, cursor: 'pointer', transition: 'all .15s',
                      }}>{n}</button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {SCENARIO_NAMES.slice(0, count).map((name, i) => (
                      <span key={i} style={{ fontSize: 10, padding: '2px 8px', background: '#f3e8ff', color: '#7c3aed', borderRadius: 4 }}>
                        {name}
                      </span>
                    ))}
                  </div>
                </div>

                {error && (
                  <div style={{ padding: '9px 12px', background: '#fee2e2', borderRadius: 8, fontSize: 12, color: '#dc2626', marginBottom: 14 }}>
                    {error}
                  </div>
                )}

                <button
                  onClick={handleRun}
                  disabled={!prompt.trim()}
                  style={{
                    width: '100%', padding: '12px 20px', borderRadius: 10, border: 'none',
                    background: prompt.trim() ? 'var(--ink)' : '#d0cbc3',
                    color: '#fff', fontSize: 14, fontWeight: 500,
                    cursor: prompt.trim() ? 'pointer' : 'default',
                    transition: 'background .2s',
                  }}>
                  {prompt.trim() ? 'Run Simulation →' : 'Paste a prompt to continue'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      </div>
    </div>
  )
}
