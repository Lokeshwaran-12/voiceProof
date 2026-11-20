import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import UploadPage from './pages/UploadPage'
import ReportPage from './pages/ReportPage'
import EvalPage from './pages/EvalPage'
import SimulatorPage from './pages/SimulatorPage'
import SimResultPage from './pages/SimResultPage'
import BatchResultPage from './pages/BatchResultPage'

export default function App() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <Navbar />
      <Routes>
        <Route path="/"                element={<UploadPage />} />
        <Route path="/report/:jobId"   element={<ReportPage />} />
        <Route path="/eval"            element={<EvalPage />} />
        <Route path="/simulate"        element={<SimulatorPage />} />
        <Route path="/simulate/:simId" element={<SimResultPage />} />
        <Route path="/batch/:batchId"  element={<BatchResultPage />} />
      </Routes>
    </div>
  )
}
