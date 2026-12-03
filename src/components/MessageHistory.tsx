import { memo, useMemo } from 'react'
import { useMqttStore } from '../store/mqttStore'
import { diffStrings } from '../lib/diff'
import type { MqttMessage } from '../types'

const EMPTY: MqttMessage[] = []
const MAX_ROW_CHARS = 2000

interface HistoryRowProps {
  msg: MqttMessage
  previous?: MqttMessage
}

// Memorizada: el diff de una fila solo se calcula cuando cambian sus mensajes
const HistoryRow = memo(function HistoryRow({ msg, previous }: HistoryRowProps) {
  const diffs = useMemo(() => {
    if (!previous || previous.payload === msg.payload || msg.isBinary || previous.isBinary) return null
    return diffStrings(previous.payload, msg.payload)
  }, [msg, previous])

  return (
    <div className="history-item">
      <span className="history-time">{new Date(msg.timestamp).toLocaleTimeString()}</span>
      {msg.retain && <span className="history-retain-dot" title="Retained Message" />}
      <span className="history-payload">
        {diffs
          ? diffs.map((part, i) =>
              part.type === 'unchanged'
                ? part.value
                : <span key={i} className={`diff-${part.type}`}>{part.value}</span>
            )
          : msg.payload.length > MAX_ROW_CHARS
            ? `${msg.payload.slice(0, MAX_ROW_CHARS)}…`
            : msg.payload}
      </span>
    </div>
  )
})

export default function MessageHistory() {
  const selectedTopic = useMqttStore((s) => s.selectedTopic)
  const history = useMqttStore((s) =>
    s.selectedTopic === null ? EMPTY : s.messageHistory.get(s.selectedTopic) ?? EMPTY
  )
  const clearTopic = useMqttStore((s) => s.clearTopic)

  if (selectedTopic === null) return null

  return (
    <div className="history-section">
      <div className="history-header">
        <span className="section-title">History ({history.length})</span>
        {history.length > 0 && (
          <button className="btn btn-ghost btn-sm" onClick={() => clearTopic(selectedTopic)}>
            <svg style={{ width: 12, height: 12, marginRight: 4 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
            Clear
          </button>
        )}
      </div>

      <div className="history-scroll">
        {history.length === 0 ? (
          <div style={{ padding: '16px', color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>
            No history available for this topic.
          </div>
        ) : (
          history.map((msg, index) => (
            <HistoryRow key={msg.seq} msg={msg} previous={history[index + 1]} />
          ))
        )}
      </div>
    </div>
  )
}
