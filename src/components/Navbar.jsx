import { Link, useLocation } from 'react-router-dom'

export default function Navbar() {
  const { pathname } = useLocation()
  const isReport = pathname.startsWith('/report')

  return (
    <nav style={{ borderBottom: '1px solid var(--border)', background: 'rgba(249,248,246,0.92)', backdropFilter: 'blur(12px)' }}
         className="sticky top-0 z-50 px-6 py-4 flex items-center justify-between">
      {/* Logo */}
      <Link to="/" className="flex items-center gap-2 group">
        <div style={{ background: 'var(--ink)', borderRadius: 8, width: 32, height: 32 }}
             className="flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M2 13 Q4 5 9 5 Q14 5 16 13" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
            <circle cx="5" cy="10" r="1.5" fill="white" opacity=".6"/>
            <circle cx="9" cy="8"  r="1.5" fill="white"/>
            <circle cx="13" cy="10" r="1.5" fill="white" opacity=".6"/>
          </svg>
        </div>
        <span className="font-semibold text-sm tracking-tight" style={{ color: 'var(--ink)' }}>VoiceProof</span>
      </Link>

      {/* Nav links */}
      <div className="flex items-center gap-8 text-sm" style={{ color: 'var(--muted)' }}>
        <Link to="/"          className={`hover:text-ink transition-colors ${pathname === '/' ? 'text-ink font-medium' : ''}`}        style={{ color: pathname==='/' ? 'var(--ink)' : undefined }}>Analyze</Link>
        <Link to="/simulate"  className={`hover:text-ink transition-colors ${pathname.startsWith('/simulate') ? 'font-medium' : ''}`} style={{ color: pathname.startsWith('/simulate') ? 'var(--ink)' : undefined }}>Simulate</Link>
        <Link to="/eval" className={`hover:text-ink transition-colors ${pathname === '/eval' ? 'font-medium' : ''}`} style={{ color: pathname==='/eval' ? 'var(--ink)' : undefined }}>Evaluation</Link>
      </div>

      {/* CTA */}
      <Link to="/"
        style={{ background: 'var(--ink)', color: '#fff', borderRadius: 8, padding: '8px 18px', fontSize: 13, fontWeight: 500 }}
        className="flex items-center gap-1.5 hover:opacity-80 transition-opacity">
        New Analysis
        <span style={{ fontSize: 16 }}>→</span>
      </Link>
    </nav>
  )
}
