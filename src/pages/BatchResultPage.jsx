import { useParams, useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { api } from '../hooks/useJob'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// Steps in the same order as the single-file pipeline
const PIPELINE_STEPS = [
  { key: 'Audio Agent (Gemini)',   sub: 'Gemini identifies channels, turns, amounts' },
  { key: 'Turn segmentation',      sub: 'Building speaker timeline' },
  { key: 'Transcribing agent',     sub: 'Prisma STT — agent channel' },
  { key: 'Transcribing caller',    sub: 'Prisma STT — caller channel' },
  { key: 'Flow analysis',          sub: 'Timing, dead air, interruptions' },
  { key: 'Meaning check',          sub: 'Entities, logic judge, compliance' },
  { key: 'Sound check',            sub: 'Pronunciation, fragility probe' },
  { key: 'Scoring',                sub: 'Weighted score, fix hints' },
  { key: 'Complete',               sub: '' },
]

const vColor = v => v==='PASS'?'#16a34a' : v==='BLOCK'?'#dc2626' : '#f97316'
const vBg    = v => v==='PASS'?'#f0fdf4' : v==='BLOCK'?'#fff1f2' : '#fff7ed'

/* Per-file progress card — mirrors ProgressTracker for single file */
function FileCard({ fs, rowData }) {
  const isDone      = fs.state === 'done' || fs.state === 'error'
  const isProcessing= fs.state === 'processing'
  const isWaiting   = fs.state === 'waiting'
  const currentStep = fs.step || ''
  const currentPct  = fs.pct  || 0
  const currentIdx  = PIPELINE_STEPS.findIndex(s => s.key === currentStep)

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="card"
      style={{ padding: '18px 22px', marginBottom: 14 }}>

      {/* File header */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {isDone && fs.state !== 'error' && (
            <div style={{ width:22,height:22,borderRadius:'50%',background:'#16a34a',
              display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
              <svg width="10" height="10" viewBox="0 0 10 10">
                <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
              </svg>
            </div>
          )}
          {fs.state === 'error' && <span style={{ fontSize:18 }}>⚠️</span>}
          {isProcessing && (
            <div style={{ width:22,height:22,borderRadius:'50%',background:'#7c3aed',
              display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,
              animation:'pulseDot 1.4s ease infinite' }}>
              <div style={{ width:6,height:6,borderRadius:'50%',background:'#fff' }} />
            </div>
          )}
          {isWaiting && (
            <div style={{ width:22,height:22,borderRadius:'50%',background:'#f0ede8',
              display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
              <div style={{ width:6,height:6,borderRadius:'50%',background:'#b0a99e' }} />
            </div>
          )}
          <div>
            <div style={{ fontSize:14,fontWeight:600,color:'var(--ink)' }}>{fs.filename}</div>
            <div style={{ fontSize:11,color:'var(--muted)',marginTop:1 }}>
              {isWaiting ? 'Queued' : isProcessing ? `Running — ${currentStep}` : isDone ? 'Complete' : ''}
            </div>
          </div>
        </div>

        {/* Score + verdict when done */}
        {isDone && rowData && (
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <span style={{ fontSize:22,fontWeight:700,color:vColor(rowData.Verdict) }}>
              {rowData.Score}
            </span>
            <span style={{ fontSize:11,fontWeight:700,padding:'3px 10px',borderRadius:6,
              background:vBg(rowData.Verdict),color:vColor(rowData.Verdict) }}>
              {rowData.Verdict}
            </span>
          </div>
        )}
      </div>

      {/* Progress bar */}
      {(isProcessing || isDone) && (
        <div style={{ height:4,background:'#f0ede8',borderRadius:2,marginBottom:14,overflow:'hidden' }}>
          <div style={{ height:'100%',background:'linear-gradient(90deg,#f97316,#7c3aed)',
            borderRadius:2,width:`${isDone?100:currentPct}%`,transition:'width .6s' }} />
        </div>
      )}

      {/* Step list — same layout as ProgressTracker */}
      {(isProcessing || isDone) && (
        <div style={{ display:'flex',flexDirection:'column',gap:5 }}>
          {PIPELINE_STEPS.map((step, i) => {
            const stepDone   = isDone || i < currentIdx
            const stepActive = isProcessing && i === currentIdx
            const stepPending= !stepDone && !stepActive

            return (
              <div key={i} style={{
                display:'flex',alignItems:'center',gap:10,
                padding:'7px 10px',borderRadius:8,
                background: stepActive?'#faf5ff':stepDone?'#f9f8f6':'transparent',
                border: stepActive?'1px solid #e9d5ff':stepDone?'1px solid #f0ede8':'1px solid transparent',
                opacity: stepPending?0.35:1,
                transition:'all .25s',
              }}>
                <div style={{
                  width:20,height:20,borderRadius:'50%',flexShrink:0,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  background:stepDone?'var(--ink)':stepActive?'#7c3aed':'#f0ede8',
                  animation:stepActive?'pulseDot 1.4s ease infinite':undefined,
                }}>
                  {stepDone
                    ? <svg width="9" height="9" viewBox="0 0 10 10"><path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none"/></svg>
                    : stepActive
                    ? <div style={{ width:5,height:5,borderRadius:'50%',background:'#fff' }} />
                    : <span style={{ fontSize:8,fontWeight:700,color:'#b0a99e' }}>{i+1}</span>
                  }
                </div>
                <div style={{ flex:1,minWidth:0 }}>
                  <span style={{
                    fontSize:12,fontWeight:stepActive?600:stepDone?500:400,
                    color:stepDone?'var(--ink)':stepActive?'#5b21b6':'var(--muted)',
                  }}>
                    {step.key === 'Complete' ? 'Complete' : step.key}
                  </span>
                  {(stepActive || stepDone) && step.sub && (
                    <div style={{ fontSize:10,color:stepActive?'#7c3aed':'var(--muted)',marginTop:1 }}>
                      {step.sub}
                    </div>
                  )}
                </div>
                {stepActive && <span style={{ fontSize:10,color:'#7c3aed',fontWeight:500,flexShrink:0 }}>running</span>}
                {stepDone   && <span style={{ fontSize:10,color:'#16a34a',fontWeight:500,flexShrink:0 }}>done</span>}
              </div>
            )
          })}
        </div>
      )}

      {/* Waiting state */}
      {isWaiting && (
        <div style={{ fontSize:12,color:'var(--muted)',textAlign:'center',padding:'10px 0' }}>
          Waiting to start…
        </div>
      )}

      {/* Feedback when done */}
      {isDone && rowData?.Feedback && (
        <div style={{ marginTop:14,padding:'10px 14px',background:'#faf9f7',
          borderRadius:8,fontSize:12,color:'var(--ink)',lineHeight:1.6,
          borderLeft:'3px solid #7c3aed' }}>
          {rowData.Feedback}
        </div>
      )}
    </motion.div>
  )
}

/* ── Main batch result page ── */
export default function BatchResultPage() {
  const { batchId } = useParams()
  const navigate    = useNavigate()
  const [status,    setStatus]  = useState(null)
  const [error,     setError]   = useState('')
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
    <div style={{ maxWidth:600,margin:'80px auto',padding:'0 24px',textAlign:'center' }}>
      <div style={{ fontSize:40,marginBottom:16 }}>⚠️</div>
      <h2 style={{ fontSize:20,color:'var(--ink)',marginBottom:8 }}>Batch not found</h2>
      <p style={{ color:'var(--muted)',fontSize:14,marginBottom:24 }}>{error}</p>
      <button onClick={() => navigate('/')}
        style={{ padding:'10px 24px',borderRadius:8,background:'#7c3aed',
          color:'#fff',border:'none',fontWeight:600,cursor:'pointer',fontSize:14 }}>
        ← Upload new batch
      </button>
    </div>
  )

  if (!status) return (
    <div style={{ display:'flex',justifyContent:'center',alignItems:'center',
      height:'60vh',color:'var(--muted)',fontSize:14 }}>
      Loading batch {batchId}…
    </div>
  )

  const isDone     = status.status === 'done'
  const rows       = status.rows || []
  const fileStats  = status.file_statuses || []
  const total      = status.total || 0
  const done       = status.done  || 0
  const pct        = status.pct   || 0
  const passCount  = rows.filter(r => r.Verdict==='PASS').length
  const blockCount = rows.filter(r => r.Verdict==='BLOCK').length

  // Map filename → CSV row for completed files
  const rowByFile = {}
  rows.forEach(r => { rowByFile[r.Filename] = r })

  // Build display list: file_statuses for in-progress, rows for completed
  // If file_statuses is empty, synthesize from rows (all done)
  const displayFiles = fileStats.length > 0
    ? fileStats
    : rows.map(r => ({ filename: r.Filename, state: 'done', step: 'Complete', pct: 100,
        verdict: r.Verdict, score: r.Score }))

  return (
    <div style={{ maxWidth:860,margin:'0 auto',padding:'32px 24px' }}>

      {/* Page header */}
      <div style={{ display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:28 }}>
        <div>
          <div style={{ display:'flex',alignItems:'center',gap:10,marginBottom:6 }}>
            {!isDone && <div style={{ width:9,height:9,borderRadius:'50%',background:'#7c3aed',animation:'pulseDot 1.4s ease infinite' }} />}
            {isDone  && <span style={{ fontSize:20 }}>✅</span>}
            <h1 className="serif" style={{ fontSize:26,letterSpacing:'-.01em',color:'var(--ink)' }}>
              {isDone ? 'Batch Analysis Complete' : `Analysing ${done}/${total} files…`}
            </h1>
          </div>
          <p style={{ fontSize:12,color:'var(--muted)' }}>
            ID: <code style={{ fontSize:11 }}>{batchId}</code>
            {isDone && ` · ${passCount} PASS · ${blockCount} BLOCK · ${total} total`}
          </p>
        </div>
        <div style={{ display:'flex',gap:8,flexShrink:0 }}>
          {isDone && (
            <a href={`${API}/batch/${batchId}/csv`} target="_blank"
              style={{ padding:'9px 18px',borderRadius:8,background:'#7c3aed',color:'#fff',
                fontWeight:600,fontSize:13,textDecoration:'none',display:'flex',alignItems:'center',gap:6 }}>
              ↓ Download CSV
            </a>
          )}
          <button onClick={() => navigate('/')}
            style={{ padding:'9px 18px',borderRadius:8,border:'1px solid var(--border)',
              background:'#fff',fontSize:13,cursor:'pointer',color:'var(--ink)' }}>
            ← New batch
          </button>
        </div>
      </div>

      {/* Overall progress bar */}
      {!isDone && (
        <div className="card" style={{ padding:'14px 20px',marginBottom:24 }}>
          <div style={{ display:'flex',justifyContent:'space-between',fontSize:12,color:'var(--muted)',marginBottom:8 }}>
            <span>{done} of {total} files complete</span>
            <span style={{ fontWeight:600,color:'#7c3aed' }}>{pct}%</span>
          </div>
          <div style={{ height:5,background:'#f0ede8',borderRadius:3,overflow:'hidden',marginBottom:6 }}>
            <div style={{ height:'100%',background:'linear-gradient(90deg,#f97316,#7c3aed)',
              borderRadius:3,width:`${pct}%`,transition:'width .8s ease' }} />
          </div>
          <p style={{ fontSize:11,color:'var(--muted)' }}>
            2 files processed at a time · ~2 minutes per file
          </p>
        </div>
      )}

      {/* Per-file cards with step-by-step progress */}
      {displayFiles.length > 0
        ? displayFiles.map((fs, i) => (
            <FileCard key={fs.filename||i} fs={fs} rowData={rowByFile[fs.filename]} />
          ))
        : !isDone && (
          <div className="card" style={{ padding:48,textAlign:'center',color:'var(--muted)' }}>
            <div style={{ fontSize:36,marginBottom:14 }}>⏳</div>
            <p style={{ fontSize:14 }}>Starting analysis — file progress will appear here</p>
          </div>
        )
      }

      {/* Summary table after all done */}
      {isDone && rows.length > 0 && (
        <motion.div initial={{ opacity:0,y:10 }} animate={{ opacity:1,y:0 }}
          style={{ marginTop:32 }}>
          <h2 style={{ fontSize:16,fontWeight:700,color:'var(--ink)',marginBottom:14 }}>
            Summary — {rows.length} files
          </h2>
          <div className="card" style={{ overflow:'auto' }}>
            <table style={{ width:'100%',borderCollapse:'collapse',fontSize:13 }}>
              <thead>
                <tr style={{ background:'#faf9f7',borderBottom:'2px solid var(--border)' }}>
                  {['File','Score','Verdict','Key Issues','Compliance','Amounts'].map(h => (
                    <th key={h} style={{ padding:'10px 16px',textAlign:'left',fontSize:11,
                      fontWeight:700,color:'var(--muted)',textTransform:'uppercase',
                      letterSpacing:'.05em',whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row,i) => (
                  <tr key={i} style={{ borderBottom:'1px solid var(--border)',
                    background:i%2===0?'#fff':'#faf9f7',verticalAlign:'top' }}>
                    <td style={{ padding:'10px 16px',fontWeight:500,maxWidth:180,
                      overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}
                      title={row.Filename}>{row.Filename}</td>
                    <td style={{ padding:'10px 16px',fontWeight:700,color:vColor(row.Verdict),whiteSpace:'nowrap' }}>
                      {row.Score}
                    </td>
                    <td style={{ padding:'10px 16px',whiteSpace:'nowrap' }}>
                      <span style={{ padding:'3px 10px',borderRadius:6,fontSize:11,fontWeight:700,
                        background:vBg(row.Verdict),color:vColor(row.Verdict) }}>
                        {row.Verdict}
                      </span>
                    </td>
                    <td style={{ padding:'10px 16px',fontSize:12,maxWidth:220,
                      color:row['Key Issues']==='None'?'var(--muted)':'#dc2626' }}>
                      {row['Key Issues']||'—'}
                    </td>
                    <td style={{ padding:'10px 16px',whiteSpace:'nowrap' }}>
                      <span style={{ fontSize:11,fontWeight:700,padding:'2px 7px',borderRadius:4,
                        background:row.Compliance==='PASS'?'#f0fdf4':row.Compliance==='FAIL'?'#fff1f2':'#faf9f7',
                        color:row.Compliance==='PASS'?'#16a34a':row.Compliance==='FAIL'?'#dc2626':'var(--muted)' }}>
                        {row.Compliance}
                      </span>
                    </td>
                    <td style={{ padding:'10px 16px',color:'var(--muted)',fontSize:12,whiteSpace:'nowrap' }}>
                      {row['Amounts Found']||'—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}
    </div>
  )
}
