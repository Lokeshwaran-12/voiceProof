import React from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export const api = axios.create({ baseURL: API })

export function useJobStatus(jobId, enabled = true) {
  return useQuery({
    queryKey: ['job-status', jobId],
    queryFn: () => api.get(`/report/${jobId}/status`).then(r => r.data),
    enabled: !!jobId && enabled,
    refetchInterval: (data) => {
      if (!data || data.status === 'running' || data.status === 'queued') return 2000
      return false
    },
  })
}

export function useReport(jobId, enabled = true) {
  return useQuery({
    queryKey: ['report', jobId],
    queryFn: () => api.get(`/report/${jobId}`).then(r => r.data),
    enabled: !!jobId && enabled,
    retry: false,
  })
}

export function useJobs() {
  return useQuery({
    queryKey: ['jobs'],
    queryFn: () => api.get('/jobs').then(r => r.data),
    refetchInterval: 5000,
  })
}

export function useEvalResults() {
  return useQuery({
    queryKey: ['eval-results'],
    queryFn: () => api.get('/eval/results').then(r => r.data),
    retry: false,
  })
}

export function useSimStatus(simId, enabled = true) {
  return useQuery({
    queryKey: ['sim-status', simId],
    queryFn: () => api.get(`/simulate/${simId}/status`).then(r => r.data),
    enabled: !!simId && enabled,
    refetchInterval: (data) => {
      if (!data || ['generating','analyzing','queued'].includes(data.status)) return 2000
      return false
    },
  })
}

export function useSimResult(simId, enabled = true) {
  return useQuery({
    queryKey: ['sim-result', simId],
    queryFn: () => api.get(`/simulate/${simId}/result`).then(r => r.data),
    enabled: !!simId && enabled,
    retry: false,
    refetchInterval: enabled ? 3000 : false,  // poll every 3s while enabled (streaming results)
  })
}

export function useSimulations() {
  return useQuery({
    queryKey: ['simulations'],
    queryFn: () => api.get('/simulate').then(r => r.data),
    refetchInterval: 5000,
  })
}

// ── Batch hooks ──────────────────────────────────────────────────────────────

export function useBatchStatus(batchId, enabled = true) {
  return useQuery({
    queryKey: ['batch-status', batchId],
    queryFn: () => api.get(`/batch/${batchId}/status`).then(r => r.data),
    enabled: !!batchId && enabled,
    // Keep polling until done — survives page navigation via react-query cache
    refetchInterval: (data) => {
      if (!data || data.status === 'running') return 2000
      return false
    },
    staleTime: Infinity,   // keep data forever once fetched
    gcTime: 1000 * 60 * 60, // 1 hour in cache
  })
}

// ── localStorage-backed active jobs registry ─────────────────────────────────
// Survives page navigation. Cleared when job completes.

const ACTIVE_KEY = 'vp_active_jobs'

export function getActiveJobs() {
  try { return JSON.parse(localStorage.getItem(ACTIVE_KEY) || '{}') }
  catch { return {} }
}

export function setActiveJob(id, meta) {
  const jobs = getActiveJobs()
  jobs[id] = { ...meta, ts: Date.now() }
  localStorage.setItem(ACTIVE_KEY, JSON.stringify(jobs))
}

export function clearActiveJob(id) {
  const jobs = getActiveJobs()
  delete jobs[id]
  localStorage.setItem(ACTIVE_KEY, JSON.stringify(jobs))
}

// Returns {single: [...], batch: [...]} of in-progress jobs from localStorage
export function useActiveJobs() {
  const [jobs, setJobs] = React.useState(getActiveJobs)
  React.useEffect(() => {
    const handler = () => setJobs(getActiveJobs())
    window.addEventListener('storage', handler)
    // Also poll localStorage for same-tab updates
    const interval = setInterval(() => setJobs(getActiveJobs()), 1000)
    return () => { window.removeEventListener('storage', handler); clearInterval(interval) }
  }, [])
  const all = Object.entries(jobs)
  return {
    singleJobs: all.filter(([,v]) => v.type === 'single').map(([id,v]) => ({id,...v})),
    batchJobs:  all.filter(([,v]) => v.type === 'batch').map(([id,v]) => ({id,...v})),
  }
}
