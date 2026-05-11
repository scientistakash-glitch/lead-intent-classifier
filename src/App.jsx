import { useState, useRef, useEffect } from 'react'
import Papa from 'papaparse'

// -- Icons (inline SVG, no deps) ------------------------------------------

function IconMic() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 1 3 3v7a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" y1="19" x2="12" y2="22"/>
      <line x1="8" y1="22" x2="16" y2="22"/>
    </svg>
  )
}

function IconUpload() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="17 8 12 3 7 8"/>
      <line x1="12" y1="3" x2="12" y2="15"/>
    </svg>
  )
}

function IconCheck() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{width:12,height:12}}>
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  )
}

// -- Score counter hook -------------------------------------------------------

function useCountUp(target, enabled) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!enabled) return
    setCount(0)
    const start = Date.now()
    const duration = 900
    const raf = () => {
      const elapsed = Date.now() - start
      const t = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      setCount(Math.round(eased * target))
      if (t < 1) requestAnimationFrame(raf)
    }
    requestAnimationFrame(raf)
  }, [target, enabled])
  return count
}

// -- Sample data ---------------------------------------------------------------

const SAMPLE = `Agent: Hi! How can I help you today?
User: Hi, I want to know the fees for the MBA January intake.
Agent: Sure! The MBA program for January 2025 intake is $18,500 for the full program.
User: That's within my budget. Do you offer any scholarships or payment plans?
Agent: Yes, we have merit-based scholarships covering up to 30% and we offer 3-installment payment plans.
User: Great. What documents do I need to apply? I want to submit by this Friday.
Agent: You'll need your transcripts, 2 recommendation letters, a statement of purpose, and a copy of your ID.
User: Perfect. I'll get those ready. Can I schedule a call with the admissions team tomorrow?
Agent: Absolutely! I'll book a slot for you at 10am tomorrow. Anything else?
User: No that covers it, thanks!`

const AUDIO_ACCEPT = '.mp3,.mp4,.m4a,.wav,.webm,.ogg,.aac'
const AUDIO_MIME = {
  'audio/mpeg': true, 'audio/mp4': true, 'audio/wav': true,
  'audio/webm': true, 'audio/ogg': true, 'audio/aac': true,
}

// -- Helpers ------------------------------------------------------------------

function formatBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

async function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// -- Sub-components -----------------------------------------------------------

