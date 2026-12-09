import { useEffect, useMemo, useState } from 'react'

const API_BASE = 'https://api.kurokyu.web.id'

// Tags the download link with a job id and streams the server's yt-dlp progress for it (SSE, one request).
// pct: null = idle, 0-100 = server still downloading/processing.
export default function useServerProgress(dlLink) {
  const job = useMemo(() => dlLink && crypto.randomUUID(), [dlLink])
  const [pct, setPct] = useState(null)

  useEffect(() => {
    if (!job) return
    let timer
    setPct(0)
    const es = new EventSource(`${API_BASE}/progress?job=${job}`)
    es.onmessage = (e) => {
      const p = Number(e.data)
      if (p < 0) { es.close(); return setPct(null) }
      setPct(p)
      if (p >= 100) { es.close(); timer = setTimeout(() => setPct(null), 1500) }
    }
    // close instead of letting EventSource auto-reconnect; the download itself keeps going
    es.onerror = () => { es.close(); setPct(null) }
    return () => { es.close(); clearTimeout(timer); setPct(null) }
  }, [job])

  return { href: dlLink && `${dlLink.url}&job=${job}`, pct }
}
