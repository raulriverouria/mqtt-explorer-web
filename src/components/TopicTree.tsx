import { memo, useLayoutEffect, useRef } from 'react'
import { useMqttStore } from '../store/mqttStore'
import { previewPayload } from '../lib/format'
import type { TopicNode } from '../types'

interface TreeNodeProps {
  node: TopicNode
  depth: number
  filter: string
}

function matchesFilter(node: TopicNode, filter: string): boolean {
  if (!filter) return true
  if (node.fullPath.toLowerCase().includes(filter)) return true
  for (const child of node.children.values()) {
    if (matchesFilter(child, filter)) return true
  }
  return false
}

function visibleNodes(nodes: Map<string, TopicNode>, filter: string): TopicNode[] {
  return Array.from(nodes.values())
    .filter((node) => matchesFilter(node, filter))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Mueve el foco a la fila anterior o siguiente del árbol */
function focusSibling(row: HTMLElement, step: number) {
  const rows = Array.from(row.closest('.topic-tree')?.querySelectorAll<HTMLElement>('.tree-node-row') ?? [])
  rows[rows.indexOf(row) + step]?.focus()
}

/** Duración del resaltado: se mantiene el primer 30 % y después se desvanece */
const FLASH_MS = 2000

/**
 * Ilumina la fila cuando llega un mensaje. Solo depende de lo antiguo que es,
 * así que una fila que aparece, se abre o se cierra muestra lo que quede.
 */
function ActivityFlash({ arrival }: { arrival?: number }) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (arrival === undefined) return
    const age = Date.now() - arrival
    if (age >= FLASH_MS) return
    const animation = ref.current?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], {
      duration: FLASH_MS,
    })
    if (animation) animation.currentTime = age
    return () => animation?.cancel()
  }, [arrival])

  return <span ref={ref} className="tree-node-flash" aria-hidden="true" />
}

// Memorizado: el store solo cambia la identidad de los nodos afectados
const TreeNodeComponent = memo(function TreeNodeComponent({ node, depth, filter }: TreeNodeProps) {
  const isSelected = useMqttStore((s) => s.selectedTopic === node.fullPath)
  const selectTopic = useMqttStore((s) => s.selectTopic)
  const toggleExpand = useMqttStore((s) => s.toggleExpand)

  const hasChildren = node.children.size > 0
  const isExpanded = filter ? true : node.isExpanded
  const visibleChildren = hasChildren && isExpanded ? visibleNodes(node.children, filter) : []
  // Una rama abierta solo se ilumina por sus propios mensajes (los demás
  // iluminan su fila); una cerrada, por todo lo que oculta
  const arrival = hasChildren && isExpanded ? node.lastOwnMessage : node.lastSubtreeMessage
  const shortValue = node.latestMessage
    ? node.latestMessage.isBinary ? '(binary)' : previewPayload(node.latestMessage.payload)
    : ''

  const handleToggleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    toggleExpand(node.fullPath)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') selectTopic(node.fullPath)
    else if (e.key === 'ArrowRight' && hasChildren && !isExpanded) toggleExpand(node.fullPath)
    else if (e.key === 'ArrowLeft' && hasChildren && isExpanded) toggleExpand(node.fullPath)
    else if (e.key === 'ArrowDown') focusSibling(e.currentTarget, 1)
    else if (e.key === 'ArrowUp') focusSibling(e.currentTarget, -1)
    else return
    e.preventDefault()
  }

  return (
    <div className="tree-node" style={{ paddingLeft: depth === 0 ? 0 : 12 }}>
      <div
        className={`tree-node-row ${isSelected ? 'selected' : ''}`}
        onClick={() => selectTopic(node.fullPath)}
        onKeyDown={handleKeyDown}
        role="treeitem"
        tabIndex={0}
        aria-selected={isSelected}
        aria-expanded={hasChildren ? isExpanded : undefined}
      >
        <ActivityFlash arrival={arrival} />
        <span
          className={`tree-node-toggle ${!hasChildren ? 'leaf' : isExpanded ? 'expanded' : ''}`}
          onClick={handleToggleClick}
        >
          <svg style={{ width: 10, height: 10 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </span>

        <span className="tree-node-icon">
          {hasChildren ? (
            <svg style={{ width: 14, height: 14 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          ) : (
            <svg style={{ width: 14, height: 14 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          )}
        </span>

        <span className={`tree-node-name${node.name ? '' : ' tree-node-name--empty'}`}>{node.name || '(empty)'}</span>
        {shortValue && <span className="tree-node-value">{shortValue}</span>}

        {/* Badges: two for nodes with children, one for leaves */}
        {hasChildren ? (
          <span className="tree-node-badges">
            <span className="tree-node-badge tree-node-badge-topics" title="Descendant topics">
              {node.topicCount}
            </span>
            <span className="tree-node-badge tree-node-badge-msgs" title="Total messages in subtree">
              {node.messageCount}
            </span>
          </span>
        ) : (
          <span className="tree-node-badge" title="Messages received">
            {node.messageCount}
          </span>
        )}
      </div>

      {visibleChildren.length > 0 && (
        <div className="tree-children" role="group">
          {visibleChildren.map((child) => (
            <TreeNodeComponent key={child.fullPath} node={child} depth={depth + 1} filter={filter} />
          ))}
        </div>
      )}
    </div>
  )
})

export default function TopicTree() {
  const topicTree = useMqttStore((s) => s.topicTree)
  const filter = useMqttStore((s) => s.filterText.toLowerCase())
  const resetCounts = useMqttStore((s) => s.resetCounts)
  const isActive = useMqttStore((s) => ['connecting', 'connected', 'reconnecting'].includes(s.statusInfo.status))

  const rootNodes = visibleNodes(topicTree, filter)

  return (
    <div className="topic-tree-wrapper">
      {/* Reset button in tree header */}
      {topicTree.size > 0 && (
        <div className="tree-stats-bar">
          <button
            className="tree-reset-btn"
            onClick={resetCounts}
            title="Reset all message counters"
          >
            <svg style={{ width: 11, height: 11 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 1 0 .49-4.95" />
            </svg>
            Reset counters
          </button>
        </div>
      )}

      {rootNodes.length > 0 ? (
        <div className="topic-tree" role="tree" aria-label="Topics">
          {rootNodes.map((node) => (
            <TreeNodeComponent key={node.fullPath} node={node} depth={0} filter={filter} />
          ))}
        </div>
      ) : (
        <div style={{ padding: '16px', color: 'var(--text-muted)', fontSize: 'var(--font-size-xs)' }}>
          {topicTree.size > 0 ? 'No topics match the filter.' : isActive ? 'No topics received yet.' : 'Not connected'}
        </div>
      )}
    </div>
  )
}
