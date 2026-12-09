import { useEffect, useMemo, useState } from 'react'

const API_BASE = 'https://api.kurokyu.web.id'

// Tags the download link with a job id and polls the server's yt-dlp progress for it.
// pct: null = idle, 0-100 = server still downloading/processing.
export default function useServerProgress(dlLink) {
  const job = useMemo(() => dlLink && crypto.randomUUID(), [dlLink])
  const [pct, setPct] = useState(null)

  useEffect(() => {
    if (!job) return
    let stop = false, misses = 0, timer
    setPct(0)
    const tick = async () => {
      try {
        const { pct: p } = await (await fetch(`${API_BASE}/progress?job=${job}`)).json()
        if (stop) return
        if (p == null) {
          if (++misses > 60) return setPct(null) // server never reported: give up
        } else if (p < 0) {
          return setPct(null)
        } else {
          misses = 0
          setPct(p)
          if (p >= 100) return (timer = setTimeout(() => setPct(null), 1500))
        }
      } catch {}
      if (!stop) timer = setTimeout(tick, 700)
    }
    timer = setTimeout(tick, 500)
    return () => { stop = true; clearTimeout(timer); setPct(null) }
  }, [job])

  return { href: dlLink && `${dlLink.url}&job=${job}`, pct }
}