function Bar({ pct, cls, mini }) {
  if (mini) {
    return (
      <div className="sub-bar-track">
        <div className="sub-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    )
  }
  return (
    <div className="bar-track">
      <div className={`bar-fill bar-${cls}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

function ResultCard({ result, onCopy, copied, idPrefix = 'r' }) {
  const cls = result.classification
  const fid = `${idPrefix}-fu`
  const animScore = useCountUp(result.need_intensity, true)

  return (
    <div className="result-card">
      <div className={`result-card-inner ${cls}`}>

        {result.low_confidence && (
          <div className="banner banner-warning" style={{ marginBottom: 20, marginTop: 0 }}>
            <span style={{ fontSize: '0.82rem' }}>Low confidence — fewer than 3 turns detected. Results may be imprecise.</span>
          </div>
        )}

        {/* Header */}
        <div className="result-header">
          <span className={`classification-badge badge-${cls}`}>{cls}</span>
          <div className="result-score-wrap">
            <span className={`result-score-num ${cls}`}>{animScore}</span>
            <span className="result-score-denom">&thinsp;/ 100</span>
          </div>
          <span className="persona-tag">{result.persona}</span>
        </div>

        {/* Main score bar */}
        <div className="score-bar-section">
          <div className="score-bar-meta">
            <span className="score-bar-label">Need Intensity</span>
            <span className="score-bar-value">{result.need_intensity}</span>
          </div>
          <Bar pct={result.need_intensity} cls={cls} />
        </div>

        {/* Sub-scores */}
        <div className="sub-scores-grid">
          {[
            { key: 'intent',     label: 'Intent',     weight: '40%' },
            { key: 'sentiment',  label: 'Sentiment',  weight: '35%' },
            { key: 'engagement', label: 'Engagement', weight: '25%' },
          ].map(({ key, label, weight }) => {
            const val = result.sub_scores[key]
            return (
              <div className="sub-score-box" key={key}>
                <div className="sub-score-label">
                  {label}
                  <span className="sub-score-weight">{weight} weight</span>
                </div>
                <div>
                  <span className="sub-score-num">{val}</span>
                  <span className="sub-score-denom">/10</span>
                </div>
                <Bar pct={val * 10} mini />
              </div>
            )
          })}
        </div>

        <hr className="divider" />

        {/* Signals */}
        <div className="signals-grid">
          <div>
            <div className="signals-col-label positive">Positive signals</div>
            <div className="chips">
              {result.signals.positive.length > 0
                ? result.signals.positive.map((s, i) => <span key={i} className="chip chip-positive">{s}</span>)
                : <span className="chip-empty">None detected</span>}
            </div>
          </div>
          <div>
            <div className="signals-col-label negative">Friction signals</div>
            <div className="chips">
              {result.signals.negative.length > 0
                ? result.signals.negative.map((s, i) => <span key={i} className="chip chip-negative">{s}</span>)
                : <span className="chip-empty">None detected</span>}
            </div>
          </div>
        </div>

        <hr className="divider" />

        {/* Key quote */}
        <div className="quote-block">
          <span className="field-label" style={{ marginBottom: 8 }}>Key quote</span>
          <blockquote>"{result.key_quote}"</blockquote>
        </div>

        {/* Summary */}
        <div>
          <span className="field-label" style={{ marginBottom: 6 }}>Summary</span>
          <p className="summary-block">{result.summary}</p>
        </div>

        <hr className="divider" />

        {/* Follow-up */}
        <div>
          <span className="field-label" style={{ marginBottom: 8 }}>Suggested follow-up</span>
          <div className="followup-wrap">
            <div className="followup-body">{result.suggested_followup}</div>
            <button
              className={`copy-btn ${copied === fid ? 'copied' : ''}`}
              onClick={() => onCopy(result.suggested_followup, fid)}
            >
              {copied === fid ? <><IconCheck /> Copied</> : 'Copy'}
            </button>
          </div>
        </div>

        <div className="result-ts">Scored {new Date(result.timestamp).toLocaleString()}</div>
      </div>
    </div>
  )
}

// -- Audio upload strip -------------------------------------------------------

function AudioStrip({ onTranscript }) {
  const [file, setFile] = useState(null)
  const [status, setStatus] = useState('idle') // idle | transcribing | done | error
  const [notice, setNotice] = useState('')
  const inputRef = useRef(null)

  function handleFile(f) {
    if (!f) return
    const mime = f.type || 'audio/mpeg'
    if (!AUDIO_MIME[mime] && !f.name.match(/\.(mp3|mp4|m4a|wav|webm|ogg|aac)$/i)) {
      setNotice('Unsupported file. Use MP3, M4A, WAV, or WebM.')
      setStatus('error')
      return
    }
    if (f.size > 3 * 1024 * 1024) {
      setNotice('File too large. Maximum 3 MB.')
      setStatus('error')
      return
    }
    setFile(f)
    setStatus('idle')
    setNotice('')
  }

  async function transcribe() {
    if (!file) return
    setStatus('transcribing')
    setNotice('')
    try {
      const b64 = await toBase64(file)
      const mime = file.type || 'audio/mpeg'
      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: b64, mediaType: mime, filename: file.name })
      })
      const data = await resp.json()
      if (!resp.ok) throw new Error(data.error || 'Transcription failed.')
      onTranscript(data.transcript)
      setStatus('done')
      setNotice('Transcript populated in the text area above.')
    } catch (err) {
      setStatus('error')
      setNotice(err.message)
    }
  }

  function clear() {
    setFile(null)
    setStatus('idle')
    setNotice('')
    if (inputRef.current) inputRef.current.value = ''
  }

  const isTranscribing = status === 'transcribing'

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={AUDIO_ACCEPT}
        style={{ display: 'none' }}
        onChange={e => handleFile(e.target.files[0])}
      />

      {!file ? (
        <div
          className="audio-strip"
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={e => e.key === 'Enter' && inputRef.current?.click()}
        >
          <div className="audio-strip-icon"><IconMic /></div>
          <div className="audio-strip-text">
            <div className="audio-strip-main">Upload voice recording</div>
            <div className="audio-strip-sub">MP3, M4A, WAV, WebM — up to 3 MB</div>
          </div>
          <div className="audio-strip-icon" style={{ marginLeft: 'auto' }}><IconUpload /></div>
        </div>
      ) : (
        <div className="audio-strip has-file">
          <div className="audio-strip-icon"><IconMic /></div>
          <div className="audio-strip-text">
            <div className="audio-strip-main">{file.name}</div>
            <div className="audio-strip-sub">{formatBytes(file.size)}</div>
          </div>
          {status !== 'done' && (
            <button
              className="audio-transcribe-btn"
              onClick={transcribe}
              disabled={isTranscribing}
            >
              {isTranscribing
                ? <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="spinner spinner-dark" />Transcribing…</span>
                : 'Transcribe'}
            </button>
          )}
          {status === 'done' && (
            <span style={{ fontSize: '0.76rem', color: 'var(--positive)', fontWeight: 600 }}>Done</span>
          )}
          <button className="audio-clear-btn" onClick={clear} title="Remove file">×</button>
        </div>
      )}

      {notice && (
        <div className={`transcript-notice ${status === 'error' ? 'error' : 'success'}`}>
          {status === 'error' ? '!' : <IconCheck />}
          {notice}
        </div>
      )}
    </>
  )
}

// -- Main App -----------------------------------------------------------------

export default function App() {
  const [mode, setMode] = useState('single')

  // Single mode
  const [conversation, setConversation] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(null)

  // Batch mode
  const [csvRows, setCsvRows] = useState(null)
  const [csvError, setCsvError] = useState(null)
  const [batchResults, setBatchResults] = useState([])
  const [batchProcessing, setBatchProcessing] = useState(false)
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 })
  const [expandedRow, setExpandedRow] = useState(null)
  const csvInputRef = useRef(null)

  async function classify(text) {
    const resp = await fetch('/api/classify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation: text })
    })
    const data = await resp.json()
    if (!resp.ok) throw new Error(data.error || 'Classification failed.')
    return data
  }

  async function handleClassify() {
    if (!conversation.trim()) { setError('Paste a conversation or transcribe an audio file first.'); return }
    setError(null)
    setResult(null)
    setLoading(true)
    try { setResult(await classify(conversation)) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }

  function handleCopy(text, id) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id)
      setTimeout(() => setCopied(null), 1500)
    })
  }

  function handleCSVFile(f) {
    setCsvError(null)
    setCsvRows(null)
    setBatchResults([])
    Papa.parse(f, {
      header: true,
      skipEmptyLines: true,
      complete: parsed => {
        const cols = parsed.meta.fields || []
        if (!cols.includes('conversation')) {
          setCsvError('CSV must have a "conversation" column. Optional: "id", "name".')
          return
        }
        if (parsed.data.length === 0) { setCsvError('CSV has no data rows.'); return }
        setCsvRows(parsed.data)
      },
      error: err => setCsvError(`Parse error: ${err.message}`)
    })
  }

  async function handleBatchClassify() {
    if (!csvRows?.length) return
    setBatchResults([])
    setBatchProcessing(true)
    setBatchProgress({ done: 0, total: csvRows.length })
    const acc = []
    for (let i = 0; i < csvRows.length; i++) {
      setBatchProgress({ done: i, total: csvRows.length })
      try {
        const r = await classify(csvRows[i].conversation)
        acc.push({ ...csvRows[i], result: r, error: null })
      } catch (err) {
        acc.push({ ...csvRows[i], result: null, error: err.message })
      }
      setBatchResults([...acc])
      if (i < csvRows.length - 1) await new Promise(r => setTimeout(r, 200))
    }
    setBatchProgress({ done: csvRows.length, total: csvRows.length })
    setBatchProcessing(false)
  }

  function exportCSV() {
    const rows = batchResults.map((r, i) => ({
      id: r.id || i + 1,
      name: r.name || '',
      classification: r.result?.classification || 'ERROR',
      need_intensity: r.result?.need_intensity ?? '',
      intent: r.result?.sub_scores?.intent ?? '',
      sentiment: r.result?.sub_scores?.sentiment ?? '',
      engagement: r.result?.sub_scores?.engagement ?? '',
      persona: r.result?.persona || '',
      summary: r.result?.summary || '',
      key_quote: r.result?.key_quote || '',
      suggested_followup: r.result?.suggested_followup || '',
      error: r.error || '',
      scored_at: r.result?.timestamp || ''
    }))
    const csv = Papa.unparse(rows)
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })),
      download: `lead-scores-${new Date().toISOString().slice(0, 10)}.csv`
    })
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="app-shell">

      {/* Nav */}
      <nav className="nav">
        <div className="nav-logo">
          <span className="nav-logo-dot" />
          Lead Classifier
        </div>
        <div className="mode-toggle">
          <button className={`mode-btn ${mode === 'single' ? 'active' : ''}`}
            onClick={() => { setMode('single'); setError(null) }}>
            Single
          </button>
          <button className={`mode-btn ${mode === 'batch' ? 'active' : ''}`}
            onClick={() => { setMode('batch'); setError(null) }}>
            Batch
          </button>
        </div>
      </nav>

      <main className="main">

        {/* ── SINGLE MODE ─────────────────────────────────────── */}
        {mode === 'single' && (
          <>
            <div className="card">
              <label className="field-label" htmlFor="conv">Conversation</label>
              <span className="field-hint">Plain text, WhatsApp export, CRM note, or voice transcript JSON</span>
              <textarea
                id="conv"
                value={conversation}
                onChange={e => setConversation(e.target.value)}
                placeholder="Paste a conversation here, or transcribe an audio file below…"
                spellCheck={false}
              />

              <hr className="divider" style={{ marginTop: 14 }} />

              <AudioStrip onTranscript={t => { setConversation(t); setResult(null); setError(null) }} />

              {error && <div className="banner banner-error" style={{ marginTop: 12 }}>{error}</div>}

              <div className="btn-row">
                <button className="btn btn-primary" onClick={handleClassify} disabled={loading}>
                  {loading ? <><span className="spinner" />Classifying…</> : 'Classify lead'}
                </button>
                <button className="btn btn-ghost" onClick={() => { setConversation(SAMPLE); setResult(null); setError(null) }} disabled={loading}>
                  Load sample
                </button>
              </div>
            </div>

            {result && (
              <ResultCard
                result={result}
                onCopy={handleCopy}
                copied={copied}
                idPrefix="single"
              />
            )}
          </>
        )}

        {/* ── BATCH MODE ──────────────────────────────────────── */}
        {mode === 'batch' && (
          <>
            <div className="card">
              <label className="field-label">Upload CSV</label>
              <span className="field-hint">Required column: conversation — optional: id, name</span>

              <div className="upload-zone" onClick={() => csvInputRef.current?.click()}>
                <input ref={csvInputRef} type="file" accept=".csv"
                  onChange={e => e.target.files[0] && handleCSVFile(e.target.files[0])} />
                <div className="upload-zone-label">Select CSV file</div>
                <div className="upload-zone-hint">Click to browse or drag and drop</div>
              </div>

              {csvError && <div className="banner banner-error">{csvError}</div>}

              {csvRows && (
                <>
                  <div className="preview-wrap">
                    <div className="preview-label">{csvRows.length} rows — preview</div>
                    <table className="preview-table">
                      <thead>
                        <tr>{Object.keys(csvRows[0]).map(k => <th key={k}>{k}</th>)}</tr>
                      </thead>
                      <tbody>
                        {csvRows.slice(0, 3).map((row, i) => (
                          <tr key={i}>{Object.values(row).map((v, j) => <td key={j}>{String(v).slice(0, 80)}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {batchProcessing && (
                    <div className="batch-progress">
                      <div className="batch-progress-label">
                        Classifying row {batchProgress.done + 1} of {batchProgress.total}
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill bar-neutral"
                          style={{ width: `${(batchProgress.done / batchProgress.total) * 100}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="btn-row">
                    <button className="btn btn-primary" onClick={handleBatchClassify} disabled={batchProcessing}>
                      {batchProcessing
                        ? <><span className="spinner" />Processing…</>
                        : `Classify ${csvRows.length} rows`}
                    </button>
                  </div>
                </>
              )}
            </div>

            {batchResults.length > 0 && (
              <div className="batch-results">
                <div className="batch-results-header">
                  <span className="batch-results-title">
                    {batchResults.length} / {csvRows?.length ?? batchResults.length} scored
                  </span>
                  {!batchProcessing && (
                    <button className="btn btn-ghost btn-sm" onClick={exportCSV}>Export CSV</button>
                  )}
                </div>
                <table className="batch-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Grade</th>
                      <th>Score</th>
                      <th>Persona</th>
                      <th>Summary</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchResults.map((row, i) => (
                      <>
                        <tr
                          key={i}
                          className={`batch-row${row.error ? ' has-error' : ''}`}
                          onClick={() => !row.error && setExpandedRow(expandedRow === i ? null : i)}
                        >
                          <td style={{ color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>{row.id || i + 1}</td>
                          <td>
                            {row.result
                              ? <span className={`classification-badge badge-${row.result.classification}`}>{row.result.classification}</span>
                              : <span style={{ color: 'var(--text-3)' }}>—</span>}
                          </td>
                          <td className="batch-score-cell">{row.result?.need_intensity ?? '—'}</td>
                          <td style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>{row.result?.persona || '—'}</td>
                          <td className="batch-summary-cell">
                            {row.result?.summary
                              ? row.result.summary.slice(0, 90) + (row.result.summary.length > 90 ? '…' : '')
                              : '—'}
                          </td>
                          <td className="batch-error-cell">{row.error || ''}</td>
                        </tr>
                        {expandedRow === i && row.result && (
                          <tr key={`exp-${i}`}>
                            <td colSpan={6} className="batch-expand-td">
                              <div className="batch-expand-inner">
                                <ResultCard
                                  result={row.result}
                                  onCopy={handleCopy}
                                  copied={copied}
                                  idPrefix={`batch-${i}`}
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

      </main>
    </div>
  )
}
