import { useState, useRef, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { useReport, useJobStatus, api } from '../hooks/useJob'
import ScoreRing from '../components/ScoreRing'
import ProgressTracker from '../components/ProgressTracker'

/* Section definitions — each becomes a gnani.ai-style scroll section */
const SECTION_THEMES = [
  { bg:'linear-gradient(160deg,#ede9fe 0%,#f5f0ff 40%,#fff 100%)', accent:'#7c3aed' },
  { bg:'linear-gradient(160deg,#ffedd5 0%,#fff8f0 40%,#fff 100%)', accent:'#f97316' },
]

const LANG_LABELS = {
  'indic-auto': 'Auto-detected',
  'hi-en':      'Hinglish',
  'hi-IN':      'Hindi',
  'en-IN':      'Indian English',
  'ta-IN':      'Tamil',
  'ta-en':      'Tamil + English',
  'te-IN':      'Telugu',
  'te-en':      'Telugu + English',
  'kn-IN':      'Kannada',
  'ml-IN':      'Malayalam',
  'mr-IN':      'Marathi',
  'gu-IN':      'Gujarati',
  'bn-IN':      'Bengali',
}
const langLabel = (code) => LANG_LABELS[code] || code || '—'

function ResultBadge({ r }) {
  const map = { correct:'pass', wrong:'block', missing:'block', misheard:'warn', spoken_vs_logged:'warn', correction_ignored:'block', fail:'block', flagged:'warn', pass:'pass' }
  const cls = map[r] || 'neutral'
  return <span className={`badge badge-${cls}`}>{r?.toUpperCase()}</span>
}

function Section({ title, children, empty }) {
  if (empty) return null
  return (
    <div style={{ marginBottom: 32 }}>
      <h4 style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 14 }}>{title}</h4>
      {children}
    </div>
  )
}

function ScoreBar({ label, value, color, weight }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>{label}</span>
          <span style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 500 }}>{weight}</span>
        </div>
        <span style={{ fontSize: 18, fontWeight: 600, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', fontFamily: '"DM Serif Display",serif' }}>{value}</span>
      </div>
      <div style={{ height: 7, background: '#f0ede8', borderRadius: 4, overflow: 'hidden' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 1.1, ease: [.4, 0, .2, 1], delay: .4 }}
          style={{ height: '100%', background: color, borderRadius: 4 }}
        />
      </div>
    </div>
  )
}

