import { useState, useEffect } from 'react'
import { useMqttStore } from '../store/mqttStore'
import { mqttBrowserClient } from '../lib/mqttClient'
import { validatePublishTopic } from '../lib/validation'
import type { Qos } from '../types'

export default function PublishPanel() {
  const selectedTopic = useMqttStore((s) => s.selectedTopic)
  const readOnly = useMqttStore((s) => s.readOnly)
  const status = useMqttStore((s) => s.statusInfo.status)
  const [topic, setTopic] = useState('')
  const [payload, setPayload] = useState('')
  const [qos, setQos] = useState<Qos>(0)
  const [retain, setRetain] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (selectedTopic !== null) setTopic(selectedTopic)
  }, [selectedTopic])

  if (status !== 'connected' && status !== 'reconnecting') return null

  if (readOnly) {
    return (
      <div className="publish-panel publish-readonly">
        <span className="section-title">Publish</span>
        <span>Read-only connection. To publish, disconnect, disable “Read-only” in the profile and connect again.</span>
      </div>
    )
  }

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault()
    setSuccess(false)
    const problem = validatePublishTopic(topic)
    setError(problem)
    if (problem) return
    if (retain) {
      const action = payload ? 'Replace' : 'DELETE'
      if (!window.confirm(`${action} the retained message of "${topic}" on the broker?`)) return
    }

    setLoading(true)
    const result = await mqttBrowserClient.publish({ topic, payload, qos, retain })
    if (result.success) {
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } else {
      setError(result.error ?? 'Unknown publish error')
    }
    setLoading(false)
  }

  return (
    <div className="publish-panel">
      <div className="publish-panel-header">
        <span className="section-title">Publish</span>
      </div>

      <form className="publish-body" onSubmit={handlePublish}>
        <div className="publish-row">
          <label className="form-field">
            <span className="form-label">Topic</span>
            <input
              type="text"
              className="form-input mono"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. home/kitchen/light"
              required
            />
          </label>
        </div>

        <div className="publish-row">
          <label className="form-field">
            <span className="form-label">Payload</span>
            <textarea
              className="form-textarea"
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="Payload (raw string or JSON)..."
              rows={3}
            />
          </label>
        </div>

        <div className="publish-row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <label className="form-field" style={{ width: 80, flex: 'none' }}>
              <span className="form-label">QoS</span>
              <select
                className="form-select"
                value={qos}
                onChange={(e) => setQos(Number(e.target.value) as Qos)}
              >
                <option value={0}>0</option>
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </label>

            <div className="form-field" style={{ flex: 'none', justifyContent: 'center' }}>
              <span className="form-label" style={{ marginBottom: 6 }}>Retain</span>
              <div className="toggle-row">
                <label className="toggle">
                  <input
                    type="checkbox"
                    aria-label="Retain"
                    checked={retain}
                    onChange={(e) => setRetain(e.target.checked)}
                  />
                  <span className="toggle-track" />
                  <span className="toggle-thumb" />
                </label>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ alignSelf: 'flex-end' }}
            disabled={loading || !topic || status !== 'connected'}
          >
            {loading ? 'Publishing...' : 'Publish'}
          </button>
        </div>

        {error && (
          <div className="banner banner-error" style={{ marginTop: 8 }} role="alert">
            <svg style={{ width: 14, height: 14 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="banner banner-success" style={{ marginTop: 8 }}>
            <svg style={{ width: 14, height: 14 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>Message published successfully</span>
          </div>
        )}
      </form>
    </div>
  )
}
