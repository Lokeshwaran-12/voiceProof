import { useState } from 'react'
import { motion } from 'framer-motion'
import { useEvalResults } from '../hooks/useJob'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export default function EvalPage() {
  const { data, isLoading, isError, refetch } = useEvalResults()
  const [running, setRunning] = useState(false)

  const runEval = async () => {
    setRunning(true)
    await axios.get(`${API}/eval/run`)
    setTimeout(() => { setRunning(false); refetch() }, 3000)
  }

  const inner = { maxWidth: 1320, margin: '0 auto', padding: '0 40px' }

  return (
    <div style={{ minHeight: 'calc(100vh - 57px)', background: 'var(--bg)' }}>

      {/* Hero gradient */}
      <div className="hero-warm" style={{ paddingTop: 40, paddingBottom: 36 }}>
        <div style={inner}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>Evaluation</div>
          <motion.h1 initial={{ opacity:0, y:12 }} animate={{ opacity:1, y:0 }}
            className="serif" style={{ fontSize: 40, marginBottom: 10 }}>Precision & Recall</motion.h1>
          <p style={{ fontSize: 14, color:'var(--muted)', lineHeight:1.7, maxWidth:500, marginBottom:24 }}>
            Planted-fault test results across 40 calls. Proves VoiceProof catches what text-only judges miss.
          </p>
          <button onClick={runEval} disabled={running}
            style={{ background:'var(--ink)', color:'#fff', borderRadius:10, padding:'11px 24px', fontSize:13, fontWeight:500, border:'none', cursor:running?'default':'pointer', opacity:running?.7:1, display:'flex', alignItems:'center', gap:8 }}>
            {running
              ? <><span style={{ display:'inline-block', width:14, height:14, border:'2px solid rgba(255,255,255,.3)', borderTopColor:'#fff', borderRadius:'50%', animation:'spin 1s linear infinite' }}/>Running…</>
              : 'Run Batch Evaluation →'
            }
          </button>
        </div>
      </div>

      {/* Content */}
      <div style={{ background: '#fff', borderTop: '1px solid var(--border)' }}>
        <div style={{ ...inner, paddingTop: 32, paddingBottom: 48 }}>

          {isLoading && <div style={{ color:'var(--muted)', fontSize:14, padding:'48px 0' }}>Loading results…</div>}
          {isError && (
            <div className="card" style={{ padding:40, textAlign:'center', color:'var(--muted)', marginTop:0 }}>
              <p className="serif" style={{ fontSize:24, marginBottom:8 }}>No results yet</p>
              <p style={{ fontSize:13 }}>Run an evaluation first using the button above.</p>
            </div>
          )}

          {data && (
            <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }}>

              {/* Summary stat cards */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(150px,1fr))', gap:12, marginBottom:28 }}>
                {[
                  ['Total Calls', data.summary?.total_calls],
                  ['Faults Caught', data.summary?.voiceproof_faults_caught],
                  ['Faulted Calls', data.summary?.faulted_calls],
                  ['Precision', `${((data.summary?.overall_precision||0)*100).toFixed(0)}%`],
                  ['Recall', `${((data.summary?.overall_recall||0)*100).toFixed(0)}%`],
                  ['F1 Score', ((data.summary?.overall_f1||0)).toFixed(2)],
                  ['FP Rate', `${((data.summary?.false_positive_rate||0)*100).toFixed(0)}%`],
                  ['Text Missed', data.summary?.text_judge_faults_missed],
                ].map(([k, v]) => (
                  <div key={k} className="card animate-slide-up" style={{ padding:'18px 16px', textAlign:'center' }}>
                    <div style={{ fontSize:11, fontWeight:600, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:6 }}>{k}</div>
                    <div className="serif" style={{ fontSize:26, color:'var(--ink)' }}>{v ?? '—'}</div>
                  </div>
                ))}
              </div>

              {/* Per-fault table */}
              <div className="card" style={{ overflow:'hidden', marginBottom:24 }}>
                <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--border)', fontWeight:600, fontSize:14 }}>Per-Fault Metrics</div>
                <table className="vp-table">
                  <thead>
                    <tr><th>Fault Type</th><th>TP</th><th>FN</th><th>FP</th><th>Precision</th><th>Recall</th><th>F1</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(data.per_fault || {}).map(([ft, m]) => (
                      <tr key={ft}>
                        <td style={{ fontWeight:500 }}>{ft}</td>
                        <td style={{ color:'#16a34a', fontWeight:600 }}>{m.tp}</td>
                        <td style={{ color:'#dc2626', fontWeight:600 }}>{m.fn}</td>
                        <td style={{ color:'#f97316', fontWeight:600 }}>{m.fp}</td>
                        <td><PctBar v={m.precision} /></td>
                        <td><PctBar v={m.recall} /></td>
                        <td style={{ fontWeight:600 }}>{m.f1?.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* All calls */}
              {data.entries && (
                <div className="card" style={{ overflow:'hidden' }}>
                  <div style={{ padding:'16px 20px', borderBottom:'1px solid var(--border)', fontWeight:600, fontSize:14 }}>All Calls</div>
                  <table className="vp-table">
                    <thead><tr><th>Call ID</th><th>Type</th><th>VP Score</th><th>Text Score</th><th>Result</th><th>Error</th></tr></thead>
                    <tbody>
                      {data.entries.map((e, i) => (
                        <tr key={i} style={{ background: e.pipeline_error ? '#fff8f8' : undefined }}>
                          <td style={{ fontWeight:500, fontSize:12 }}>{e.call_id}</td>
                          <td>{e.clean ? <span className="badge badge-pass">CLEAN</span> : <span className="badge badge-warn">{e.fault_type}</span>}</td>
                          <td style={{ fontWeight:600, color:(e.voiceproof_score||0)>=80?'#16a34a':'#dc2626' }}>{e.voiceproof_score ?? '—'}</td>
                          <td style={{ color:'var(--muted)' }}>{e.text_judge_score ?? '—'}</td>
                          <td>
                            {e.pipeline_error ? <span className="badge badge-block">ERROR</span>
                              : e.true_positive  ? <span className="badge badge-pass">TP</span>
                              : e.false_negative ? <span className="badge badge-block">FN</span>
                              : e.false_positive ? <span className="badge badge-warn">FP</span>
                              : e.clean          ? <span className="badge badge-neutral">TN</span>
                              : <span className="badge badge-neutral">—</span>
                            }
                          </td>
                          <td style={{ fontSize:11, color:'#dc2626', maxWidth:200 }}>{e.error || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}

function PctBar({ v }) {
  const pct = Math.round((v || 0) * 100)
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
      <div style={{ width:60, height:4, background:'#f0ede8', borderRadius:2, overflow:'hidden' }}>
        <motion.div initial={{ width:0 }} animate={{ width:`${pct}%` }} transition={{ duration:.8, ease:'easeOut' }}
          style={{ height:'100%', background: pct>=80?'#16a34a':pct>=50?'#f97316':'#dc2626', borderRadius:2 }} />
      </div>
      <span style={{ fontSize:12, fontWeight:600 }}>{pct}%</span>
    </div>
  )
}
