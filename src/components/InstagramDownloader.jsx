import { useState, useRef, useEffect } from 'react'
import CustomSelect from './CustomSelect.jsx'
import useServerProgress from './useServerProgress.js'

const API_BASE = 'https://api.kurokyu.web.id'

function isIgUrl(url) {
  return /instagram\.com/i.test(url)
}

function formatDuration(secs) {
  if (!secs) return ''
  secs = parseInt(secs)
  const m = Math.floor(secs / 60), s = secs % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export default function InstagramDownloader() {
  const [url, setUrl] = useState('')
  const [format, setFormat] = useState('mp4')
  const [status, setStatus] = useState({ msg: '', type: '' })
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [progress, setProgress] = useState({ visible: false, indeterminate: true, pct: 0, label: '' })
  const [preview, setPreview] = useState(null)
  const [videoData, setVideoData] = useState(null)
  const [dlLink, setDlLink] = useState(null)
  const [resolutions, setResolutions] = useState([])
  const [selRes, setSelRes] = useState(0)
  const debounceRef = useRef(null)
  const dlRef = useRef(null)
  const { href: dlHref, pct: serverPct } = useServerProgress(dlLink)
  const audioRef = useRef(null)

  useEffect(() => {
    if (dlLink && dlRef.current) {
      const t = setTimeout(() => dlRef.current?.click(), 300)
      return () => clearTimeout(t)
    }
  }, [dlLink])

  function showProgress(indeterminate = true, pct = 0, label = 'Processing...') {
    setProgress({ visible: true, indeterminate, pct, label })
  }
  function hideProgress() { setProgress(p => ({ ...p, visible: false })) }

  async function fetchInfo(igUrl) {
    setVideoData(null); setPreview(null); setDlLink(null)
    setStatus({ msg: '', type: '' }); setFetching(true)
    try {
      const res = await fetch(`${API_BASE}/info?url=${encodeURIComponent(igUrl)}`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setVideoData({ ...data, _originalUrl: igUrl })
      setResolutions(data.formats || [])
      setSelRes(0)
      setPreview(data)
    } catch (err) {
      setStatus({ msg: err.message, type: 'error' })
    } finally {
      setFetching(false)
    }
  }

  function handleInput(val) {
    setUrl(val); setDlLink(null); setPreview(null); setVideoData(null)
    clearTimeout(debounceRef.current)
    if (!val.trim()) { setStatus({ msg: '', type: '' }); return }
    if (isIgUrl(val)) {
      debounceRef.current = setTimeout(() => fetchInfo(val), 700)
    } else {
      setStatus({ msg: 'Please enter a valid Instagram URL', type: 'error' })
    }
  }

  function handlePaste(e) {
    clearTimeout(debounceRef.current)
    setTimeout(() => { const val = e.target.value; if (isIgUrl(val)) fetchInfo(val) }, 50)
  }

  async function startDownload() {
    if (!isIgUrl(url)) { setStatus({ msg: 'Please enter a valid Instagram URL', type: 'error' }); return }
    if (!videoData) { await fetchInfo(url); return }
    setDlLink(null); setLoading(true)
    if (format === 'mp4') await downloadMp4(videoData)
    else await downloadMp3(videoData)
    setLoading(false)
  }

  async function downloadMp4(data) {
    showProgress(true, 0, 'Preparing...')
    try {
      const safe = (data.title || 'ig_video').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60)
      const fmt = data.formats?.[selRes] ?? data.formats?.[0]
      const fmtId = fmt?.id ? `${fmt.id}+bestaudio/best` : 'best'
      const params = new URLSearchParams({ url: data._originalUrl, fmt_id: fmtId, title: data.title || 'ig_video' })
      hideProgress()
      setDlLink({ url: `${API_BASE}/download?${params}`, filename: (safe || 'ig_video') + '.mp4' })
    } catch (err) {
      hideProgress(); setStatus({ msg: err.message, type: 'error' })
    }
  }

  async function downloadMp3(data) {
    showProgress(true, 0, 'Converting to MP3...')
    try {
      const safe = (data.title || 'ig_audio').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60)
      const params = new URLSearchParams({ url: data._originalUrl, title: data.title || 'ig_audio' })
      hideProgress()
      setDlLink({ url: `${API_BASE}/download-audio?${params}`, filename: (safe || 'ig_audio') + '.mp3' })
    } catch (err) {
      hideProgress(); setStatus({ msg: err.message, type: 'error' })
    }
  }

  return (
    <div className="app">
      <aside className="info-panel">
        <div className="info-inner">
          <div className="info-top intro-animate intro-d1">
            <h1 className="info-title parallax-title" style={{ fontSize: 'clamp(28px, 4vw, 52px)' }}>
              <span className="title-stroke-wrap">
                <span className="title-stroke-layer">Instagram</span>
                <span className="title-fill-layer">Instagram</span>
              </span>
            </h1>
            <p className="info-email parallax-desc">
              Download Instagram Reels, videos, and posts directly.
              Paste any public Instagram link to get started.<br /><br />
              Feel free to use ＞︿＜, though some videos or audio may not be available for download.
            </p>
            <audio ref={audioRef} src="/doge.mp3" preload="auto" />
            <img
              src="/doge.jpg" alt="doge"
              className="doge-img parallax-img"
              style={{ cursor: 'pointer' }}
              onClick={() => { if (audioRef.current) { audioRef.current.currentTime = 0; audioRef.current.play() } }}
            />
          </div>
          <div className="info-bottom-wrapper parallax-links intro-animate intro-d2">
            <div className="info-col">
              <div className="col-links">
                <a href="https://github.com/Tuknwm" target="_blank" rel="noreferrer">
                  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ width: 18, height: 18, fill: 'currentColor', flexShrink: 0 }}>
                    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.015 2.898-.015 3.293 0 .322.216.694.825.576C20.565 21.795 24 17.298 24 12c0-6.63-5.37-12-12-12z" />
                  </svg>
                  GitHub
                </a>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <main className="form-panel">
        {dlLink && <a ref={dlRef} href={dlHref} download={dlLink.filename} style={{ display: 'none' }} />}
        <div className="form-inner">
          <div className="form-left">
            <h2 className="form-title intro-animate intro-d2">
              Instagram<br />
              <span className="info-email">Paste your Instagram link below.</span>
            </h2>

            <div className="field intro-animate intro-d3">
              <label className="field-label" htmlFor="igUrlInput">Instagram URL</label>
              <div className="field-input-wrap">
                <input
                  id="igUrlInput" className="field-input" type="text"
                  placeholder="Paste your Instagram link" autoComplete="off" spellCheck="false"
                  value={url}
                  onChange={e => handleInput(e.target.value)}
                  onPaste={handlePaste}
                />
                {!url && <button className="paste-btn" type="button" onClick={async () => { try { const t = await navigator.clipboard.readText(); if (t) handleInput(t) } catch {} }}>Paste</button>}
                {url && <button className="clear-btn" onClick={() => { setUrl(''); setPreview(null); setDlLink(null); setStatus({ msg: '', type: '' }); setVideoData(null) }}>✕</button>}
              </div>
            </div>

            <div className="field intro-animate intro-d4 format-res-row">
              <div style={{ flex: 1 }}>
                <label className="field-label">Format</label>
                <div className="format-options">
                  <span className={`format-opt${format === 'mp4' ? ' active' : ''}`} onClick={() => { setFormat('mp4'); setDlLink(null) }}>MP4</span>
                  <span className="format-sep">|</span>
                  <span className={`format-opt${format === 'mp3' ? ' active' : ''}`} onClick={() => { setFormat('mp3'); setDlLink(null) }}>MP3</span>
                </div>
              </div>
              {format === 'mp4' && resolutions.length > 1 && (
                <div style={{ flex: 1 }}>
                  <label className="field-label">Resolution</label>
                  <CustomSelect options={resolutions} value={selRes} onChange={setSelRes} />
                </div>
              )}
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button className="submit-btn" disabled={loading || fetching || !preview || serverPct != null} onClick={startDownload} style={{ width: '100%' }}>
                {serverPct != null ? <span className="submit-text breathe">Please Wait</span> : <span className="submit-text">Download</span>}
                <span className="submit-arrow">→</span>
              </button>
            </div>
          </div>

          <div className="form-right">
            {fetching ? (
              <div className="form-right-status">
                <div className="fetch-dots"><span /><span /><span /></div>
                <span className="fetch-label">Fetching...</span>
              </div>
            ) : loading ? (
              <div className="form-right-status">
                <div className="fetch-spinner" />
                <span className="fetch-label">{progress.label || 'Processing...'}</span>
              </div>
            ) : status.type === 'error' ? (
              <div className="form-right-status">
                <span className="fetch-error">{status.msg}</span>
              </div>
            ) : preview ? (
              <>
                <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: 10, overflow: 'hidden', flexShrink: 0 }}>
                  <img className="preview-thumb" src={preview.thumbnail} alt="thumbnail" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </div>
                <div className="preview-info" style={{ width: '100%' }}>
                  <p className="preview-title">{preview.title}</p>
                  <p className="preview-channel">{preview.channel}</p>
                  <p className="preview-duration">{preview.duration ? formatDuration(preview.duration) : ''}</p>
                </div>
              </>
            ) : (
              <div className="form-right-empty">
                <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ fill: 'currentColor', stroke: 'none' }}>
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
                </svg>
                <span>Paste a link to preview</span>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
