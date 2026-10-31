import { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const LANG_OPTIONS = [
  { value: 'ta-en',  label: 'Tamil' },
  { value: 'hi-en',  label: 'Hindi' },
  { value: 'kn-en',  label: 'Kannada' },
  { value: 'en-IN',  label: 'English' },
  { value: '',       label: 'Auto-detect' },
]

const VERDICT_COLOR = { PASS: '#16a34a', BLOCK: '#dc2626', ERROR: '#f97316' }
const VERDICT_BG    = { PASS: '#f0fdf4', BLOCK: '#fff1f2', ERROR: '#fff7ed' }

export default function BatchPage() {
  const [files,     setFiles]   = useState([])
  const [lang,      setLang]    = useState('ta-en')
  const [batchId,   setBatchId] = useState(null)
  const [status,    setStatus]  = useState(null)   // {status, total, done, pct, rows}
  const [error,     setError]   = useState('')
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef()
  const pollRef  = useRef()

  // Drag state
  const [drag, setDrag] = useState(false)

  const onDrop = useCallback(e => {
    e.preventDefault(); setDrag(false)
    const items = Array.from(e.dataTransfer.files || [])
    const audio = items.filter(f => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f.name))
    setFiles(audio)
  }, [])

  const onInputChange = e => {
    const audio = Array.from(e.target.files || []).filter(f =>
      /\.(mp3|wav|m4a|ogg|flac)$/i.test(f.name)
    )
    setFiles(audio)
  }

  const submit = async () => {
    if (!files.length) return
    setUploading(true); setError('')
    try {
      const fd = new FormData()
      files.forEach(f => fd.append('files', f))
      fd.append('language', lang)
      const res = await fetch(`${API}/batch`, { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await res.text())
      const data = await res.json()
      setBatchId(data.batch_id)
      setStatus({ status: 'running', total: data.total, done: 0, pct: 0, rows: [] })
    } catch(e) {
      setError(e.message)
    } finally {
      setUploading(false)
    }
  }

  // Poll for status
  useEffect(() => {
    if (!batchId) return
    const poll = async () => {
      try {
        const res = await fetch(`${API}/batch/${batchId}/status`)
        const data = await res.json()
        setStatus(data)
        if (data.status === 'done') clearInterval(pollRef.current)
      } catch(e) { /* ignore */ }
    }
    pollRef.current = setInterval(poll, 2000)
    poll()
    return () => clearInterval(pollRef.current)
  }, [batchId])

  const downloadCsv = () => {
    window.open(`${API}/batch/${batchId}/csv`, '_blank')
  }

  const reset = () => {
    setBatchId(null); setStatus(null); setFiles([]); setError('')
    clearInterval(pollRef.current)
  }

  const isDone    = status?.status === 'done'
  const isRunning = status?.status === 'running'
  const rows      = status?.rows || []

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '32px 24px' }}>
      <div style={{ marginBottom: 32 }}>
        <h1 className="serif" style={{ fontSize: 28, letterSpacing: '-.01em', marginBottom: 6 }}>
          Batch Analysis
        </h1>
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>
          Upload a folder of audio files. VoiceProof analyses all of them and gives you one CSV.
        </p>
      </div>

      {/* Upload zone */}
      {!batchId && (
        <div className="card" style={{ padding: 28 }}>
          {/* Drop zone */}
          <div
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            style={{
              border: `2px dashed ${drag ? '#7c3aed' : 'var(--border)'}`,
              borderRadius: 12, padding: '32px 24px', textAlign: 'center',
              cursor: 'pointer', background: drag ? '#f5f3ff' : '#faf9f7',
              transition: 'all .2s', marginBottom: 20,
            }}
          >
            <input
              ref={inputRef} type="file" multiple
              accept=".mp3,.wav,.m4a,.ogg,.flac"
              style={{ display: 'none' }}
              onChange={onInputChange}
            />
            <div style={{ fontSize: 32, marginBottom: 8 }}>📁</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 4 }}>
              {files.length > 0
                ? `${files.length} audio file${files.length > 1 ? 's' : ''} selected`
                : 'Click to select audio files or drag & drop'
              }
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              {files.length > 0
                ? files.map(f => f.name).join(', ').slice(0, 120) + (files.length > 4 ? '...' : '')
                : 'MP3, WAV, M4A supported'
              }
            </div>
          </div>

          {/* Controls */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)',
                textTransform: 'uppercase', letterSpacing: '.06em', display: 'block', marginBottom: 4 }}>
                Language
              </label>
              <select value={lang} onChange={e => setLang(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8,
                  border: '1px solid var(--border)', background: '#fff', fontSize: 13 }}>
                {LANG_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <button
              onClick={submit}
              disabled={!files.length || uploading}
              style={{
                padding: '10px 24px', borderRadius: 8, border: 'none',
                background: files.length ? '#7c3aed' : '#d1d5db',
                color: '#fff', fontWeight: 600, fontSize: 14,
                cursor: files.length ? 'pointer' : 'not-allowed', marginTop: 16,
              }}
            >
              {uploading ? 'Uploading…' : `Analyse ${files.length || ''} file${files.length !== 1 ? 's' : ''}`}
            </button>
          </div>
          {error && <p style={{ color: '#dc2626', fontSize: 13, marginTop: 12 }}>{error}</p>}
        </div>
      )}

      {/* Progress */}
      {batchId && isRunning && (
        <div className="card" style={{ padding: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>
              Analysing {status.done}/{status.total} files…
            </span>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>{status.pct}%</span>
          </div>
          <div style={{ height: 8, background: '#f0ede8', borderRadius: 4, overflow: 'hidden' }}>
            <motion.div
              style={{ height: '100%', background: 'linear-gradient(90deg,#f97316,#7c3aed)',
                borderRadius: 4 }}
              animate={{ width: `${status.pct}%` }}
              transition={{ duration: .6 }}
            />
          </div>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>
            2 files processed at a time. ~2 minutes per file. Do not close this tab.
          </p>
        </div>
      )}

      {/* Results table */}
      {isDone && rows.length > 0 && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', marginBottom: 16 }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 16 }}>
                {rows.length} files analysed
              </span>
              <span style={{ marginLeft: 12, fontSize: 13, color: 'var(--muted)' }}>
                {rows.filter(r => r.Verdict === 'PASS').length} PASS ·{' '}
                {rows.filter(r => r.Verdict === 'BLOCK').length} BLOCK
                {rows.filter(r => r.Verdict === 'ERROR').length > 0 &&
                  ` · ${rows.filter(r => r.Verdict === 'ERROR').length} ERROR`}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={downloadCsv}
                style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #7c3aed',
                  background: '#fff', color: '#7c3aed', fontWeight: 600, fontSize: 13,
                  cursor: 'pointer' }}>
                ↓ Download CSV
              </button>
              <button onClick={reset}
                style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid var(--border)',
                  background: '#fff', color: 'var(--ink)', fontSize: 13, cursor: 'pointer' }}>
                New Batch
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="card" style={{ overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border)' }}>
                  {['File', 'Score', 'Verdict', 'Feedback', 'Key Issues', 'Compliance', 'Amounts', 'Time'].map(h => (
                    <th key={h} style={{ padding: '10px 14px', textAlign: 'left',
                      fontSize: 11, fontWeight: 700, color: 'var(--muted)',
                      textTransform: 'uppercase', letterSpacing: '.05em',
                      whiteSpace: h === 'Feedback' ? 'normal' : 'nowrap',
                      minWidth: h === 'Feedback' ? 280 : 'auto' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <motion.tr key={i}
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                    style={{
                      borderBottom: '1px solid var(--border)',
                      background: i % 2 === 0 ? '#fff' : '#faf9f7',
                      verticalAlign: 'top',
                    }}>
                    <td style={{ padding: '12px 14px', fontWeight: 500,
                      maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap' }} title={row.Filename}>
                      {row.Filename}
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 700,
                      color: VERDICT_COLOR[row.Verdict] || 'var(--ink)', whiteSpace: 'nowrap' }}>
                      {row.Score}
                    </td>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                      <span style={{
                        padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                        background: VERDICT_BG[row.Verdict] || '#f5f5f5',
                        color: VERDICT_COLOR[row.Verdict] || 'var(--ink)',
                      }}>
                        {row.Verdict}
                      </span>
                    </td>
                    {/* Feedback — the human-readable summary */}
                    <td style={{ padding: '12px 14px', fontSize: 13, lineHeight: 1.5,
                      color: 'var(--ink)', maxWidth: 380, minWidth: 260 }}>
                      {row.Feedback || '—'}
                    </td>
                    <td style={{ padding: '12px 14px', maxWidth: 200, fontSize: 12,
                      color: row['Key Issues'] === 'None' ? 'var(--muted)' : '#dc2626' }}>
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
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}
    </div>
  )
}
