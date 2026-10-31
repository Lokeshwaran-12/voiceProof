import { useEffect, useState } from 'react'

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

export default function ProgressTracker({ currentStep, progress }) {
  const [visibleUpTo, setVisibleUpTo] = useState(0)
  const currentIdx = STEPS.findIndex(s => s.key === currentStep)
  const isDone = progress === 100

  useEffect(() => {
    const target = isDone ? STEPS.length : Math.max(currentIdx + 1, 1)
    if (target > visibleUpTo) setVisibleUpTo(target)
  }, [currentIdx, isDone])

  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink)' }}>
          {isDone ? 'Complete' : currentIdx >= 0 ? STEPS[currentIdx]?.label : 'Starting…'}
        </span>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#7c3aed' }}>{progress}%</span>
      </div>

      <div style={{ height: 5, background: '#f0ede8', borderRadius: 3, marginBottom: 28, overflow: 'hidden' }}>
        <div style={{
          height: '100%', background: 'linear-gradient(90deg, #f97316, #7c3aed)',
          borderRadius: 3, width: `${progress}%`, transition: 'width .7s cubic-bezier(.4,0,.2,1)',
        }} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {STEPS.map((step, i) => {
          const done    = i < currentIdx || isDone
          const active  = i === currentIdx && !isDone
          const visible = i < visibleUpTo
          const pending = !done && !active

          return (
            <div key={step.key} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '10px 14px', borderRadius: 10,
              background: active ? '#faf5ff' : done ? '#f9f8f6' : 'transparent',
              border: active ? '1px solid #e9d5ff' : done ? '1px solid #f0ede8' : '1px solid transparent',
              opacity: visible ? (pending ? .4 : 1) : 0,
              transform: visible ? 'translateY(0)' : 'translateY(6px)',
              transition: 'opacity .35s ease, transform .35s ease, background .2s',
              transitionDelay: visible ? `${i * 0.04}s` : '0s',
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: done ? 'var(--ink)' : active ? '#7c3aed' : '#f0ede8',
                animation: active ? 'pulseDot 1.4s ease infinite' : 'none',
                transition: 'background .3s',
              }}>
                {done
                  ? <svg width="10" height="10" viewBox="0 0 10 10">
                      <path d="M1.5 5l2.5 2.5 4.5-4.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
                    </svg>
                  : active
                  ? <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />
                  : <span style={{ fontSize: 9, fontWeight: 700, color: '#b0a99e' }}>{i + 1}</span>
                }
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: active ? 600 : done ? 500 : 400,
                  color: done ? 'var(--ink)' : active ? '#5b21b6' : 'var(--muted)',
                }}>
                  {step.label}
                </div>
                {(active || done) && (
                  <div style={{ fontSize: 11, color: active ? '#7c3aed' : 'var(--muted)', marginTop: 1 }}>
                    {step.sub}
                  </div>
                )}
              </div>
              {active && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                  <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#7c3aed', animation: 'pulseDot 1s ease infinite' }} />
                  <span style={{ fontSize: 11, color: '#7c3aed', fontWeight: 500 }}>running</span>
                </div>
              )}
              {done && <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 500, flexShrink: 0 }}>done</span>}
            </div>
          )
        })}
      </div>

      {isDone && (
        <div style={{ marginTop: 20, padding: '12px 16px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, textAlign: 'center' }}>
          <span style={{ fontSize: 13, color: '#16a34a', fontWeight: 500 }}>Analysis complete — redirecting to report…</span>
        </div>
      )}
    </div>
  )
}
