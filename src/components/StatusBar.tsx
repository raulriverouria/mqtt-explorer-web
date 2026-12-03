import { useMqttStore } from '../store/mqttStore'

export default function StatusBar() {
  const { status, brokerUrl, error } = useMqttStore((s) => s.statusInfo)
  const warnings = useMqttStore((s) => s.warnings)
  const totalTopics = useMqttStore((s) => s.totalTopics)
  const totalMessages = useMqttStore((s) => s.totalMessages)
  const messagesPerSecond = useMqttStore((s) => s.messagesPerSecond)

  const getStatusLabel = () => {
    switch (status) {
      case 'connected':
        return 'Connected'
      case 'connecting':
        return 'Connecting...'
      case 'reconnecting':
        return error ? `Reconnecting... (${error})` : 'Reconnecting...'
      case 'error':
        return `Error: ${error ?? 'Connection error'}`
      default:
        return 'Disconnected'
    }
  }

  const active = status === 'connected' || status === 'reconnecting'

  return (
    <footer className="status-bar">
      <div className="status-indicator" title={getStatusLabel()}>
        <span className={`status-dot ${status}`} />
        <span className="status-label">{getStatusLabel()}</span>
      </div>

      {active && brokerUrl && (
        <div className="status-url" title={brokerUrl}>
          {brokerUrl}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="status-warning" role="alert" title={warnings.join('\n')}>
          ⚠ {warnings[warnings.length - 1]}
          {warnings.length > 1 && ` (+${warnings.length - 1})`}
        </div>
      )}

      <div className="status-spacer" />

      {(active || totalMessages > 0) && (
        <>
          <div className="status-stat" title="Topics that have received at least one message">
            <span>Topics:</span>
            <span className="stat-value">{totalTopics}</span>
          </div>

          <div className="status-stat" style={{ borderLeft: '1px solid var(--border)', paddingLeft: 12 }}>
            <span>Messages:</span>
            <span className="stat-value">{totalMessages}</span>
          </div>

          <div className="status-stat" style={{ borderLeft: '1px solid var(--border)', paddingLeft: 12 }}>
            <span>Rate:</span>
            <span className="stat-value">{messagesPerSecond} msg/s</span>
          </div>
        </>
      )}
    </footer>
  )
}
