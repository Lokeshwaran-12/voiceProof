import { useState, useRef, useCallback, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import ProgressTracker from '../components/ProgressTracker'
import { api, useJobs, setActiveJob, clearActiveJob, getActiveJobs } from '../hooks/useJob'

// Supported languages: Tamil, Hindi, Kannada, English only.
// Each has a dedicated language profile with specific prompts, rules and STT model.
// Auto-detect uses Gemini Audio Agent to identify the language from audio.
const LANG_OPTIONS = [
  { value: 'ta-en',  label: 'Tamil',          note: 'ta-IN model — ஆமாம், சொல்லுங்க' },
  { value: 'hi-en',  label: 'Hindi',          note: 'hi-IN model — haan, ji, boliye' },
  { value: 'kn-en',  label: 'Kannada',        note: 'kn-IN model — houdhu, sari' },
  { value: 'en-IN',  label: 'English',        note: 'en-IN model — yes, okay, sure' },
  { value: '',       label: 'Auto-detect',    note: 'Gemini detects language from audio' },
]

function FileZone({ label, accept, file, onFile, hint, multiple = false, onFiles }) {
  const [drag, setDrag] = useState(false)
  const ref = useRef()

  const onDrop = useCallback(e => {
    e.preventDefault(); setDrag(false)
    const fs = Array.from(e.dataTransfer.files || [])
    if (multiple && onFiles) { onFiles(fs) }
    else if (fs[0]) onFile(fs[0])
  }, [onFile, onFiles, multiple])

  const onChange = e => {
    const fs = Array.from(e.target.files || [])
    if (multiple && onFiles) { onFiles(fs) }
    else if (fs[0]) onFile(fs[0])
  }

  return (
    <div
      className={`drop-zone ${drag ? 'dragging' : ''} cursor-pointer`}
      style={{ border: '2px dashed', borderColor: drag ? '#7c3aed' : '#e2ded7', borderRadius: 14, padding: '28px 24px', textAlign: 'center', background: drag ? '#f3e8ff' : '#faf9f7' }}
      onClick={() => ref.current.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      <input ref={ref} type="file" accept={accept} multiple={multiple}
        style={{ display: 'none' }} onChange={onChange} />
      {file
        ? <div>
            <div style={{ fontSize: 28, marginBottom: 6 }}>✓</div>
            <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>{file.name}</p>
            <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{(file.size/1024).toFixed(0)} KB</p>
          </div>
        : <div>
            <div style={{ fontSize: 28, marginBottom: 8, opacity: .4 }}>↑</div>
            <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>{label}</p>
            <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hint}</p>
          </div>
      }
    </div>
  )
}

function TruthSheetBuilder({ onData }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    call_id: '', domain: 'emi_reminder', customer_name: '',
    amounts: '', dates: '', required_opening: '', required_actions: '',
  })

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  const build = () => {
    const sheet = {
      call_id: form.call_id || 'CALL-001',
      domain: form.domain,
      customer_name: form.customer_name || null,
      amounts: form.amounts ? form.amounts.split(',').map(Number).filter(Boolean) : [],
      dates: form.dates ? form.dates.split(',').map(s => s.trim()) : [],
      account_number: null, promise_to_pay_date: null, sensitive_fields: [],
      required_actions: form.required_actions ? form.required_actions.split(',').map(s => s.trim()) : [],
      required_opening: form.required_opening || null,
      script_language: 'hi-en',
      extra: {},
    }
    const blob = new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' })
    onData(new File([blob], `${sheet.call_id}_truth.json`, { type: 'application/json' }))
    setOpen(false)
  }

  const fi = { width: '100%', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontSize: 13, background: '#faf9f7', outline: 'none', color: 'var(--ink)' }
  const lb = { fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', display: 'block', marginBottom: 4 }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        style={{ marginTop: 8, fontSize: 12, color: 'var(--muted)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 500, textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 3 }}>
        Build truth sheet from form
      </button>

      {/* Modal — wrapper div handles centering, Framer Motion handles animation */}
      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: .2 }}
              onClick={() => setOpen(false)}
              style={{ position: 'fixed', inset: 0, background: 'rgba(10,10,10,0.4)', zIndex: 200, backdropFilter: 'blur(6px)' }}
            />

            {/* Centering wrapper — CSS only, no Framer transforms */}
            <div style={{
              position: 'fixed', inset: 0, zIndex: 201,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '20px',
              pointerEvents: 'none',
            }}>
              {/* Animated card — only scale/opacity/y, no translate */}
              <motion.div
                key="modal"
                initial={{ opacity: 0, scale: 0.93, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.93, y: 16 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                style={{
                  pointerEvents: 'all',
                  width: '100%', maxWidth: 540,
                  maxHeight: '90vh', overflowY: 'auto',
                  background: '#fff', borderRadius: 20,
                  border: '1px solid var(--border)',
                  boxShadow: '0 32px 80px rgba(0,0,0,0.2)',
                  padding: 32,
                }}>
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
                <div>
                  <h3 className="serif" style={{ fontSize: 22, color: 'var(--ink)', marginBottom: 4 }}>Build Truth Sheet</h3>
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>Generates the ground-truth JSON file automatically</p>
                </div>
                <button onClick={() => setOpen(false)}
                  style={{ width: 30, height: 30, borderRadius: '50%', border: '1px solid var(--border)', background: '#faf9f7', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', flexShrink: 0 }}>
                  &times;
                </button>
              </div>

              {/* Fields */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
                {[
                  ['call_id',          'Call ID',                        'CALL-001'],
                  ['customer_name',    'Customer Name',                  'Ravi'],
                  ['amounts',          'Amounts (₹, comma-separated)',   '4250'],
                  ['dates',            'Due Dates (comma-separated)',     '2026-11-05'],
                  ['required_opening', 'Required Opening Statement',     'This call may be recorded'],
                  ['required_actions', 'Required Actions (comma-sep)',   'verify_identity, confirm_date'],
                ].map(([k, lbl, ph]) => (
                  <div key={k}>
                    <label style={lb}>{lbl}</label>
                    <input style={fi} placeholder={ph} value={form[k]} onChange={set(k)} />
                  </div>
                ))}

                <div>
                  <label style={lb}>Domain</label>
                  <select style={fi} value={form.domain} onChange={set('domain')}>
                    {['emi_reminder', 'account_query', 'delivery_confirmation', 'appointment_booking'].map(d => (
                      <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={build}
                  style={{ flex: 1, background: 'var(--ink)', color: '#fff', borderRadius: 10, padding: '11px 20px', fontSize: 13, fontWeight: 500, border: 'none', cursor: 'pointer' }}>
                  Generate Truth Sheet
                </button>
                <button onClick={() => setOpen(false)}
                  style={{ padding: '11px 20px', fontSize: 13, fontWeight: 500, border: '1px solid var(--border)', borderRadius: 10, background: '#fff', color: 'var(--muted)', cursor: 'pointer' }}>
                  Cancel
                </button>
              </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

export default function UploadPage() {
  const navigate = useNavigate()
  const [audioFiles, setAudioFiles] = useState([])     // supports multiple
  const [truth, setTruth]           = useState(null)
  const [lang, setLang]             = useState('ta-en')
  const [callId, setCallId]         = useState('')
  const [state, setState]           = useState('idle') // idle | uploading | running | batch_running
  const [jobId, setJobId]           = useState(null)
  const [batchId, setBatchId]       = useState(null)
  const [batchStatus, setBatchStatus] = useState(null)
  const [progress, setProgress]     = useState(0)
  const [step, setStep]             = useState('')
  const [error, setError]           = useState('')
  const [forceBatch, setForceBatch] = useState(false)  // toggle: force batch even for single file
  const pollRef = useRef(null)

  // Derived: is this a batch operation?
  const audio = audioFiles[0] || null
  const isBatch = audioFiles.length > 1 || (audioFiles.length === 1 && forceBatch)
  const canSubmit = audioFiles.length > 0 && (isBatch || truth)

  // On mount: clear all stale batch IDs (batches are in-memory, lost on server restart)
  // Single file jobs are DB-backed so they can be safely restored
  useEffect(() => {
    const saved = getActiveJobs()
    // Always clear batch jobs — they don't survive server restarts
    Object.entries(saved).forEach(([id, v]) => {
      if (v.type === 'batch') clearActiveJob(id)
    })
    // Restore single file job if exists (DB-backed, survives restarts)
    const [jId] = Object.entries(saved).find(([, v]) => v.type === 'single') || []
    if (jId) {
      setJobId(jId); setState('running')
      pollStatus(jId)
    }
  }, [])

  // ── Single file submit ────────────────────────────────────────────────────
  const handleSingleSubmit = async () => {
    setState('uploading'); setError('')
    const fd = new FormData()
    fd.append('audio', audio)
    fd.append('truth_sheet', truth)
    fd.append('language', lang)
    if (callId) fd.append('call_id', callId)
    try {
      const { data } = await api.post('/analyze', fd)
      setJobId(data.job_id)
      setState('running')
      setActiveJob(data.job_id, { type: 'single', name: audio.name, lang })
      pollStatus(data.job_id)
    } catch (e) {
      setState('idle')
      setError(e.response?.data?.detail || 'Upload failed')
    }
  }

  // ── Batch submit ──────────────────────────────────────────────────────────
  const handleBatchSubmit = async () => {
    setState('uploading'); setError('')
    // Clear stale batch IDs from localStorage (server restart loses in-memory state)
    const oldJobs = getActiveJobs()
    Object.entries(oldJobs).forEach(([id, v]) => { if (v.type === 'batch') clearActiveJob(id) })
    clearInterval(pollRef.current)
    const fd = new FormData()
    audioFiles.forEach(f => fd.append('files', f))
    fd.append('language', lang)   // '' = auto-detect per file
    try {
      const { data } = await api.post('/batch', fd)
      // Navigate to dedicated batch page — URL is the only source of truth
      navigate(`/batch/${data.batch_id}`)
    } catch (e) {
      setState('idle')
      setError(e.response?.data?.detail || 'Batch upload failed')
    }
  }

  const handleSubmit = () => isBatch ? handleBatchSubmit() : handleSingleSubmit()

  // ── Single poll ───────────────────────────────────────────────────────────
  const pollStatus = (id) => {
    clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const { data } = await api.get(`/report/${id}/status`)
        setProgress(data.progress || 0)
        setStep(data.current_step || '')
        if (data.status === 'done') {
          clearInterval(pollRef.current)
          clearActiveJob(id)
          navigate(`/report/${id}`)
        } else if (data.status === 'error') {
          clearInterval(pollRef.current)
          clearActiveJob(id)
          setState('idle')
          setError(data.error || 'Analysis failed')
        }
      } catch {}
    }, 2000)
  }

  // ── Batch poll ────────────────────────────────────────────────────────────
  const startBatchPoll = (id) => {
    clearInterval(pollRef.current)
    // Poll immediately first, then every 2s
    const doPoll = async () => {
      try {
        const { data } = await api.get(`/batch/${id}/status`)
        setBatchStatus(data)
        if (data.status === 'done') {
          clearInterval(pollRef.current)
          clearActiveJob(id)
          setState('batch_done')
        }
      } catch(e) {
        console.warn('[Batch poll]', e?.message || e)
        // On 404 the batch might have been lost (server restart) — stop polling
        if (e?.response?.status === 404) {
          clearInterval(pollRef.current)
          clearActiveJob(id)
          setBatchStatus(null); setBatchId(null)
          setState('idle')
          setError('Batch session expired (server restarted). Please upload again.')
        }
      }
    }
    doPoll()   // immediate first poll
    pollRef.current = setInterval(doPoll, 2000)
  }

  // Handle audio file selection (single or multiple)
  const onAudioFile = (file) => setAudioFiles(file ? [file] : [])
  const onAudioFiles = (files) => setAudioFiles(Array.from(files || []).filter(
    f => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f.name)
  ))

  const resetBatch = () => {
    clearInterval(pollRef.current)
    setBatchId(null); setBatchStatus(null)
    setAudioFiles([]); setState('idle')
  }

  const inputStyle = { width: '100%', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', fontSize: 13, background: '#fff', color: 'var(--ink)', outline: 'none' }
  const labelStyle = { fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', display: 'block', marginBottom: 6 }

  return (
    <div className="hero-warm" style={{ height: 'calc(100vh - 57px)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {/* History panel hidden — no persistent history in UI */}
      {/* <HistoryPanel /> */}

      {/* Two-column split — fills exact remaining height */}
      <div style={{
        flex: 1,
        maxWidth: 1200, margin: '0 auto', width: '100%', padding: '0 40px',
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 64,
        alignItems: 'center',
        overflow: 'hidden',
      }}>

        {/* ── LEFT: Hero content ── */}
        <div style={{ paddingTop: 24, paddingBottom: 24 }}>
          {/* Live badge */}
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .1 }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff', border: '1px solid var(--border)', borderRadius: 999, padding: '5px 14px', fontSize: 12, color: 'var(--muted)', marginBottom: 32, fontWeight: 500 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16a34a', animation: 'pulseDot 2s ease infinite', display: 'inline-block' }} />
            The audio layer Evals cannot see
          </motion.div>

          {/* Heading */}
          <motion.h1 initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .2 }}
            className="serif" style={{ fontSize: 'clamp(32px, 3.8vw, 52px)', lineHeight: 1.08, letterSpacing: '-.02em', marginBottom: 16, color: 'var(--ink)' }}>
            Your agent passed<br />the transcript test.<br />Did it pass the call?
          </motion.h1>

          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .3 }}
            style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.65, marginBottom: 28, maxWidth: 420 }}>
            Text-based evals tell you what the agent said. VoiceProof tells you whether it was heard correctly, spoken clearly, and delivered on time — with the exact second and a fix.
          </motion.p>

          {/* Stat cards */}
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .35 }}
            className="stagger" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              ['Wrong amounts & dates', 'Entities compared against ground truth, not just the transcript'],
              ['Dead air & interruptions', 'Timing faults invisible to any text-based judge'],
              ['Fragility under noise', 'Same call tested clean, noisy, and at 8kHz phone quality'],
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

          {/* Supported formats note */}
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .5 }}
            style={{ fontSize: 11, color: 'var(--muted)', marginTop: 28, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Accepts</span>
            {['WAV', 'MP3', 'FLAC', 'OGG', 'M4A'].map(f => (
              <span key={f} style={{ padding: '2px 7px', background: '#fff', border: '1px solid var(--border)', borderRadius: 4, fontSize: 10, fontWeight: 600, color: 'var(--ink)' }}>{f}</span>
            ))}
          </motion.p>
        </div>

        {/* ── RIGHT: Upload form / Progress ── */}
        <div style={{ paddingTop: 16, paddingBottom: 16 }}>
          <AnimatePresence mode="wait">
            {/* Single file running */}
            {state === 'running' ? (
              <motion.div key="progress" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                className="card" style={{ padding: '20px 24px' }}>
                <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#7c3aed', animation: 'pulseDot 1.4s ease infinite' }} />
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '.08em' }}>Analysis running</span>
                  </div>
                  <h3 className="serif" style={{ fontSize: 19, color: 'var(--ink)', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {audio?.name || 'Processing your call'}
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>Redirects automatically when done.</p>
                </div>
                <ProgressTracker currentStep={step} progress={progress} />
              </motion.div>

            /* Batch running or done */
            ) : (state === 'batch_running' || state === 'batch_done') && batchStatus ? (
              <motion.div key="batch" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                className="card" style={{ padding: '20px 24px' }}>

                {/* Header */}
                <div style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      {state === 'batch_running' && <div style={{ width:7,height:7,borderRadius:'50%',background:'#7c3aed',animation:'pulseDot 1.4s ease infinite' }} />}
                      {state === 'batch_done'    && <span style={{ fontSize:14 }}>✅</span>}
                      <span style={{ fontSize:10,fontWeight:700,color:'#7c3aed',textTransform:'uppercase',letterSpacing:'.08em' }}>
                        {state==='batch_done'
                          ? `Batch complete — ${batchStatus.total} files`
                          : `Analysing ${batchStatus.done}/${batchStatus.total} files…`}
                      </span>
                    </div>
                    <div style={{ display:'flex', gap:6 }}>
                      {state==='batch_done' && (
                        <a href={`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}/batch/${batchId}/csv`} target="_blank"
                          style={{ fontSize:11,padding:'5px 12px',borderRadius:6,border:'1px solid #7c3aed',
                            color:'#7c3aed',textDecoration:'none',fontWeight:600,background:'#fff' }}>
                          ↓ Download CSV
                        </a>
                      )}
                      <button onClick={resetBatch}
                        style={{ fontSize:11,padding:'5px 12px',borderRadius:6,border:'1px solid var(--border)',
                          background:'#fff',cursor:'pointer',color:'var(--muted)' }}>
                        {state==='batch_done' ? 'New batch' : 'Cancel'}
                      </button>
                    </div>
                  </div>

                  {/* Progress bar — always shown */}
                  <div style={{ height:6,background:'#f0ede8',borderRadius:3,overflow:'hidden',marginBottom:6 }}>
                    <div style={{ height:'100%',background:'linear-gradient(90deg,#f97316,#7c3aed)',borderRadius:3,
                      width:`${batchStatus.pct || 0}%`,transition:'width .8s ease' }} />
                  </div>
                  <p style={{ fontSize:11,color:'var(--muted)' }}>
                    {state==='batch_done'
                      ? `${batchStatus.rows?.filter(r=>r.Verdict==='PASS').length||0} PASS · ${batchStatus.rows?.filter(r=>r.Verdict==='BLOCK').length||0} BLOCK`
                      : `2 files at a time · ${batchStatus.done} done · ~${Math.max(0,Math.round((batchStatus.total-batchStatus.done)*2))} min remaining`
                    }
                  </p>
                </div>

                {/* Per-file rows — live as each completes */}
                <div style={{ display:'flex',flexDirection:'column',gap:5,maxHeight:340,overflowY:'auto' }}>
                  {(batchStatus.rows || []).map((row,i) => (
                    <motion.div key={row.Filename||i}
                      initial={{ opacity:0, x:-8 }} animate={{ opacity:1, x:0 }}
                      style={{ display:'flex',alignItems:'flex-start',gap:10,padding:'8px 10px',
                        background: row.Verdict==='PASS'?'#f0fdf4':row.Verdict==='BLOCK'?'#fff1f2':'#faf9f7',
                        borderRadius:8,fontSize:12 }}>
                      <span style={{ fontWeight:700,minWidth:28,paddingTop:1,
                        color: row.Verdict==='PASS'?'#16a34a':row.Verdict==='BLOCK'?'#dc2626':'#f97316' }}>
                        {row.Score}
                      </span>
                      <div style={{ flex:1,minWidth:0 }}>
                        <div style={{ overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                          color:'var(--ink)',fontWeight:500,marginBottom:2 }}>
                          {row.Filename}
                        </div>
                        {row.Feedback && (
                          <div style={{ fontSize:11,color:'var(--muted)',lineHeight:1.4 }}>
                            {row.Feedback.slice(0,100)}{row.Feedback.length>100?'…':''}
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize:10,fontWeight:700,padding:'2px 7px',borderRadius:4,flexShrink:0,
                        background: row.Verdict==='PASS'?'#dcfce7':row.Verdict==='BLOCK'?'#fecdd3':'#fed7aa',
                        color: row.Verdict==='PASS'?'#166534':row.Verdict==='BLOCK'?'#991b1b':'#92400e' }}>
                        {row.Verdict}
                      </span>
                    </motion.div>
                  ))}
                  {/* Files currently processing — show step progress */}
                  {state==='batch_running' && (batchStatus.file_statuses||[])
                    .filter(fs => fs.state !== 'done')
                    .map((fs, i) => (
                    <div key={fs.filename||i} style={{ display:'flex',alignItems:'center',gap:10,
                      padding:'8px 10px',background:'#faf9f7',borderRadius:8,fontSize:12 }}>
                      <div style={{ width:14,height:14,flexShrink:0,
                        border:`2px solid ${fs.state==='processing'?'#7c3aed':'#e5e7eb'}`,
                        borderTopColor:fs.state==='processing'?'transparent':'#e5e7eb',
                        borderRadius:'50%',
                        animation:fs.state==='processing'?'spin 1s linear infinite':undefined }} />
                      <div style={{ flex:1,minWidth:0 }}>
                        <div style={{ overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                          color:'var(--ink)',fontWeight:500,marginBottom:2 }}>
                          {fs.filename}
                        </div>
                        <div style={{ fontSize:11,color:'#7c3aed',fontWeight:500 }}>
                          {fs.state==='processing'
                            ? `Step: ${fs.step} (${fs.pct||0}%)`
                            : 'Queued…'}
                        </div>
                        {/* Mini progress bar */}
                        {fs.state==='processing' && (
                          <div style={{ height:3,background:'#f0ede8',borderRadius:2,marginTop:4,overflow:'hidden' }}>
                            <div style={{ height:'100%',background:'#7c3aed',borderRadius:2,
                              width:`${fs.pct||0}%`,transition:'width .4s' }} />
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize:10,color:'var(--muted)',flexShrink:0 }}>
                        {fs.state==='processing'?'running':'waiting'}
                      </span>
                    </div>
                  ))}

                  {state==='batch_running' && batchStatus.done < batchStatus.total
                    && !(batchStatus.file_statuses||[]).some(fs=>fs.state==='processing') && (
                    <div style={{ padding:'7px 10px',borderRadius:8,background:'#faf9f7',
                      fontSize:12,color:'var(--muted)',display:'flex',alignItems:'center',gap:8 }}>
                      <div style={{ width:10,height:10,border:'2px solid #7c3aed',borderTopColor:'transparent',borderRadius:'50%',animation:'spin 1s linear infinite' }} />
                      Analysing {batchStatus.total - batchStatus.done} more file{batchStatus.total-batchStatus.done!==1?'s':''}…
                    </div>
                  )}
                </div>
              </motion.div>

            ) : (
              <motion.div key="form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                className="card" style={{ padding: 28 }}>
                <h3 className="serif" style={{ fontSize: 22, marginBottom: 22 }}>Upload a call</h3>

                {/* Call Recording — single or multiple */}
                <div style={{ marginBottom: 18 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                    <label style={{...labelStyle, margin:0}}>
                      {isBatch ? `Batch: ${audioFiles.length} files` : 'Call Recording'}
                    </label>
                    {/* Batch toggle */}
                    <label style={{ display:'flex', alignItems:'center', gap:6, cursor:'pointer', fontSize:11, color:'var(--muted)', userSelect:'none' }}>
                      <div
                        onClick={() => setForceBatch(v => !v)}
                        style={{
                          width:32, height:18, borderRadius:9, position:'relative',
                          background: (isBatch) ? '#7c3aed' : '#d1d5db',
                          transition:'background .2s', cursor:'pointer',
                        }}>
                        <div style={{
                          position:'absolute', top:2, left: (isBatch) ? 14 : 2,
                          width:14, height:14, borderRadius:'50%', background:'#fff',
                          transition:'left .2s', boxShadow:'0 1px 3px rgba(0,0,0,.2)',
                        }}/>
                      </div>
                      Batch mode
                    </label>
                  </div>
                  <FileZone
                    label={audioFiles.length > 1 ? `${audioFiles.length} files selected` : "Drop audio file(s) here"}
                    accept=".wav,.mp3,.ogg,.flac,.m4a,.aac,.webm"
                    file={audio}
                    onFile={f => onAudioFiles(f ? [f] : [])}
                    onFiles={onAudioFiles}
                    hint={isBatch ? `${audioFiles.map(f=>f.name).join(', ').slice(0,60)}${audioFiles.length>2?'...':''}` : "WAV · MP3 — stereo preferred"}
                    multiple={true}
                  />
                  {audioFiles.length > 1 && (
                    <p style={{ fontSize:11, color:'#7c3aed', marginTop:4 }}>
                      {audioFiles.length} files → batch analysis. Language auto-detected per file.
                    </p>
                  )}
                </div>

                {/* Truth Sheet — only shown for single file */}
                {!isBatch && (
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Truth Sheet</label>
                  <FileZone label="Drop .json file here" accept=".json" file={truth} onFile={setTruth} hint="Amounts, dates, required actions" />
                  <TruthSheetBuilder onData={setTruth} />
                </div>
                )}

                {/* Options row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 22 }}>
                  <div>
                    <label style={labelStyle}>
                      Language of call
                      {!lang && (
                        <span style={{ marginLeft:6, fontSize:10, color:'#ea580c', fontWeight:600, textTransform:'none', letterSpacing:0 }}>
                          may corrupt Tamil/Telugu
                        </span>
                      )}
                    </label>
                    <select value={lang} onChange={e => setLang(e.target.value)}
                      style={{ ...inputStyle, color: lang==='' ? '#ea580c' : 'var(--ink)', borderColor: lang==='' ? '#fed7aa' : 'var(--border)' }}>
                      {LANG_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>
                          {o.label}{o.note ? ` (${o.note})` : ''}
                        </option>
                      ))}
                    </select>
                    {lang && (
                      <p style={{ fontSize:10, color:'var(--muted)', marginTop:3 }}>
                        Uses Prisma {LANG_OPTIONS.find(o=>o.value===lang)?.note} — specific model avoids cross-language contamination
                      </p>
                    )}
                    {!lang && (
                      <p style={{ fontSize:10, color:'#ea580c', marginTop:3 }}>
                        Auto-detect may mix Tamil/Telugu/Malayalam scripts on phone-quality audio. Select a specific language for best results.
                      </p>
                    )}
                  </div>
                  <div>
                    <label style={labelStyle}>Call ID (optional)</label>
                    <input value={callId} onChange={e => setCallId(e.target.value)} placeholder="CALL-001" style={inputStyle} />
                  </div>
                </div>

                {error && (
                  <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    style={{ fontSize: 13, color: '#dc2626', marginBottom: 16, padding: '8px 12px', background: '#fee2e2', borderRadius: 8 }}>
                    {error}
                  </motion.p>
                )}

                <button
                  disabled={!canSubmit || state === 'uploading'}
                  onClick={handleSubmit}
                  style={{
                    width: '100%', background: canSubmit ? (isBatch ? '#7c3aed' : 'var(--ink)') : '#d0cbc3',
                    color: '#fff', borderRadius: 10, padding: '13px 24px',
                    fontSize: 14, fontWeight: 500, border: 'none',
                    cursor: canSubmit ? 'pointer' : 'default',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    transition: 'opacity .2s, background .2s',
                  }}>
                  {state === 'uploading'
                    ? <><span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 1s linear infinite' }} /> Uploading…</>
                    : isBatch
                    ? `Analyse ${audioFiles.length} Files (Batch) →`
                    : 'Analyse Call →'
                  }
                </button>

                {!canSubmit && (
                  <p style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginTop: 10 }}>
                    {audioFiles.length===0 ? 'Upload a recording to continue' : !isBatch && !truth ? 'Add a truth sheet (or select multiple files for batch)' : ''}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      </div>
    </div>
  )
}

function HistoryPanel() {
  const [open, setOpen] = useState(false)
  const { data: jobs } = useJobs()
  const done = (jobs || []).filter(j => j.status === 'done')

  return (
    <>
      {/* Floating trigger button — LEFT side */}
      <motion.button
        onClick={() => setOpen(o => !o)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.96 }}
        style={{
          position: 'fixed', left: 0, top: '50%',
          transform: 'translateY(-50%)',
          zIndex: 50,
          background: 'var(--ink)', color: '#fff',
          border: 'none', cursor: 'pointer',
          borderRadius: '0 12px 12px 0',
          padding: '14px 10px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
          boxShadow: '4px 0 20px rgba(0,0,0,0.12)',
          writingMode: 'vertical-rl',
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ transform: 'rotate(90deg)', flexShrink: 0 }}>
          <path d="M2 10 Q3.5 4 7 4 Q10.5 4 12 10" stroke="white" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
          <circle cx="4" cy="7.5" r="1" fill="white" opacity=".7"/>
          <circle cx="7" cy="6"   r="1" fill="white"/>
          <circle cx="10" cy="7.5" r="1" fill="white" opacity=".7"/>
        </svg>
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase' }}>
          History
        </span>
        {done.length > 0 && (
          <span style={{ background: '#f97316', color: '#fff', borderRadius: '50%', width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
            {done.length}
          </span>
        )}
      </motion.button>

      {/* Slide-in panel */}
      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              key="hbdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              style={{ position: 'fixed', inset: 0, zIndex: 98, background: 'rgba(10,10,10,0.25)', backdropFilter: 'blur(3px)' }}
            />

            {/* Panel — slides in from LEFT */}
            <motion.div
              key="hpanel"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 32 }}
              style={{
                position: 'fixed', left: 0, top: 0, bottom: 0,
                width: 300, zIndex: 99,
                background: '#fff', borderRight: '1px solid var(--border)',
                boxShadow: '16px 0 48px rgba(0,0,0,0.1)',
                display: 'flex', flexDirection: 'column',
              }}
            >
              {/* Header */}
              <div style={{ padding: '20px 20px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 className="serif" style={{ fontSize: 20, color: 'var(--ink)', marginBottom: 2 }}>Report History</h3>
                  <p style={{ fontSize: 11, color: 'var(--muted)' }}>{done.length} completed {done.length === 1 ? 'analysis' : 'analyses'}</p>
                </div>
                <button onClick={() => setOpen(false)}
                  style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--border)', background: '#faf9f7', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 15 }}>
                  &times;
                </button>
              </div>

              {/* List */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '12px 12px' }}>
                {done.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)', fontSize: 13 }}>
                    No completed analyses yet
                  </div>
                )}
                {done.map((job, i) => (
                  <Link key={job.job_id} to={`/report/${job.job_id}`} style={{ textDecoration: 'none' }} onClick={() => setOpen(false)}>
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * .04 }}
                      whileHover={{ backgroundColor: '#faf9f7' }}
                      style={{ padding: '12px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 4, transition: 'background .15s' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path d="M2 10 Q3.5 4 7 4 Q10.5 4 12 10" stroke="white" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
                            <circle cx="4" cy="7.5" r="1" fill="white" opacity=".7"/>
                            <circle cx="7" cy="6"   r="1" fill="white"/>
                            <circle cx="10" cy="7.5" r="1" fill="white" opacity=".7"/>
                          </svg>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {job.call_id}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                            {new Date(job.created_at * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                        <span style={{ fontSize: 14, color: 'var(--muted)' }}>→</span>
                      </div>
                    </motion.div>
                  </Link>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
