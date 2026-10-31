import { useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useSimResult } from '../hooks/useJob'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/* ── CSV download ── */
function downloadCSV(result) {
  const scenarios  = result.scenarios || []
  const sugg       = result.prompt_suggestions || {}
  const origPrompt = (result.agent_prompt || '').replace(/"/g, '""')
  const enhanced   = (sugg.enhanced_prompt || sugg.patch || '').replace(/"/g, '""')
  const rows = []
  rows.push(['Scenario','Type','Audio Score','Text Score','Verdict','Meaning','Flow','Sound','Reason','Finding 1','Finding 2','Finding 3','Audio-Only Fault'].join(','))
  scenarios.forEach(s => {
    const f = (s.top_findings||[]).map(x=>`[${x.type}] ${x.text}`.replace(/,/g,';'))
    rows.push([`"${s.label||''}"`,`"${s.scenario_type||''}"`,s.voiceproof_score??'',s.text_judge_score??'',`"${s.voiceproof_verdict||''}"`,s.meaning_score??'',s.flow_score??'',s.sound_score??'',`"${(s.reason||'').replace(/"/g,'""')}"`,`"${f[0]||''}"`,`"${f[1]||''}"`,`"${f[2]||''}"`,s.audio_caught_what_text_missed?'YES':'NO'].join(','))
  })
  rows.push('','ORIGINAL PROMPT',`"${origPrompt}"`,'','ENHANCED PROMPT',`"${enhanced}"`)
  const a = Object.assign(document.createElement('a'),{href:URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv'})),download:`simulation_${result.sim_id||'report'}.csv`})
  a.click()
}

const SCENARIO_META = {
  happy_path:      { label:'Happy path',      dot:'#16a34a' },
  first_objection: { label:'First objection', dot:'#f97316' },
  hard_no:         { label:'Hard no',          dot:'#dc2626' },
  curveball:       { label:'Curveball',        dot:'#7c3aed' },
  correction:      { label:'Correction',       dot:'#0ea5e9' },
}
const FINDING_COLORS = { logic:'#dc2626', timing:'#f97316', entity:'#7c3aed', sound:'#0ea5e9' }

/* Alternating section backgrounds — 2-color scheme */
const SECTION_BG = [
  { bg:'#f5f0ff', stripe:'linear-gradient(160deg,#ede9fe 0%,#f5f0ff 40%,#fff 100%)', accent:'#7c3aed' },  // purple
  { bg:'#fff8f0', stripe:'linear-gradient(160deg,#ffedd5 0%,#fff8f0 40%,#fff 100%)', accent:'#f97316' },  // orange
]

const up = (d=0) => ({
  hidden:  { opacity:0, y:52 },
  visible: { opacity:1, y:0, transition:{ duration:0.7, delay:d, ease:[0.22,1,0.36,1] } },
})

export default function SimResultPage() {
  const { simId } = useParams()
  const navigate  = useNavigate()
  const { data:result, isLoading } = useSimResult(simId, true)

  if (isLoading || !result) return (
    <div style={{ display:'flex', justifyContent:'center', alignItems:'center', height:'80vh', flexDirection:'column', gap:16 }}>
      <motion.div animate={{ rotate:360 }} transition={{ repeat:Infinity, duration:1.1, ease:'linear' }}
        style={{ width:32, height:32, borderRadius:'50%', border:'3px solid #ede9fe', borderTopColor:'#7c3aed' }}/>
      <span style={{ fontSize:13, color:'var(--muted)' }}>Loading results…</span>
    </div>
  )

  const agg       = result.aggregate || {}
  const scenarios = result.scenarios || []
  const sugg      = result.prompt_suggestions
  const allPass   = agg.passed_voiceproof === agg.completed && agg.completed > 0

  return (
    <div style={{ background:'#faf9f7' }}>

      {/* ══════════ HERO ══════════ */}
      <div style={{ background:'#fff', borderBottom:'1px solid #f0ede8', padding:'64px 8vw 56px' }}>
        <div style={{ maxWidth:1100, margin:'0 auto', display:'grid', gridTemplateColumns:'1fr 1fr', gap:'5vw', alignItems:'center' }}>

          {/* LEFT */}
          <motion.div variants={up(0)} initial="hidden" whileInView="visible" viewport={{ once:true }}>
            <button onClick={() => navigate('/simulate')}
              style={{ fontSize:12, color:'#9ca3af', background:'none', border:'none', cursor:'pointer', padding:0, marginBottom:18, display:'flex', alignItems:'center', gap:5 }}>
              ← New simulation
            </button>
            <div style={{ fontSize:11, fontWeight:700, color:'#7c3aed', textTransform:'uppercase', letterSpacing:'.1em', marginBottom:12 }}>
              {result.domain?.replace(/_/g,' ')} · {agg.total_scenarios} scenario{agg.total_scenarios!==1?'s':''}
            </div>
            <h1 className="serif" style={{ fontSize:'clamp(32px,4.5vw,56px)', lineHeight:1.08, letterSpacing:'-.02em', color:'#111', marginBottom:18 }}>
              {allPass ? 'Your agent passed every scenario.' : `${agg.passed_voiceproof} of ${agg.completed} scenarios passed.`}
            </h1>
            <p style={{ fontSize:14, color:'#6b7280', lineHeight:1.7, maxWidth:440, marginBottom:36 }}>
              {agg.audio_faults_text_missed > 0
                ? `${agg.audio_faults_text_missed} scenario${agg.audio_faults_text_missed>1?'s':''} passed the text-only judge but failed audio analysis.`
                : 'Scroll through each scenario — scores, findings and playable audio for every test call.'}
            </p>
            <div style={{ display:'flex', gap:28, flexWrap:'wrap' }}>
              {[
                { l:'Avg audio score',   v: agg.avg_voiceproof_score ?? '—' },
                { l:'Avg text score',    v: agg.avg_text_judge_score  ?? '—' },
                { l:'Scenarios',         v: agg.total_scenarios ?? 0 },
                { l:'Audio-only faults', v: agg.audio_faults_text_missed ?? 0 },
              ].map(({ l, v }) => (
                <div key={l} style={{ borderLeft:'2px solid #e5e7eb', paddingLeft:16 }}>
                  <div className="serif" style={{ fontSize:30, color:'#111', lineHeight:1 }}>{v}</div>
                  <div style={{ fontSize:11, color:'#9ca3af', marginTop:3 }}>{l}</div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* RIGHT — scenario overview card */}
          <motion.div
            initial={{ opacity:0, y:32 }} animate={{ opacity:1, y:0 }}
            transition={{ duration:0.7, delay:0.18, ease:[0.22,1,0.36,1] }}>
            <div style={{ background:'#faf9f7', borderRadius:18, border:'1px solid #f0ede8', overflow:'hidden' }}>
              {/* Card header */}
              <div style={{ padding:'16px 20px', borderBottom:'1px solid #f0ede8', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                <span style={{ fontSize:12, fontWeight:700, color:'#111' }}>Scenario overview</span>
                <span style={{ fontSize:11, color:'#9ca3af' }}>{scenarios.length} tests run</span>
              </div>
              {/* Scenario rows */}
              <div style={{ padding:'8px 0' }}>
                {scenarios.map((s, i) => {
                  const meta   = SCENARIO_META[s.scenario_type] || { label: s.label, dot:'#7c3aed' }
                  const pass   = (s.voiceproof_score ?? 0) >= 80
                  const score  = s.voiceproof_score ?? null
                  const accent = SECTION_BG[i % 2].accent
                  return (
                    <div key={i} style={{ display:'flex', alignItems:'center', gap:12,
                      padding:'10px 20px', borderBottom: i < scenarios.length-1 ? '1px solid #f0ede8' : 'none' }}>
                      <div style={{ width:8, height:8, borderRadius:'50%', background:meta.dot, flexShrink:0 }}/>
                      <span style={{ fontSize:13, fontWeight:500, color:'#111', flex:1 }}>{meta.label}</span>
                      {score !== null ? (
                        <>
                          {/* Mini score bar */}
                          <div style={{ width:80, height:4, background:'#e8e4de', borderRadius:2, overflow:'hidden' }}>
                            <motion.div
                              initial={{ width:0 }}
                              animate={{ width:`${score}%` }}
                              transition={{ duration:0.8, delay:0.3 + i*0.08, ease:'easeOut' }}
                              style={{ height:'100%', background:`linear-gradient(90deg,${accent},#f97316)`, borderRadius:2 }}/>
                          </div>
                          <span style={{ fontSize:13, fontWeight:700, color: pass?'#16a34a':'#dc2626', minWidth:28, textAlign:'right' }}>
                            {score}
                          </span>
                          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:10,
                            background: pass?'#dcfce7':'#fee2e2', color: pass?'#16a34a':'#dc2626' }}>
                            {pass ? 'PASS' : 'BLOCK'}
                          </span>
                        </>
                      ) : (
                        <span style={{ fontSize:11, color:'#f97316' }}>incomplete</span>
                      )}
                    </div>
                  )
                })}
              </div>
              {/* Footer */}
              <div style={{ padding:'12px 20px', background:'#f0ede8', display:'flex', alignItems:'center', gap:8 }}>
                <motion.div animate={{ y:[0,4,0] }} transition={{ repeat:Infinity, duration:1.8 }}
                  style={{ fontSize:13, color:'#9ca3af' }}>↓</motion.div>
                <span style={{ fontSize:11, color:'#9ca3af' }}>Scroll to see each scenario in detail</span>
              </div>
            </div>
          </motion.div>

        </div>
      </div>

      {/* ══════════ SCENARIO SECTIONS ══════════ */}
      {scenarios.map((s, i) => {
        const meta    = SCENARIO_META[s.scenario_type] || { label:s.label, dot:'#7c3aed' }
        const theme   = SECTION_BG[i % 2]
        const hasScore = s.voiceproof_score != null && s.voiceproof_score !== undefined
        const vpPass  = hasScore && s.voiceproof_score >= 80
        const gap     = hasScore ? (s.voiceproof_score - (s.text_judge_score ?? 0)) : null

        return (
          <div key={s.scenario_type||i} style={{
            background: theme.stripe,
            borderTop: '1px solid rgba(0,0,0,0.04)',
            padding: '72px 8vw',
            position: 'relative',
            overflow: 'hidden',
          }}>
            {/* Big ghost number */}
            <div aria-hidden style={{
              position:'absolute', right:'4vw', top:'50%', transform:'translateY(-50%)',
              fontSize:'28vw', fontFamily:'"DM Serif Display",serif', fontWeight:400,
              color:'rgba(0,0,0,0.035)', lineHeight:1, pointerEvents:'none', userSelect:'none',
            }}>{i+1}</div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'5vw',
              maxWidth:1100, margin:'0 auto', alignItems:'center', position:'relative', zIndex:1 }}>

              {/* LEFT */}
              <motion.div variants={up(0)} initial="hidden" whileInView="visible" viewport={{ once:true, margin:'-60px' }}>
                <div style={{ fontSize:10, fontWeight:700, color:theme.accent,
                  textTransform:'uppercase', letterSpacing:'.1em', marginBottom:10 }}>
                  Scenario {i+1} of {scenarios.length}
                </div>
                <h2 className="serif" style={{ fontSize:'clamp(30px,3.8vw,50px)', lineHeight:1.08,
                  letterSpacing:'-.02em', color:'#111', marginBottom:14 }}>
                  {meta.label}
                </h2>
                <p style={{ fontSize:14, color:'#6b7280', lineHeight:1.7, marginBottom:24, maxWidth:360 }}>
                  {s.description}
                </p>
                {!hasScore ? (
                  <div style={{ padding:'12px 16px', background:'#fef3c7', borderRadius:10,
                    border:'1px solid #fcd34d', fontSize:12, color:'#92400e', marginBottom:20 }}>
                    ⚠ Analysis incomplete for this scenario — re-run the simulation to retry.
                  </div>
                ) : (
                  <div style={{ display:'flex', alignItems:'center', gap:16, marginBottom:20 }}>
                    <div style={{ display:'flex', alignItems:'baseline', gap:5 }}>
                      <span className="serif" style={{ fontSize:54, color:vpPass?'#16a34a':'#dc2626', lineHeight:1 }}>
                        {s.voiceproof_score}
                      </span>
                      <span style={{ fontSize:13, color:'#9ca3af' }}>/100</span>
                    </div>
                    <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                      <span style={{ fontSize:11, fontWeight:700, padding:'4px 12px', borderRadius:20,
                        background:vpPass?'#dcfce7':'#fee2e2', color:vpPass?'#16a34a':'#dc2626' }}>
                        {vpPass?'PASS':'BLOCK'}
                      </span>
                      {gap !== null && gap !== 0 && (
                        <span style={{ fontSize:10, color:'#9ca3af', textAlign:'center' }}>{gap>0?'+':''}{gap} vs text</span>
                      )}
                    </div>
                  </div>
                )}
                {s.reason && (
                  <p style={{ fontSize:13, color:'#6b7280', fontStyle:'italic',
                    borderLeft:`3px solid ${theme.accent}`, paddingLeft:14, lineHeight:1.6 }}>
                    "{s.reason}"
                  </p>
                )}
              </motion.div>

              {/* RIGHT — floating card */}
              <motion.div
                initial={{ opacity:0, y:40 }} whileInView={{ opacity:1, y:0 }}
                viewport={{ once:true, margin:'-60px' }}
                transition={{ duration:0.7, delay:0.12, ease:[0.22,1,0.36,1] }}>
                <div style={{ background:'#fff', borderRadius:20,
                  boxShadow:'0 16px 48px rgba(0,0,0,0.09)', overflow:'hidden',
                  border:'1px solid rgba(0,0,0,0.05)' }}>
                  {/* Accent top line */}
                  <div style={{ height:3, background:`linear-gradient(90deg,${theme.accent},${i%2===0?'#f97316':'#7c3aed'})` }}/>
                  <div style={{ padding:'18px 20px' }}>
                    {/* Header */}
                    <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:16 }}>
                      <div style={{ width:8, height:8, borderRadius:'50%', background:meta.dot }}/>
                      <span style={{ fontSize:12, fontWeight:600, color:'#111' }}>{meta.label}</span>
                      {s.audio_caught_what_text_missed && (
                        <span style={{ fontSize:9, fontWeight:700, padding:'2px 7px',
                          background:'#fef3c7', color:'#92400e', borderRadius:10 }}>⚡ audio-only fault</span>
                      )}
                    </div>
                    {/* Score bars */}
                    <div style={{ display:'flex', flexDirection:'column', gap:10, marginBottom:16 }}>
                      {[
                        { label:'Meaning', val:s.meaning_score, color:'#7c3aed', w:'40%' },
                        { label:'Flow',    val:s.flow_score,    color:'#f97316', w:'35%' },
                        { label:'Sound',   val:s.sound_score,   color:'#0ea5e9', w:'25%' },
                      ].map(({ label, val, color, w }) => (
                        <div key={label}>
                          <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, marginBottom:4 }}>
                            <span style={{ color:'#9ca3af' }}>{label} <span style={{ color:'#d1d5db' }}>×{w}</span></span>
                            <span style={{ fontWeight:700, color }}>{val??'—'}</span>
                          </div>
                          <div style={{ height:4, background:'#f3f4f6', borderRadius:2, overflow:'hidden' }}>
                            <motion.div initial={{ width:0 }}
                              whileInView={{ width:`${val??0}%` }} viewport={{ once:true }}
                              transition={{ duration:0.75, ease:'easeOut', delay:0.25 }}
                              style={{ height:'100%', background:color, borderRadius:2 }}/>
                          </div>
                        </div>
                      ))}
                    </div>
                    {/* Findings */}
                    {s.top_findings?.length > 0 && (
                      <div style={{ marginBottom:14 }}>
                        <div style={{ fontSize:10, fontWeight:700, color:'#9ca3af',
                          textTransform:'uppercase', letterSpacing:'.05em', marginBottom:6 }}>Findings</div>
                        <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                          {s.top_findings.map((f,fi) => {
                            const fc = FINDING_COLORS[f.type]||'#6b7280'
                            return (
                              <div key={fi} style={{ display:'flex', gap:7, padding:'6px 10px',
                                background:'#fafaf9', borderRadius:7, border:`1px solid ${fc}20` }}>
                                <span style={{ fontSize:8, fontWeight:700, padding:'2px 6px',
                                  background:`${fc}15`, color:fc, borderRadius:4,
                                  flexShrink:0, alignSelf:'flex-start', marginTop:1, textTransform:'uppercase' }}>{f.type}</span>
                                <span style={{ fontSize:11, color:'#374151', lineHeight:1.5 }}>{f.text}</span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                    <SimAudioPlayer simId={simId} scenarioType={s.scenario_type} accent={theme.accent} />
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        )
      })}

      {/* ══════════ ENHANCE PROMPT ══════════ */}
      <div style={{ background:'linear-gradient(160deg,#1e1030 0%,#0f0f0f 100%)',
        padding:'72px 8vw', position:'relative', overflow:'hidden', borderTop:'1px solid rgba(255,255,255,0.04)' }}>
        {/* Glows */}
        <div style={{ position:'absolute', top:'10%', left:'6%', width:480, height:480,
          background:'radial-gradient(circle,rgba(124,58,237,0.14) 0%,transparent 70%)', pointerEvents:'none' }}/>
        <div style={{ position:'absolute', bottom:'10%', right:'6%', width:380, height:380,
          background:'radial-gradient(circle,rgba(249,115,22,0.09) 0%,transparent 70%)', pointerEvents:'none' }}/>

        <div style={{ maxWidth:1100, margin:'0 auto', position:'relative', zIndex:1 }}>
          <motion.div variants={up(0)} initial="hidden" whileInView="visible" viewport={{ once:true, margin:'-60px' }}>
            <div style={{ fontSize:11, fontWeight:700, color:'#7c3aed',
              textTransform:'uppercase', letterSpacing:'.1em', marginBottom:14 }}>
              Prompt enhancement
            </div>
            <h2 className="serif" style={{ fontSize:'clamp(32px,4vw,54px)', color:'#fff',
              lineHeight:1.08, letterSpacing:'-.02em', marginBottom:14 }}>
              {sugg?.all_passed ? 'Your prompt is solid.' : `${sugg?.fixes?.length ?? 0} fix${(sugg?.fixes?.length??0)!==1?'es':''} applied.`}
            </h2>
            <p style={{ fontSize:14, color:'#9ca3af', lineHeight:1.7, maxWidth:500, marginBottom:40 }}>
              {sugg?.all_passed
                ? 'All scenarios passed — no changes needed.'
                : 'Only what failed was changed. The full improved prompt is below — copy and use directly.'}
            </p>
          </motion.div>

          {sugg?.all_passed ? (
            <motion.div variants={up(0.1)} initial="hidden" whileInView="visible" viewport={{ once:true }}
              style={{ display:'inline-flex', alignItems:'center', gap:10, padding:'14px 24px',
                background:'rgba(22,163,74,0.12)', borderRadius:12, border:'1px solid rgba(22,163,74,0.25)' }}>
              <span style={{ fontSize:18 }}>✅</span>
              <span style={{ fontSize:14, fontWeight:600, color:'#4ade80' }}>All scenarios passed</span>
            </motion.div>
          ) : (
            <EnhanceContent sugg={sugg} />
          )}

          {/* Download CSV */}
          <motion.div variants={up(0.2)} initial="hidden" whileInView="visible" viewport={{ once:true }}
            style={{ marginTop:40, paddingTop:32, borderTop:'1px solid rgba(255,255,255,0.07)',
              display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:12 }}>
            <div>
              <div style={{ fontSize:13, fontWeight:600, color:'#e5e7eb', marginBottom:3 }}>Download full report</div>
              <div style={{ fontSize:12, color:'#6b7280' }}>Scenario scores · findings · original prompt · enhanced prompt</div>
            </div>
            <div style={{ display:'flex', gap:10 }}>
              <button onClick={() => downloadCSV(result)}
                style={{ padding:'11px 22px', background:'rgba(255,255,255,0.08)',
                  border:'1px solid rgba(255,255,255,0.12)', color:'#e5e7eb',
                  borderRadius:9, fontSize:13, fontWeight:600, cursor:'pointer' }}>
                ↓ Download CSV
              </button>
              <button onClick={() => navigate('/simulate')}
                style={{ padding:'11px 22px', background:'linear-gradient(135deg,#7c3aed,#f97316)',
                  color:'#fff', border:'none', borderRadius:9, fontSize:13, fontWeight:600, cursor:'pointer' }}>
                Run new simulation →
              </button>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}

/* ── Enhance prompt content ── */
function EnhanceContent({ sugg }) {
  const [copied, setCopied] = useState(false)
  if (!sugg) return null
  const fixes          = sugg.fixes || []
  const enhancedPrompt = sugg.enhanced_prompt || sugg.patch || ''
  const copy = () => { navigator.clipboard.writeText(enhancedPrompt); setCopied(true); setTimeout(()=>setCopied(false),2200) }

  return (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:28, alignItems:'start' }}>
      {/* Left: what changed */}
      {fixes.length > 0 && (
        <div>
          <div style={{ fontSize:11, fontWeight:700, color:'#6b7280',
            textTransform:'uppercase', letterSpacing:'.06em', marginBottom:12 }}>
            What failed → What changed
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
            {fixes.map((f, i) => (
              <motion.div key={i} initial={{ opacity:0, x:-14 }} whileInView={{ opacity:1, x:0 }}
                viewport={{ once:true }} transition={{ delay:i*0.07, duration:0.5 }}
                style={{ padding:'12px 14px', background:'rgba(255,255,255,0.05)',
                  borderRadius:10, borderLeft:'3px solid #7c3aed' }}>
                <div style={{ fontSize:11, color:'#f97316', marginBottom:5, fontWeight:500 }}>
                  {f.scenario} ↗ {f.issue}
                </div>
                <div style={{ fontSize:12, color:'#e5e7eb', lineHeight:1.6 }}>
                  <span style={{ color:'#4ade80', fontWeight:600 }}>Changed: </span>{f.fix}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Right: full enhanced prompt */}
      {enhancedPrompt && (
        <motion.div initial={{ opacity:0, y:20 }} whileInView={{ opacity:1, y:0 }}
          viewport={{ once:true }} transition={{ duration:0.6, delay:0.15 }}>
          <div style={{ background:'#1a1a1a', borderRadius:14, overflow:'hidden', border:'1px solid #2a2a2a' }}>
            <div style={{ padding:'13px 16px', borderBottom:'1px solid #2a2a2a',
              display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <div>
                <div style={{ fontSize:12, fontWeight:600, color:'#e5e7eb' }}>Enhanced prompt</div>
                <div style={{ fontSize:11, color:'#6b7280', marginTop:1 }}>Full prompt with fixes merged in — copy & paste directly</div>
              </div>
              <motion.button onClick={copy} whileTap={{ scale:0.9 }}
                style={{ padding:'6px 16px', borderRadius:7, border:'none',
                  background: copied ? '#16a34a' : 'linear-gradient(135deg,#7c3aed,#f97316)',
                  color:'#fff', fontSize:11, fontWeight:700, cursor:'pointer' }}>
                {copied ? '✓ Copied' : 'Copy'}
              </motion.button>
            </div>
            <pre style={{ margin:0, padding:'16px', fontFamily:'"JetBrains Mono","Fira Code",monospace',
              fontSize:11, color:'#a78bfa', lineHeight:1.8, whiteSpace:'pre-wrap',
              wordBreak:'break-word', maxHeight:320, overflowY:'auto' }}>
              {enhancedPrompt}
            </pre>
          </div>
        </motion.div>
      )}
    </div>
  )
}

/* ── Audio player ── */
function SimAudioPlayer({ simId, scenarioType, accent='#7c3aed' }) {
  const [state, setState]       = useState('idle')
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const audioRef = useRef(null)
  const url = `${API}/simulate/${simId}/audio/${scenarioType}`

  const toggle = () => {
    if (state==='idle') {
      const el = new Audio(url)
      audioRef.current = el
      el.addEventListener('loadedmetadata', ()=>setDuration(el.duration))
      el.addEventListener('timeupdate',     ()=>setProgress(el.currentTime/(el.duration||1)))
      el.addEventListener('ended',          ()=>{setState('idle');setProgress(0)})
      el.addEventListener('error',          ()=>setState('error'))
      el.play().then(()=>setState('playing')).catch(()=>setState('error'))
    } else if (state==='playing') { audioRef.current?.pause(); setState('paused') }
    else if (state==='paused')    { audioRef.current?.play();  setState('playing') }
  }
  const seek = e => {
    if (!audioRef.current) return
    const r = e.currentTarget.getBoundingClientRect()
    audioRef.current.currentTime = ((e.clientX-r.left)/r.width)*audioRef.current.duration
  }
  const fmt = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`

  return (
    <div style={{ display:'flex', alignItems:'center', gap:9, padding:'9px 12px',
      background:'#f9f8f7', borderRadius:9, border:'1px solid #e8e4de' }}>
      <motion.button onClick={toggle} whileTap={{ scale:0.85 }} disabled={state==='error'}
        style={{ width:30, height:30, borderRadius:'50%', border:'none',
          cursor:state==='error'?'default':'pointer',
          background:state==='error'?'#fee2e2':`linear-gradient(135deg,${accent},#f97316)`,
          display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
        {state==='error' ? <span style={{ fontSize:10,color:'#dc2626' }}>!</span>
          : state==='playing'
          ? <svg width="7" height="9" viewBox="0 0 7 9" fill="white"><rect x="0" y="0" width="2.5" height="9" rx="1"/><rect x="4.5" y="0" width="2.5" height="9" rx="1"/></svg>
          : <svg width="7" height="9" viewBox="0 0 7 9" fill="white"><path d="M0 0l7 4.5-7 4.5z"/></svg>}
      </motion.button>
      <div style={{ flex:1, height:4, background:'#e8e4de', borderRadius:2, overflow:'hidden', cursor:'pointer' }} onClick={seek}>
        <motion.div animate={{ width:`${progress*100}%` }} transition={{ duration:0.1 }}
          style={{ height:'100%', background:`linear-gradient(90deg,${accent},#f97316)`, borderRadius:2 }}/>
      </div>
      <span style={{ fontSize:10, color:'var(--muted)', fontWeight:500, flexShrink:0,
        minWidth:56, textAlign:'right', fontVariantNumeric:'tabular-nums' }}>
        {state==='idle' ? 'Play call' : `${fmt(audioRef.current?.currentTime||0)} / ${fmt(duration)}`}
      </span>
    </div>
  )
}