export default function ReportPage() {
  const { jobId } = useParams()

  const statusQ = useJobStatus(jobId)
  const status  = statusQ.data
  const reportQ = useReport(jobId, status?.status === 'done')
  const r       = reportQ.data

  if (!r && status?.status !== 'done') return (
    <div style={{ maxWidth:560, margin:'80px auto', padding:'0 24px' }}>
      <div className="card" style={{ padding:40, textAlign:'center' }}>
        <h2 className="serif" style={{ fontSize:26, marginBottom:8 }}>Analysis in progress</h2>
        <p style={{ fontSize:13, color:'var(--muted)', marginBottom:36 }}>Job ID: {jobId}</p>
        <ProgressTracker currentStep={status?.current_step||''} progress={status?.progress||0} />
      </div>
    </div>
  )

  if (reportQ.isLoading) return <div style={{ padding:80, textAlign:'center', color:'var(--muted)' }}>Loading report…</div>
  if (reportQ.isError)   return <div style={{ padding:80, textAlign:'center', color:'#dc2626' }}>Report not found.</div>
  if (!r) return null

  const score  = r.score || {}
  const isPass = score.verdict === 'PASS'
  const API    = import.meta.env.VITE_API_URL || 'http://localhost:8000'

  const SECTIONS = [
    { id:'findings',   num:1, title:'Key findings',    sub:'Top issues detected in this call',       theme:0, render: () => <OverviewTab r={r} /> },
    { id:'entities',   num:2, title:'Entity accuracy', sub:'Amounts, dates and names checked',       theme:1, render: () => <EntitiesTab r={r} /> },
    { id:'flow',       num:3, title:'Call flow',       sub:'Timing, response gaps and interruptions',theme:0, render: () => <FlowTab r={r} jobId={jobId} /> },
    { id:'logic',      num:4, title:'Logic & intent',  sub:'Conversation quality findings',          theme:1, render: () => <LogicTab r={r} jobId={jobId} /> },
    { id:'compliance', num:5, title:'Compliance',      sub:'Required disclosures and actions',       theme:0, render: () => <ComplianceTab r={r} /> },
    { id:'sound',      num:6, title:'Audio quality',   sub:'Pronunciation and fragility under noise',theme:1, render: () => <SoundTab r={r} /> },
    { id:'comparison', num:7, title:'Text vs Audio',   sub:'What text-only evals miss',              dark:true, render: () => <ComparisonTab r={r} /> },
    { id:'hints',      num:8, title:'Fix hints',       sub:'Recommended improvements',               dark:true, render: () => <HintsTab r={r} /> },
    { id:'review',     num:9, title:'Human review',    sub:'Items flagged for manual attention',     dark:true, render: () => <HumanReviewTab r={r} jobId={jobId} /> },
  ]

  return (
    <div style={{ background:'#faf9f7' }}>

      {/* ══════════ HERO ══════════ */}
      <div style={{ background:'#fff', borderBottom:'1px solid #f0ede8', padding:'56px 8vw 48px' }}>
        <div style={{ maxWidth:1100, margin:'0 auto', display:'grid', gridTemplateColumns:'1fr 1fr', gap:'5vw', alignItems:'center' }}>

          {/* LEFT */}
          <motion.div initial={{ opacity:0, y:24 }} animate={{ opacity:1, y:0 }} transition={{ duration:0.6 }}>
            <div style={{ fontSize:11, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.08em', marginBottom:12 }}>
              Report · {r.run_timestamp ? new Date(r.run_timestamp).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : ''}
            </div>
            <h1 className="serif" style={{ fontSize:'clamp(32px,4vw,52px)', lineHeight:1.08, letterSpacing:'-.02em', color:'#111', marginBottom:14 }}>
              {isPass
                ? 'Your agent passed this call.'
                : 'Your agent was blocked on this call.'}
            </h1>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
              <span style={{ fontSize:13, color:'var(--muted)' }}>{r.call_id}</span>
              <span style={{ width:4, height:4, borderRadius:'50%', background:'#d1d5db' }}/>
              <span style={{ fontSize:13, color:'var(--muted)' }}>{(r.languages_detected||[]).map(langLabel).join(' · ')}</span>
              {r.outcome && <>
                <span style={{ width:4, height:4, borderRadius:'50%', background:'#d1d5db' }}/>
                <span style={{ fontSize:13, color:'var(--muted)' }}>{r.outcome}</span>
              </>}
            </div>
            {/* Stats */}
            <div style={{ display:'flex', gap:28, flexWrap:'wrap', marginBottom:32 }}>
              {[
                { l:'Score', v: score.total ?? '—', color: isPass?'#16a34a':'#dc2626' },
                { l:'Logic findings', v: (r.logic_findings||[]).filter(f=>f.verified).length },
                { l:'Entity checks', v: (r.entity_checks||[]).length },
                { l:'Duration', v: r.duration_ms ? `${(r.duration_ms/1000).toFixed(0)}s` : '—' },
              ].map(({ l, v, color }) => (
                <div key={l} style={{ borderLeft:'2px solid #e5e7eb', paddingLeft:16 }}>
                  <div className="serif" style={{ fontSize:30, color: color||'#111', lineHeight:1 }}>{v}</div>
                  <div style={{ fontSize:11, color:'#9ca3af', marginTop:3 }}>{l}</div>
                </div>
              ))}
            </div>
            {/* Export buttons */}
            <div style={{ display:'flex', gap:8 }}>
              <a href={`${API}/report/${jobId}/export/json`}
                style={{ padding:'8px 16px', fontSize:12, fontWeight:500, border:'1px solid var(--border)', borderRadius:8, color:'var(--ink)', textDecoration:'none', background:'#fff' }}>
                Export JSON
              </a>
              <a href={`${API}/report/${jobId}/export/pdf`}
                style={{ padding:'8px 16px', fontSize:12, fontWeight:500, background:'var(--ink)', borderRadius:8, color:'#fff', textDecoration:'none' }}>
                Export PDF
              </a>
            </div>
          </motion.div>

          {/* RIGHT — score card */}
          <motion.div initial={{ opacity:0, y:32 }} animate={{ opacity:1, y:0 }} transition={{ duration:0.7, delay:0.15 }}>
            <div style={{ background:'#faf9f7', borderRadius:18, border:'1px solid #f0ede8', overflow:'hidden' }}>
              <div style={{ height:3, background:`linear-gradient(90deg,${isPass?'#16a34a':'#dc2626'},${isPass?'#4ade80':'#f97316'})` }}/>
              <div style={{ padding:'24px', display:'flex', alignItems:'center', gap:24, borderBottom:'1px solid #f0ede8' }}>
                <ScoreRing score={score.total||0} verdict={score.verdict||'BLOCK'} size={130} />
                <div>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.08em', marginBottom:8 }}>Top finding</div>
                  <p style={{ fontSize:13, color:'var(--ink)', lineHeight:1.65, maxWidth:200 }}>{score.reason}</p>
                  <div style={{ marginTop:12, display:'flex', gap:6, flexWrap:'wrap' }}>
                    <span style={{ fontSize:10, padding:'2px 8px', background:'#f1f0ee', borderRadius:5, color:'var(--muted)', fontWeight:500 }}>{r.confidence} confidence</span>
                  </div>
                </div>
              </div>
              <div style={{ padding:'20px 24px' }}>
                <div style={{ fontSize:10, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.08em', marginBottom:16 }}>Score breakdown</div>
                <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                  <ScoreBar label="Meaning" value={score.meaning||0} color="#7c3aed" weight="40%" />
                  <ScoreBar label="Flow"    value={score.flow   ||0} color="#f97316" weight="35%" />
                  <ScoreBar label="Sound"   value={score.sound  ||0} color="#0ea5e9" weight="25%" />
                </div>
              </div>
              <div style={{ padding:'16px 24px', borderTop:'1px solid #f0ede8', display:'flex', gap:16, flexWrap:'wrap' }}>
                {[['Agent',`${r.talk_share?.agent||0}%`],['Caller',`${r.talk_share?.caller||0}%`],['Silence',`${r.talk_share?.silence||0}%`]].map(([k,v])=>(
                  <div key={k} style={{ fontSize:11, color:'var(--muted)' }}>{k}: <span style={{ fontWeight:600, color:'var(--ink)' }}>{v}</span></div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* ══════════ STICKY SECTION NAV ══════════ */}
      <div style={{ position:'sticky', top:57, zIndex:40, background:'#111', borderBottom:'1px solid #222', overflowX:'auto' }}>
        <div style={{ maxWidth:1100, margin:'0 auto', padding:'0 8vw', display:'flex', gap:0 }}>
          {SECTIONS.map(s => (
            <a key={s.id} href={`#${s.id}`}
              style={{ padding:'11px 16px', fontSize:12, fontWeight:500, color:'#9ca3af', textDecoration:'none', whiteSpace:'nowrap', borderBottom:'2px solid transparent', transition:'all .15s' }}
              onMouseEnter={e => { e.target.style.color='#fff'; e.target.style.borderBottomColor='#7c3aed' }}
              onMouseLeave={e => { e.target.style.color='#9ca3af'; e.target.style.borderBottomColor='transparent' }}>
              {s.title}
            </a>
          ))}
        </div>
      </div>

      {/* ══════════ SCROLL SECTIONS ══════════ */}
      {SECTIONS.map((s, i) => {
        const theme = s.dark ? null : SECTION_THEMES[s.theme]
        return (
          <div key={s.id} id={s.id}>
            {/* Section header band */}
            <div style={{
              background: s.dark
                ? `linear-gradient(160deg,#1e1030 0%,#0f0f0f 100%)`
                : theme.bg,
              padding: '44px 8vw 36px',
              borderTop: '1px solid rgba(0,0,0,0.04)',
              position: 'relative', overflow:'hidden',
            }}>
              {/* Ghost number */}
              <div aria-hidden style={{ position:'absolute', right:'4vw', top:'50%', transform:'translateY(-50%)',
                fontSize:'18vw', fontFamily:'"DM Serif Display",serif',
                color: s.dark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)',
                lineHeight:1, pointerEvents:'none', userSelect:'none' }}>{s.num}</div>

              <div style={{ maxWidth:1100, margin:'0 auto', position:'relative', zIndex:1 }}>
                <motion.div
                  initial={{ opacity:0, y:36 }} whileInView={{ opacity:1, y:0 }}
                  viewport={{ once:true, margin:'-60px' }}
                  transition={{ duration:0.65, ease:[0.22,1,0.36,1] }}>
                  <div style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10,
                    color: s.dark ? '#7c3aed' : theme.accent }}>
                    Section {s.num} of {SECTIONS.length}
                  </div>
                  <h2 className="serif" style={{ fontSize:'clamp(28px,3.5vw,48px)', lineHeight:1.08,
                    letterSpacing:'-.02em', color: s.dark ? '#fff' : '#111', marginBottom:8 }}>
                    {s.title}
                  </h2>
                  <p style={{ fontSize:14, color: s.dark ? '#9ca3af' : '#6b7280', lineHeight:1.6 }}>
                    {s.sub}
                  </p>
                </motion.div>
              </div>
            </div>

            {/* Section content — white bg */}
            <div style={{ background:'#fff', padding:'36px 8vw 48px', borderBottom:'1px solid #f0ede8' }}>
              <motion.div
                initial={{ opacity:0, y:20 }} whileInView={{ opacity:1, y:0 }}
                viewport={{ once:true, margin:'-40px' }}
                transition={{ duration:0.55, delay:0.1, ease:[0.22,1,0.36,1] }}>
                <div style={{ maxWidth:1100, margin:'0 auto' }}>
                  {s.render()}
                </div>
              </motion.div>
            </div>
          </div>
        )
      })}

    </div>
  )
}

/* ── Overview ── */
function OverviewTab({ r }) {
  const topFindings = [
    ...(r.entity_checks || []).filter(f => f.result !== 'correct').map(f => ({ type: 'Entity', text: `${f.entity_type}: truth=${f.truth_value}, agent said=${f.agent_said}`, severity: 'high' })),
    ...(r.logic_findings || []).filter(f => f.verified).map(f => ({ type: 'Logic', text: f.description?.slice(0,100), severity: 'medium' })),
    ...(r.timing?.dead_air_events || []).map(d => ({ type: 'Timing', text: `Dead air ${d.duration_ms}ms at ${d.start_ms}ms`, severity: 'high' })),
    ...(r.compliance_findings || []).filter(f => f.result === 'fail').map(f => ({ type: 'Compliance', text: f.check + ': ' + f.detail?.slice(0,80), severity: 'medium' })),
  ].slice(0, 6)

  return (
    <div className="stagger">
      <Section title="Top Findings" empty={topFindings.length === 0}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {topFindings.map((f, i) => (
            <div key={i} className="card animate-slide-up" style={{ padding: '14px 18px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 4, background: f.severity === 'high' ? '#fee2e2' : '#fff7ed', color: f.severity === 'high' ? '#dc2626' : '#ea580c', flexShrink: 0 }}>{f.type}</span>
              <span style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.5 }}>{f.text}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Audio Quality">
        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 16 }}>
            {[
              ['Duration', `${((r.audio_quality?.duration_ms||0)/1000).toFixed(0)}s`],
              ['Sample Rate', `${r.audio_quality?.sample_rate_hz || '—'}Hz`],
              ['SNR', `${r.audio_quality?.snr_db || '—'}dB`],
              ['Noise Level', r.audio_quality?.background_noise_level || '—'],
              ['Silence', `${((r.audio_quality?.silence_ratio||0)*100).toFixed(0)}%`],
              ['Channels', r.audio_quality?.channels],
            ].map(([k,v]) => (
              <div key={k} style={{ padding: '12px 14px', background: '#faf9f7', borderRadius: 10 }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>{k}</div>
                <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--ink)' }}>{String(v ?? '—')}</div>
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  )
}

/* ── Entities ── */
function EntitiesTab({ r }) {
  return (
    <div>
      <div className="card" style={{ overflow: 'hidden' }}>
        <table className="vp-table">
          <thead>
            <tr><th>Type</th><th>Expected / Extracted</th><th>Agent Said</th><th>Caller Said</th><th>Logged</th><th>Result</th></tr>
          </thead>
          <tbody>
            {(r.entity_checks || []).map((f, i) => (
              <tr key={i} style={{ background: f.result !== 'correct' ? '#fff8f8' : undefined }}>
                <td style={{ fontWeight: 500 }}>{f.entity_type}</td>
                <td>{f.truth_value}</td>
                <td style={{ color: f.result === 'wrong' ? '#dc2626' : undefined }}>{f.agent_said || '—'}</td>
                <td>{f.caller_said || '—'}</td>
                <td>{f.agent_logged || '—'}</td>
                <td><ResultBadge r={f.result} /></td>
              </tr>
            ))}
            {!(r.entity_checks?.length) && (
              <tr><td colSpan={6} style={{ textAlign:'center', color:'var(--muted)', padding:24 }}>
                No entities extracted — upload with a truth sheet to verify specific amounts
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ── Flow ── */
function FlowTab({ r, jobId }) {
  const gaps = (r.timing?.all_gaps || []).map((g, i) => ({
    name: `T${i+1}`, gap: g.gap_ms, cat: g.category,
  }))

  const gapColor = (cat) => ({ fast: '#16a34a', normal: '#0ea5e9', slow: '#f97316', dead_air: '#dc2626' }[cat] || '#94a3b8')

  const hasContent = gaps.length > 0 ||
    (r.timing?.dead_air_events?.length > 0) ||
    (r.timing?.slow_reply_events?.length > 0) ||
    (r.timing?.cutoff_events?.length > 0) ||
    (r.interruptions?.length > 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Summary stats always shown */}
      <div className="card" style={{ padding: 20 }}>
        <h4 style={{ fontSize:12, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom:16 }}>
          Flow Summary
        </h4>
        <div style={{ display:'flex', gap:12, flexWrap:'wrap' }}>
          {[
            ['Median gap',   r.timing?.median_response_gap_ms != null ? `${r.timing.median_response_gap_ms}ms` : '—'],
            ['P95 gap',      r.timing?.p95_response_gap_ms    != null ? `${r.timing.p95_response_gap_ms}ms`    : '—'],
            ['Max gap',      r.timing?.max_response_gap_ms    != null ? `${r.timing.max_response_gap_ms}ms`    : '—'],
            ['Trend',        r.timing?.gap_trend || '—'],
            ['Dead air',     `${(r.timing?.dead_air_events || []).length} event(s)`],
            ['Slow replies', `${(r.timing?.slow_reply_events || []).length} event(s)`],
            ['Cut-offs',     `${(r.timing?.cutoff_events || []).length} event(s)`],
            ['Interruptions',`${(r.interruptions || []).length} event(s)`],
          ].map(([k,v]) => (
            <div key={k} style={{ padding:'10px 16px', background:'#faf9f7', borderRadius:8, minWidth:120 }}>
              <div style={{ fontSize:10, color:'var(--muted)', fontWeight:600, textTransform:'uppercase', marginBottom:3 }}>{k}</div>
              <div style={{ fontSize:14, fontWeight:600, color:'var(--ink)' }}>{v}</div>
            </div>
          ))}
        </div>
      </div>
      {gaps.length > 0 && (
        <div className="card" style={{ padding: 24 }}>
          <h4 style={{ fontSize: 12, fontWeight: 600, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom: 16 }}>Response Gaps (ms)</h4>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={gaps} barCategoryGap="30%">
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => [`${v}ms`]} />
              <Bar dataKey="gap" radius={[4,4,0,0]}>
                {gaps.map((g, i) => <Cell key={i} fill={gapColor(g.cat)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div style={{ display: 'flex', gap: 16, marginTop: 12 }}>
            {[['Median', r.timing?.median_response_gap_ms], ['P95', r.timing?.p95_response_gap_ms], ['Trend', r.timing?.gap_trend]].map(([k,v]) => (
              <div key={k} style={{ padding: '8px 14px', background: '#faf9f7', borderRadius: 8 }}>
                <div style={{ fontSize: 10, color:'var(--muted)', fontWeight: 600, textTransform:'uppercase' }}>{k}</div>
                <div style={{ fontSize: 14, fontWeight: 500, color:'var(--ink)' }}>{v != null ? String(v) : '—'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(r.timing?.dead_air_events?.length > 0) && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: 13 }}>Dead Air Events</div>
          <table className="vp-table">
            <thead><tr><th>Start</th><th>End</th><th>Duration</th><th>After</th></tr></thead>
            <tbody>
              {r.timing.dead_air_events.map((d, i) => (
                <tr key={i}>
                  <td>{d.start_ms}ms</td>
                  <td>{d.end_ms}ms</td>
                  <td style={{ color:'#dc2626', fontWeight:600 }}>{d.duration_ms}ms</td>
                  <td>{d.after_speaker}</td>
                  <td>{jobId && <AudioClipPlayer jobId={jobId} findingId={`dead_air_${i}`} timestampMs={d.start_ms} compact />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(r.interruptions?.length > 0) && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: 13 }}>Interruptions</div>
          <table className="vp-table">
            <thead><tr><th>At</th><th>Caller Said</th><th>Type</th><th>Agent Response</th><th>Latency</th></tr></thead>
            <tbody>
              {r.interruptions.map((iv, i) => (
                <tr key={i} style={{ background: iv.agent_response === 'missed' ? '#fff8f8' : undefined }}>
                  <td>
                    {iv.start_ms}ms
                    {jobId && iv.classification === 'real' && <AudioClipPlayer jobId={jobId} findingId={`interrupt_${i}`} timestampMs={iv.start_ms} compact />}
                  </td>
                  <td style={{ maxWidth: 200 }}>{iv.caller_text || '—'}</td>
                  <td><span className={`badge badge-${iv.classification === 'backchannel' ? 'neutral' : iv.classification === 'uncertain' ? 'warn' : 'block'}`}>{iv.classification}</span></td>
                  <td><span className={`badge badge-${iv.agent_response === 'stopped' || iv.agent_response === 'correct_continue' ? 'pass' : 'block'}`}>{iv.agent_response}</span></td>
                  <td>{iv.stop_latency_ms != null ? `${iv.stop_latency_ms}ms` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ── Inline audio player ── */
function AudioClipPlayer({ jobId, findingId, timestampMs, compact = false }) {
  // compact=true: tiny inline play button for table rows (dead air, interruptions)
  const [state, setState] = useState('idle')   // idle | loading | playing | paused | error
  const [errMsg, setErrMsg] = useState('')
  const audioRef = useRef(null)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

  const toggle = useCallback(async () => {
    if (state === 'idle' || state === 'error') {
      setState('loading')
      setErrMsg('')
      try {
        const url = `${API}/report/${jobId}/clip/${findingId}`
        // Skip HEAD pre-check — backend only supports GET, HEAD returns 405
        // Let the Audio element handle errors directly via its error event
        const el = new Audio(url)
        audioRef.current = el
        el.addEventListener('loadedmetadata', () => setDuration(el.duration))
        el.addEventListener('timeupdate', () => setProgress(el.currentTime / (el.duration || 1)))
        el.addEventListener('ended', () => { setState('idle'); setProgress(0) })
        el.addEventListener('error', (e) => {
          setErrMsg('audio error')
          setState('error')
        })
        await el.play()
        setState('playing')
      } catch(e) {
        setErrMsg(e.message?.slice(0,30) || 'error')
        setState('error')
      }
    } else if (state === 'playing') {
      audioRef.current?.pause()
      setState('paused')
    } else if (state === 'paused') {
      audioRef.current?.play()
      setState('playing')
    }
  }, [state, jobId, findingId])

  const fmt = (s) => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`

  // Compact mode: just a small icon button for table rows
  if (compact) {
    return (
      <button onClick={toggle}
        title={state === 'error' ? 'Error — click to retry' : `Play clip at ${(timestampMs/1000).toFixed(1)}s`}
        style={{ marginLeft:6, width:20, height:20, borderRadius:'50%', border:'none', cursor:'pointer',
          background: state==='error' ? '#fee2e2' : state==='playing' ? '#7c3aed' : '#ede9fe',
          display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
        {state === 'loading'
          ? <div style={{ width:6,height:6,border:'1.5px solid #7c3aed',borderTopColor:'transparent',borderRadius:'50%',animation:'spin 1s linear infinite' }} />
          : state === 'error'
          ? <svg width="8" height="8" viewBox="0 0 8 8"><path d="M1 1l6 6M7 1L1 7" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round"/></svg>
          : state === 'playing'
          ? <svg width="6" height="8" viewBox="0 0 6 8" fill="#fff"><rect x="0" y="0" width="2" height="8" rx=".5"/><rect x="4" y="0" width="2" height="8" rx=".5"/></svg>
          : <svg width="6" height="8" viewBox="0 0 6 8" fill="#7c3aed"><path d="M0 0l6 4-6 4z"/></svg>
        }
      </button>
    )
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, padding: '8px 12px', background: '#faf5ff', borderRadius: 8, border: '1px solid #e9d5ff' }}>
      {/* Play/Pause button */}
      <button
        onClick={toggle}
        style={{ width: 28, height: 28, borderRadius: '50%', border: 'none', cursor: 'pointer', background: state==='error'?'#fee2e2':'#7c3aed', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, transition:'background .2s' }}
        title={state==='error' ? `Error: ${errMsg} — click to retry` : 'Play clip'}>
        {state === 'loading'
          ? <div style={{ width:10,height:10,border:'2px solid rgba(255,255,255,.3)',borderTopColor:'#fff',borderRadius:'50%',animation:'spin 1s linear infinite' }} />
          : state === 'error'
          ? <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 2l6 6M8 2l-6 6" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round"/></svg>
          : state === 'playing'
          ? <svg width="8" height="10" viewBox="0 0 8 10" fill="white"><rect x="0" y="0" width="3" height="10" rx="1"/><rect x="5" y="0" width="3" height="10" rx="1"/></svg>
          : <svg width="8" height="10" viewBox="0 0 8 10" fill="white"><path d="M0 0l8 5-8 5z"/></svg>
        }
      </button>

      {/* Waveform progress bar */}
      <div style={{ flex:1, height:4, background:'#e9d5ff', borderRadius:2, overflow:'hidden', cursor:'pointer' }}
        onClick={e => {
          if (!audioRef.current) return
          const rect = e.currentTarget.getBoundingClientRect()
          audioRef.current.currentTime = ((e.clientX - rect.left) / rect.width) * audioRef.current.duration
        }}>
        <motion.div
          style={{ height:'100%', background:'#7c3aed', borderRadius:2, width: `${progress*100}%` }}
          transition={{ duration:.1 }}
        />
      </div>

      {/* Timestamp / error */}
      <div style={{ fontSize:11, color:'#7c3aed', fontWeight:500, flexShrink:0, fontVariantNumeric:'tabular-nums' }}>
        {state === 'error'
          ? <span style={{ fontSize:10, color:'#dc2626' }} title="Click ↺ to retry">
              {errMsg || 'error'} · retry ↺
            </span>
          : state === 'loading'
          ? <span style={{ color:'var(--muted)', fontSize:10 }}>loading…</span>
          : state === 'idle'
          ? <span style={{ color:'var(--muted)', fontSize:10 }}>{(timestampMs/1000).toFixed(1)}s</span>
          : <span>{fmt(audioRef.current?.currentTime||0)} / {fmt(duration)}</span>
        }
      </div>
    </div>
  )
}

/* ── Logic category metadata ── */
const LOGIC_META = {
  repeated_question:         { label: 'Repeated Question',          color: '#f97316', bg: '#fff7ed', icon: '🔁', severity: 'medium' },
  ignored_information:       { label: 'Ignored Information',        color: '#dc2626', bg: '#fff1f2', icon: '🚫', severity: 'high'   },
  contradiction:             { label: 'Contradiction',              color: '#dc2626', bg: '#fff1f2', icon: '⚡', severity: 'high'   },
  lost_context:              { label: 'Lost Context',               color: '#f97316', bg: '#fff7ed', icon: '📭', severity: 'medium' },
  stuck_loop:                { label: 'Stuck Loop',                 color: '#dc2626', bg: '#fff1f2', icon: '🔄', severity: 'high'   },
  wrong_next_step:           { label: 'Wrong Next Step',            color: '#dc2626', bg: '#fff1f2', icon: '↩️', severity: 'high'   },
  objection_handling_failure:{ label: 'Objection Handling Failure', color: '#f97316', bg: '#fff7ed', icon: '🛑', severity: 'medium' },
  premature_end:             { label: 'Premature End',              color: '#dc2626', bg: '#fff1f2', icon: '🔚', severity: 'high'   },
  invented_information:      { label: 'Invented Information',       color: '#7c3aed', bg: '#f5f3ff', icon: '⚠️', severity: 'critical'},
  skipped_required_step:     { label: 'Skipped Required Step',      color: '#dc2626', bg: '#fff1f2', icon: '⏭️', severity: 'high'   },
}

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 }

/* ── Logic ── */
function LogicTab({ r, jobId }) {
  const findings = (r.logic_findings || [])
  const sorted   = [...findings].sort((a, b) => {
    const ma = LOGIC_META[a.category]
    const mb = LOGIC_META[b.category]
    return (SEVERITY_ORDER[ma?.severity] ?? 9) - (SEVERITY_ORDER[mb?.severity] ?? 9)
  })

  const highCount = sorted.filter(f => {
    const s = LOGIC_META[f.category]?.severity
    return s === 'critical' || s === 'high'
  }).length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      {/* Summary bar */}
      {sorted.length > 0 && (
        <div style={{ display:'flex', gap:10, alignItems:'center', padding:'10px 16px',
          background: highCount > 0 ? '#fff1f2' : '#f0fdf4',
          border: `1px solid ${highCount > 0 ? '#fecdd3' : '#bbf7d0'}`,
          borderRadius: 10, flexWrap:'wrap' }}>
          <span style={{ fontSize:13, fontWeight:600, color: highCount > 0 ? '#dc2626' : '#16a34a' }}>
            {sorted.length} finding{sorted.length !== 1 ? 's' : ''}
          </span>
          {highCount > 0 && (
            <span style={{ fontSize:12, color:'#dc2626' }}>
              {highCount} high/critical
            </span>
          )}
          <div style={{ flex:1 }} />
          {Object.entries(
            sorted.reduce((acc, f) => {
              const cat = f.category; acc[cat] = (acc[cat]||0)+1; return acc
            }, {})
          ).map(([cat, cnt]) => {
            const m = LOGIC_META[cat]
            return (
              <span key={cat} style={{ fontSize:11, padding:'2px 8px', borderRadius:12,
                background: m?.bg || '#f3e8ff', color: m?.color || '#7c3aed', fontWeight:600 }}>
                {m?.icon} {m?.label || cat} {cnt > 1 ? `×${cnt}` : ''}
              </span>
            )
          })}
        </div>
      )}

      {/* Individual findings */}
      {sorted.map((f, i) => {
        const meta = LOGIC_META[f.category] || { label: f.category, color:'#7c3aed', bg:'#f3e8ff', icon:'•', severity:'medium' }
        const origIdx = findings.indexOf(f)
        const confidence = f.run_count >= 3 ? 'high' : f.run_count === 2 ? 'medium' : 'low'
        const confColor  = { high:'#16a34a', medium:'#f97316', low:'#dc2626' }[confidence]
        const fmt_ms = ms => ms >= 60000
          ? `${Math.floor(ms/60000)}m ${Math.floor((ms%60000)/1000)}s`
          : `${(ms/1000).toFixed(1)}s`

        return (
          <motion.div key={i} initial={{ opacity:0, y:6 }} animate={{ opacity:1, y:0 }}
            transition={{ delay: i * .04 }} className="card"
            style={{ padding:0, border:`1px solid ${meta.color}22`, overflow:'hidden' }}>

            {/* Coloured header band */}
            <div style={{ background: meta.bg, borderBottom:`1px solid ${meta.color}22`,
              padding:'12px 18px', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:8 }}>
              <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
                <span style={{ fontSize:15 }}>{meta.icon}</span>
                <span style={{ fontSize:13, fontWeight:700, color: meta.color }}>{meta.label}</span>
                {/* Severity pill */}
                <span style={{ fontSize:10, fontWeight:700, padding:'2px 7px', borderRadius:10,
                  background: meta.color, color:'#fff', letterSpacing:'.04em', textTransform:'uppercase' }}>
                  {meta.severity}
                </span>
                {/* Verification badge */}
                {f.verified
                  ? <span className="badge badge-pass" style={{ fontSize:10 }}>✓ VERIFIED</span>
                  : <span className="badge badge-warn" style={{ fontSize:10 }}>UNVERIFIED</span>
                }
              </div>
              <div style={{ display:'flex', gap:10, alignItems:'center' }}>
                {/* Confidence */}
                <span style={{ fontSize:11, color: confColor, fontWeight:600 }}>
                  Confidence: {confidence} ({f.run_count}/3 runs)
                </span>
                {/* Timestamp */}
                {f.timestamp_ms > 0 && (
                  <span style={{ fontSize:11, color:'var(--muted)',
                    background:'#fff', border:'1px solid var(--border)',
                    padding:'2px 8px', borderRadius:6, fontVariantNumeric:'tabular-nums' }}>
                    ⏱ {fmt_ms(f.timestamp_ms)}
                  </span>
                )}
              </div>
            </div>

            {/* Body */}
            <div style={{ padding:'14px 18px', display:'flex', flexDirection:'column', gap:10 }}>

              {/* Description */}
              <p style={{ fontSize:13, color:'var(--ink)', lineHeight:1.65, margin:0 }}>
                {f.description}
              </p>

              {/* Evidence quote */}
              {f.quote && (
                <div style={{ background:'#fafafa', border:'1px solid var(--border)',
                  borderRadius:8, padding:'10px 14px' }}>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--muted)',
                    textTransform:'uppercase', letterSpacing:'.06em', marginBottom:4 }}>
                    Evidence from transcript
                  </div>
                  <p style={{ fontSize:12, color:'#374151', fontStyle:'italic',
                    lineHeight:1.6, margin:0, fontFamily:'monospace' }}>
                    "{f.quote}"
                  </p>
                </div>
              )}

              {/* Audio clip */}
              {f.timestamp_ms > 0 && jobId && (
                <AudioClipPlayer
                  jobId={jobId}
                  findingId={`logic_${origIdx}`}
                  timestampMs={f.timestamp_ms}
                />
              )}
            </div>
          </motion.div>
        )
      })}

      {!sorted.length && (
        <div className="card" style={{ padding:40, textAlign:'center' }}>
          <div style={{ fontSize:32, marginBottom:8 }}>✅</div>
          <div style={{ fontSize:14, fontWeight:600, color:'var(--ink)' }}>No logic findings</div>
          <div style={{ fontSize:12, color:'var(--muted)', marginTop:4 }}>
            Conversation flow was correct across all 3 analysis runs
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Compliance ── */
function ComplianceTab({ r }) {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <table className="vp-table">
        <thead><tr><th>Check</th><th>Result</th><th>Detail</th></tr></thead>
        <tbody>
          {(r.compliance_findings || []).map((f, i) => (
            <tr key={i} style={{ background: f.result === 'fail' ? '#fff8f8' : undefined }}>
              <td style={{ fontWeight: 500 }}>{f.check}</td>
              <td><ResultBadge r={f.result} /></td>
              <td style={{ fontSize: 12, color: 'var(--muted)', maxWidth: 380 }}>{f.detail}</td>
            </tr>
          ))}
          {!(r.compliance_findings?.length) && <tr><td colSpan={3} style={{ textAlign:'center', color:'var(--muted)', padding:24 }}>No compliance checks</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

/* ── Sound ── */
function SoundTab({ r }) {
  const frag = r.fragility || {}
  const pron = r.speech_quality || {}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Fragility */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: 13 }}>
          Fragility Probe
          <span style={{ marginLeft: 10, fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>Versions: {(frag.versions_tested || []).join(' · ')}</span>
        </div>
        {frag.fragile_count > 0
          ? <table className="vp-table">
              <thead><tr><th>Entity</th><th>Correct</th>{(frag.versions_tested || []).map(v => <th key={v}>{v}</th>)}<th>Suggestion</th></tr></thead>
              <tbody>
                {(frag.entities || []).map((fe, i) => (
                  <tr key={i}>
                    <td>{fe.type}</td>
                    <td style={{ fontWeight: 600 }}>{fe.correct_value}</td>
                    {(frag.versions_tested || []).map(v => (
                      <td key={v} style={{ color: (fe.versions?.[v] !== fe.correct_value) ? '#dc2626' : '#16a34a', fontWeight: 500 }}>
                        {fe.versions?.[v] ?? '—'}
                      </td>
                    ))}
                    <td style={{ fontSize: 12, color: 'var(--muted)', maxWidth: 240 }}>{fe.suggestion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          : <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>No fragile entities — all values stable under noise and 8kHz phone quality.</div>
        }
      </div>

      {/* Pronunciation */}
      <div className="card" style={{ padding: 24 }}>
        <h4 style={{ fontSize: 12, fontWeight: 600, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom: 16 }}>Pronunciation & Speech Quality (Gemini)</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
          {[['Clarity', pron.overall_clarity], ['Pace', pron.speaking_pace], ['Numbers', pron.number_reading_style], ['Dates', pron.date_reading_style]].map(([k,v]) => (
            <div key={k} style={{ padding: '14px', background: '#faf9f7', borderRadius: 10, textAlign: 'center' }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4 }}>{k}</div>
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink)' }}>{v || '—'}</div>
            </div>
          ))}
        </div>
        {(pron.issues || []).length > 0
          ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {pron.issues.map((iss, i) => (
                <div key={i} style={{ display:'flex', gap:10, padding:'10px 14px', background:'#fff7ed', borderRadius:8 }}>
                  <span style={{ fontSize:10, fontWeight:700, color:'#ea580c', padding:'2px 8px', background:'#fed7aa', borderRadius:4, flexShrink:0 }}>{iss.type}</span>
                  <span style={{ fontSize:12, color:'var(--ink)' }}>{iss.description}</span>
                  {iss.timestamp && <span style={{ fontSize:11, color:'var(--muted)', marginLeft:'auto', flexShrink:0 }}>{iss.timestamp}</span>}
                </div>
              ))}
            </div>
          : <p style={{ fontSize: 13, color: 'var(--muted)' }}>No pronunciation issues flagged.</p>
        }
      </div>
    </div>
  )
}

/* ── Fix Hints ── */
function HintsTab({ r }) {
  const layerColor = { speech_output:'#f97316', hearing:'#0ea5e9', dialogue:'#7c3aed', compliance:'#16a34a', other:'#6b7280' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {(r.fix_hints || []).map((h, i) => (
        <motion.div key={i} initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }} transition={{ delay: i*.06 }}
          className="card" style={{ padding: 20, display:'flex', gap:14, alignItems:'flex-start' }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: '#faf9f7', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: layerColor[h.layer] || '#6b7280' }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:6, flexWrap:'wrap' }}>
              <span style={{ fontSize:11, fontWeight:700, textTransform:'uppercase', letterSpacing:'.05em', color: layerColor[h.layer] }}>{h.layer}</span>
              {h.verified
                ? <span className="badge badge-pass">Verified</span>
                : <span className="badge badge-neutral">Not yet verified — re-run after fix</span>
              }
            </div>
            <p style={{ fontSize:12, color:'var(--muted)', marginBottom:4 }}>{h.finding}</p>
            <p style={{ fontSize:13, color:'var(--ink)', fontWeight:500, lineHeight:1.5 }}>{h.hint}</p>
          </div>
        </motion.div>
      ))}
      {!(r.fix_hints?.length) && <Empty text="No fix hints generated" />}
    </div>
  )
}

/* ── Comparison ── */
function ComparisonTab({ r }) {
  const tj = r.text_judge_comparison || {}
  const vpScore = r.score?.total || 0
  const textScore = tj.text_only_score || 0
  const gap = vpScore - textScore
  const vpBlocks = vpScore < 80
  const textPasses = textScore >= 80
  const caughtAudioFault = vpBlocks && textPasses

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:20 }}>

      {/* Headline callout */}
      {caughtAudioFault && (
        <motion.div initial={{ opacity:0, y:8 }} animate={{ opacity:1, y:0 }}
          style={{ padding:'18px 20px', background:'#fef3c7', border:'1px solid #fcd34d', borderRadius:14, display:'flex', gap:14, alignItems:'center' }}>
          <div style={{ fontSize:22, flexShrink:0 }}>•</div>
          <div>
            <div style={{ fontSize:14, fontWeight:700, color:'#92400e', marginBottom:3 }}>
              Text judge would have passed this call. VoiceProof blocks it.
            </div>
            <div style={{ fontSize:12, color:'#78350f', lineHeight:1.6 }}>
              The transcript reads fine. The audio-layer faults — wrong entity values, dead air, missed interruptions — are invisible to any judge that only reads text.
              This is exactly what Agentic Evals cannot catch.
            </div>
          </div>
        </motion.div>
      )}

      {/* Two score cards */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
        <div style={{ borderRadius:16, overflow:'hidden', border:'1px solid var(--border)', background:'#f9f8f6' }}>
          <div style={{ padding:'16px 20px 12px', borderBottom:'1px solid var(--border)' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.08em', marginBottom:4 }}>Text-only judge</div>
            <div style={{ fontSize:11, color:'var(--muted)' }}>Reads transcript only — no audio info</div>
          </div>
          <div style={{ padding:'20px 20px 24px', textAlign:'center' }}>
            <div className="serif" style={{ fontSize:56, color: textScore>=80 ? '#16a34a' : '#dc2626', lineHeight:1 }}>{textScore}</div>
            <div style={{ fontSize:12, fontWeight:600, marginTop:8, color: textScore>=80 ? '#16a34a' : '#dc2626' }}>
              {textScore >= 80 ? 'PASS' : 'BLOCK'}
            </div>
          </div>
        </div>

        <div style={{ borderRadius:16, overflow:'hidden', border:'1px solid var(--border)', background: vpScore>=80 ? 'linear-gradient(135deg,#f0fdf4,#fff)' : 'linear-gradient(135deg,#fff5f5,#fff)' }}>
          <div style={{ padding:'16px 20px 12px', borderBottom:'1px solid var(--border)' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.08em', marginBottom:4 }}>VoiceProof</div>
            <div style={{ fontSize:11, color:'var(--muted)' }}>Audio-layer — timing, entities, sound</div>
          </div>
          <div style={{ padding:'20px 20px 24px', textAlign:'center' }}>
            <div className="serif" style={{ fontSize:56, color: vpScore>=80 ? '#16a34a' : '#dc2626', lineHeight:1 }}>{vpScore}</div>
            <div style={{ fontSize:12, fontWeight:600, marginTop:8, color: vpScore>=80 ? '#16a34a' : '#dc2626' }}>
              {vpScore >= 80 ? 'PASS' : 'BLOCK'}
            </div>
          </div>
        </div>
      </div>

      {/* What the text judge missed */}
      <div className="card" style={{ padding:20 }}>
        <div style={{ fontSize:11, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.06em', marginBottom:14 }}>
          Audio-layer faults text judges cannot detect
        </div>
        {[
          ['Wrong entity values', 'Agent said ₹4,150 — ground truth is ₹4,250. Transcript reads fine, amount is wrong.'],
          ['Dead air', 'Agent went silent for 4 seconds. Transcript has no silence markers.'],
          ['Missed interruption', 'Caller said "ruko, galat hai" — agent kept talking. Transcript shows both speaking.'],
          ['Fragile under noise', 'Amount heard correctly on clean audio, misheard at 8kHz. Only testable on audio.'],
          ['Pronunciation pace', 'Amount spoken too fast for a customer to catch. Invisible in text.'],
        ].map(([title, desc], i) => (
          <div key={i} style={{ padding:'10px 0', borderBottom:'1px solid #f0ede8', display:'flex', gap:12, alignItems:'flex-start' }}>
            <div style={{ width:6, height:6, borderRadius:'50%', background:'#f97316', marginTop:5, flexShrink:0 }} />
            <div>
              <div style={{ fontSize:12, fontWeight:600, color:'var(--ink)', marginBottom:2 }}>{title}</div>
              <div style={{ fontSize:11, color:'var(--muted)', lineHeight:1.5 }}>{desc}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Text judge issues */}
      {(tj.text_judge_issues || []).length > 0 && (
        <div className="card" style={{ padding:20 }}>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:10 }}>
            What the text judge found
          </div>
          {tj.text_judge_issues.map((iss, i) => (
            <div key={i} style={{ fontSize:12, padding:'7px 0', borderBottom:'1px solid #f0ede8', color:'var(--ink)' }}>• {iss}</div>
          ))}
        </div>
      )}

      {/* What was not checked */}
      <div className="card" style={{ padding:20 }}>
        <div style={{ fontSize:11, fontWeight:600, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:10 }}>What was not checked</div>
        {(r.what_was_not_checked || []).map((item, i) => (
          <div key={i} style={{ fontSize:12, padding:'6px 0', borderBottom:'1px solid #f0ede8', color:'var(--muted)' }}>• {item}</div>
        ))}
      </div>
    </div>
  )
}

/* ── Human Review ── */
function HumanReviewTab({ r, jobId }) {
  const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
      {(r.human_review || []).map((item, i) => (
        <div key={i} className="card" style={{ padding:20, display:'flex', gap:14, alignItems:'flex-start' }}>
          <div style={{ width:8, height:8, borderRadius:'50%', background:'#f97316', marginTop:5, flexShrink:0, animation:'pulseDot 2s ease infinite' }} />
          <div style={{ flex:1 }}>
            <div style={{ fontSize:11, fontWeight:700, color:'#ea580c', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:4 }}>{item.type}</div>
            <p style={{ fontSize:13, color:'var(--ink)', lineHeight:1.5 }}>{item.reason}</p>
            {item.timestamp_ms > 0 && (
              <a href={`${API_BASE}/report/${jobId}/clip/${item.type}_${i}`}
                style={{ display:'inline-block', marginTop:8, fontSize:11, fontWeight:500, color:'#7c3aed', textDecoration:'none' }}>
                ▶ Listen to clip →
              </a>
            )}
          </div>
        </div>
      ))}
      {!(r.human_review?.length) && <Empty text="No items flagged for human review" />}
    </div>
  )
}

function Empty({ text }) {
  return <div style={{ padding:'48px 24px', textAlign:'center', color:'var(--muted)', fontSize:14 }}>{text}</div>
}
