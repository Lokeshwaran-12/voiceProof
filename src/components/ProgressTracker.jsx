import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'

const STEPS = [
  { key: 'split_channels',    label: 'Audio agent analysis',    sub: 'Gemini identifies channels, dead air, turns' },
  { key: 'vad_and_turns',     label: 'Turn segmentation',       sub: 'Building speaker timeline' },
  { key: 'transcribe_agent',  label: 'Transcribing agent',      sub: 'Prisma STT — word-level timestamps' },
  { key: 'transcribe_caller', label: 'Transcribing caller',     sub: 'Prisma STT — caller channel' },
  { key: 'flow_analysis',     label: 'Flow analysis',           sub: 'Timing, interruptions, dead air' },
  { key: 'meaning_check',     label: 'Meaning check',           sub: 'Entities, logic judge, compliance' },
  { key: 'sound_check',       label: 'Sound check',             sub: 'Fragility probe, pronunciation' },
  { key: 'scoring',           label: 'Scoring & report',        sub: 'Weighted score, fix hints, text comparison' },
]

export default function ProgressTracker({
  currentStep,
  progress,
  steps = STEPS,
  activeSubOverride = null,
}) {
  const [maxIdxSeen, setMaxIdxSeen] = useState(0)
  const rawIdx = steps.findIndex(s => s.key === currentStep)
  const isDone = progress >= 100

  useEffect(() => {
    if (rawIdx > maxIdxSeen) setMaxIdxSeen(rawIdx)
  }, [rawIdx, maxIdxSeen])

  const currentIdx = isDone
    ? steps.length
    : rawIdx >= 0
      ? Math.max(rawIdx, maxIdxSeen)
      : maxIdxSeen

  return (
    <div style={{ width: '100%' }}>
      {/* Thin smooth progress bar — matches SimulatorPage style */}
      <div style={{ height: 3, background: '#f0ede8', borderRadius: 2, marginBottom: 20, overflow: 'hidden' }}>
        <motion.div
          animate={{ width: `${ Math.min(100, Math.max(0, progress || 0)) }%` }}
          transition={{ duration: 0.6 }}
          style={{
            height: '100%',
            background: 'linear-gradient(90deg, #f97316, #7c3aed)',
            borderRadius: 2,
          }}
        />
      </div>

      {/* Connected vertical step timeline — matches SimulatorPage style */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {steps.map((step, i) => {
          const done    = i < currentIdx || isDone
          const active  = i === currentIdx && !isDone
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
                  {done ? (
                    <svg width="9" height="9" viewBox="0 0 10 10">
                      <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
                    </svg>
                  ) : active ? (
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />
                  ) : (
                    <span style={{ fontSize: 8, fontWeight: 700, color: '#b0a99e' }}>{i + 1}</span>
                  )}
                </div>
                {i < steps.length - 1 && (
                  <div style={{
                    width: 2, height: 22,
                    background: done ? 'var(--ink)' : '#f0ede8',
                    transition: 'background .4s',
                    marginTop: 2,
                  }} />
                )}
              </div>

              <div style={{
                paddingBottom: i < steps.length - 1 ? 6 : 0,
                paddingTop: 1,
                opacity: pending ? 0.35 : 1,
                transition: 'opacity .3s',
              }}>
                <div style={{
                  fontSize: 12,
                  fontWeight: active ? 600 : done ? 500 : 400,
                  color: active ? '#5b21b6' : done ? 'var(--ink)' : 'var(--muted)',
                }}>
                  {step.label}
                </div>
                {(active || done) && (
                  <div style={{ fontSize: 10, color: active ? '#7c3aed' : 'var(--muted)', marginTop: 1 }}>
                    {active && activeSubOverride ? activeSubOverride : step.sub}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
