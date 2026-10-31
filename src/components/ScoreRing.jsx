import { useEffect, useState, useId } from 'react'

const RADIUS = 50
const STROKE = 9
const CIRC   = 2 * Math.PI * RADIUS

export default function ScoreRing({ score = 0, verdict = 'BLOCK', size = 168 }) {
  const [displayed, setDisplayed] = useState(0)
  const gradId = useId()
  const glowId = useId()

  const isPass   = verdict === 'PASS'
  const offset   = CIRC - (displayed / 100) * CIRC

  // Score colour: green ≥ 80, amber 60-79, red < 60
  const ringColor = displayed >= 80 ? '#16a34a' : displayed >= 60 ? '#f97316' : '#dc2626'

  useEffect(() => {
    setDisplayed(0)
    const t = setTimeout(() => {
      let cur = 0
      const step = score / 55
      const id = setInterval(() => {
        cur = Math.min(cur + step, score)
        setDisplayed(Math.round(cur))
        if (cur >= score) clearInterval(id)
      }, 16)
      return () => clearInterval(id)
    }, 300)
    return () => clearTimeout(t)
  }, [score])

  const cx = 60, cy = 60

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox="0 0 120 120" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          {/* Gradient along the arc */}
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%"   stopColor={ringColor} stopOpacity="0.7" />
            <stop offset="100%" stopColor={ringColor} stopOpacity="1"   />
          </linearGradient>
          {/* Glow filter */}
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Track ring */}
        <circle
          cx={cx} cy={cy} r={RADIUS}
          fill="none"
          stroke="#f0ede8"
          strokeWidth={STROKE}
          transform={`rotate(-90 ${cx} ${cy})`}
        />

        {/* Glow layer (slightly wider, blurred) */}
        {displayed > 0 && (
          <circle
            cx={cx} cy={cy} r={RADIUS}
            fill="none"
            stroke={ringColor}
            strokeOpacity="0.25"
            strokeWidth={STROKE + 6}
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${cx} ${cy})`}
            filter={`url(#${glowId})`}
            style={{ transition: 'stroke-dashoffset 1.3s cubic-bezier(.4,0,.2,1)' }}
          />
        )}

        {/* Main arc */}
        <circle
          cx={cx} cy={cy} r={RADIUS}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRC}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dashoffset 1.3s cubic-bezier(.4,0,.2,1)' }}
        />

        {/* End-cap dot */}
        {displayed > 2 && (() => {
          const angle = ((displayed / 100) * 360 - 90) * (Math.PI / 180)
          const ex = cx + RADIUS * Math.cos(angle)
          const ey = cy + RADIUS * Math.sin(angle)
          return (
            <circle cx={ex} cy={ey} r={4} fill={ringColor}
              filter={`url(#${glowId})`} />
          )
        })()}
      </svg>

      {/* Center text */}
      <div style={{ position: 'relative', textAlign: 'center' }}>
        <div style={{ fontFamily: '"DM Serif Display",Georgia,serif', fontSize: 34, lineHeight: 1, color: 'var(--ink)', letterSpacing: '-.02em' }}>
          {displayed}
        </div>
        <div style={{
          fontSize: 10, fontWeight: 700, letterSpacing: '.1em', marginTop: 3,
          color: isPass ? '#16a34a' : '#dc2626',
          padding: '2px 8px',
          background: isPass ? '#dcfce7' : '#fee2e2',
          borderRadius: 4,
          display: 'inline-block',
        }}>
          {verdict}
        </div>
      </div>
    </div>
  )
}
