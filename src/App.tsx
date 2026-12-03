import { useEffect, useState } from 'react'
import { useMqttStore } from './store/mqttStore'
import { mqttBrowserClient } from './lib/mqttClient'
import Toolbar from './components/Toolbar'
import TopicTree from './components/TopicTree'
import TopicFilter from './components/TopicFilter'
import MessageDetail from './components/MessageDetail'
import MessageHistory from './components/MessageHistory'
import PublishPanel from './components/PublishPanel'
import StatusBar from './components/StatusBar'
import ConnectionDialog from './components/ConnectionDialog'

export default function App() {
  const [showConnect, setShowConnect] = useState(true)
  const hasSelection = useMqttStore((s) => s.selectedTopic !== null)

  const [sidebarWidth, setSidebarWidth] = useState(320)
  const [resizing, setResizing] = useState(false)

  // Register MQTT event listeners once
  useEffect(() => {
    const store = useMqttStore.getState
    const offMsg = mqttBrowserClient.onMessage((msg) => store().enqueueMessage(msg))
    const offWarning = mqttBrowserClient.onWarning((warning) => store().addWarning(warning))
    const offStatus = mqttBrowserClient.onStatus((info) => {
      store().setStatus(info)
      if (info.status === 'disconnected') {
        // Desconexión pedida por el usuario: se limpia todo
        store().clearAll()
        setShowConnect(true)
      } else if (info.status === 'error') {
        // Se conservan los datos recibidos hasta el momento
        store().flush()
        setShowConnect(true)
      }
    })
    const rate = setInterval(() => store().tickRate(), 1000)

    return () => {
      offMsg()
      offWarning()
      offStatus()
      clearInterval(rate)
    }
  }, [])

  // Sidebar resize
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    setResizing(true)
    const startX = e.clientX
    const startW = sidebarWidth
    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(Math.min(600, Math.max(220, startW + ev.clientX - startX)))
    }
    const onUp = () => {
      setResizing(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div className="app-root">
      <Toolbar onConnect={() => setShowConnect(true)} />

      <div className="app-body">
        {/* Sidebar */}
        <div className="sidebar" style={{ width: sidebarWidth }}>
          <div className="sidebar-header">
            <TopicFilter />
          </div>
          <div className="topic-tree-scroll">
            <TopicTree />
          </div>
        </div>

        {/* Resize handle */}
        <div
          className={`resize-handle${resizing ? ' active' : ''}`}
          onMouseDown={startResize}
        />

        {/* Main panel */}
        <div className="main-panel">
          {hasSelection ? (
            <div className="panel-sections">
              <MessageDetail />
              <MessageHistory />
            </div>
          ) : (
            <div className="main-panel-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                <path d="M2 17l10 5 10-5"/>
                <path d="M2 12l10 5 10-5"/>
              </svg>
              <p>Select a topic from the tree to inspect</p>
            </div>
          )}
          <PublishPanel />
        </div>
      </div>

      <StatusBar />

      {showConnect && (
        <ConnectionDialog onClose={() => setShowConnect(false)} />
      )}
    </div>
  )
}
