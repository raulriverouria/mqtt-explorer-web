import { useState, useMemo, useEffect } from 'react'
import { findNode, useMqttStore } from '../store/mqttStore'
import { mqttBrowserClient } from '../lib/mqttClient'
import { copyText } from '../lib/clipboard'
import { detectFormat, formatJson, formatXml, Token, ViewFormat } from '../lib/format'

/** Máximo de caracteres que se pintan; Copy siempre copia el payload completo */
const MAX_DISPLAY_CHARS = 200_000

function Highlighted({ tokens }: { tokens: Token[] }) {
  return (
    <>
      {tokens.map((token, i) =>
        token.cls ? <span key={i} className={token.cls}>{token.text}</span> : token.text
      )}
    </>
  )
}

export default function MessageDetail() {
  const selectedTopic = useMqttStore((s) => s.selectedTopic)
  const msg = useMqttStore((s) =>
    s.selectedTopic === null ? undefined : findNode(s.topicTree, s.selectedTopic)?.latestMessage
  )
  const readOnly = useMqttStore((s) => s.readOnly)
  const connected = useMqttStore((s) => s.statusInfo.status === 'connected')

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState<string | null>(null)
  // Formato elegido a mano; vale mientras no se cambie de topic
  const [manual, setManual] = useState<{ topic: string; format: ViewFormat } | null>(null)

  useEffect(() => {
    setCopyState('idle')
    setClearError(null)
  }, [selectedTopic])

  const format: ViewFormat = manual && manual.topic === selectedTopic
    ? manual.format
    : msg && !msg.isBinary ? detectFormat(msg.payload) : 'raw'

  const tokens = useMemo(() => {
    if (!msg || msg.isBinary) return null
    if (format === 'json') return formatJson(msg.payload)
    if (format === 'xml') return formatXml(msg.payload)
    return null
  }, [msg, format])

  if (selectedTopic === null) return null

  const copyToClipboard = async () => {
    if (!msg) return
    try {
      await copyText(msg.payload)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
    setTimeout(() => setCopyState('idle'), 2000)
  }

  const clearRetained = async () => {
    if (!window.confirm(`Delete the retained message of "${selectedTopic}" on the broker?\nThis cannot be undone.`)) return
    setClearing(true)
    setClearError(null)
    const result = await mqttBrowserClient.publish({ topic: selectedTopic, payload: '', qos: 1, retain: true })
    if (!result.success) setClearError(result.error ?? 'Could not clear the retained message')
    setClearing(false)
  }

  return (
    <div className="message-detail-container flex-col">
      {/* Panel Header */}
      <div className="panel-header">
        <span className="panel-title">{selectedTopic || '(empty)'}</span>
        {msg && (
          <div className="panel-meta">
            <span className="badge badge-qos">QoS {msg.qos}</span>
            {msg.retain && <span className="badge badge-retain">Retained</span>}
          </div>
        )}
      </div>

      {/* Message Detail Card */}
      <div className="message-detail">
        {msg ? (
          <>
            <div className="message-detail-meta">
              <div className="meta-item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span className="meta-label">Time:</span>
                <span>{new Date(msg.timestamp).toLocaleString()}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Size:</span>
                <span>{msg.size} B</span>
              </div>
              {msg.isBinary && <span className="badge badge-retain">Binary (hex)</span>}
              {msg.truncated && <span className="badge badge-retain">Truncated</span>}

              {/* Format selector */}
              <div className="format-selector" role="group" aria-label="View format">
                {(['json', 'xml', 'raw'] as ViewFormat[]).map((f) => (
                  <button
                    key={f}
                    className={`format-btn${format === f ? ' format-btn--active' : ''}`}
                    onClick={() => setManual({ topic: selectedTopic, format: f })}
                    disabled={msg.isBinary && f !== 'raw'}
                    aria-pressed={format === f}
                  >
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>

              {msg.retain && !readOnly && (
                <button
                  className="btn btn-outline btn-sm btn-danger"
                  style={{ marginLeft: 8 }}
                  onClick={clearRetained}
                  disabled={clearing || !connected}
                >
                  {clearing ? 'Clearing...' : 'Clear Retained'}
                </button>
              )}
            </div>

            {clearError && <div className="banner banner-error" role="alert">{clearError}</div>}

            <div className="payload-box-wrapper">
              <pre className="payload-box">
                {tokens ? <Highlighted tokens={tokens} /> : msg.payload.slice(0, MAX_DISPLAY_CHARS)}
              </pre>

              <button className="btn btn-outline btn-sm payload-copy-btn" onClick={copyToClipboard}>
                {copyState === 'copied' ? 'Copied!' : copyState === 'failed' ? 'Copy failed' : 'Copy'}
              </button>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
            No messages received yet for this topic.
          </div>
        )}
      </div>
    </div>
  )
}
