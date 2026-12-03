import { create } from 'zustand'
import type { TopicNode, MqttMessage, StatusInfo } from '../types'

export const LIMITS = {
  historyPerTopic: 200,
  historyEntries: 20_000,
  historyChars: 32 * 1024 * 1024,
  topics: 20_000,
}

/** Intervalo de agrupación de los mensajes entrantes */
const FLUSH_MS = 150

type Tree = Map<string, TopicNode>
type History = Map<string, MqttMessage[]>

export function findNode(tree: Tree, path: string): TopicNode | undefined {
  let level = tree
  let node: TopicNode | undefined
  for (const part of path.split('/')) {
    node = level.get(part)
    if (!node) return undefined
    level = node.children
  }
  return node
}

// ─── Estado auxiliar que no provoca renders ──────────────────────────────────

let pending: MqttMessage[] = []
let flushTimer: ReturnType<typeof setTimeout> | undefined
let rateCounter = 0
/** Entradas vivas del historial, de la más antigua a la más reciente */
let retained = new Map<number, { topic: string; chars: number }>()
let retainedChars = 0

function resetBuffers() {
  clearTimeout(flushTimer)
  flushTimer = undefined
  pending = []
  rateCounter = 0
  retained = new Map()
  retainedChars = 0
}

function forget(seq: number) {
  const entry = retained.get(seq)
  if (!entry) return
  retainedChars -= entry.chars
  retained.delete(seq)
}

function addToHistory(history: History, batch: MqttMessage[]) {
  const byTopic = new Map<string, MqttMessage[]>()
  for (const msg of batch) {
    const list = byTopic.get(msg.topic)
    if (list) list.push(msg)
    else byTopic.set(msg.topic, [msg])
    retained.set(msg.seq, { topic: msg.topic, chars: msg.payload.length })
    retainedChars += msg.payload.length
  }

  // Los más recientes primero, con un máximo por topic
  for (const [topic, messages] of byTopic) {
    const updated = [...messages.reverse(), ...(history.get(topic) ?? [])]
    for (const dropped of updated.splice(LIMITS.historyPerTopic)) forget(dropped.seq)
    history.set(topic, updated)
  }

  // Límite global: se descartan las entradas más antiguas de cualquier topic
  const trimmed = new Map<string, Set<number>>()
  for (const [seq, entry] of retained) {
    if (retained.size <= LIMITS.historyEntries && retainedChars <= LIMITS.historyChars) break
    let set = trimmed.get(entry.topic)
    if (!set) trimmed.set(entry.topic, (set = new Set()))
    set.add(seq)
    forget(seq)
  }
  for (const [topic, seqs] of trimmed) {
    const list = (history.get(topic) ?? []).filter((m) => !seqs.has(m.seq))
    if (list.length) history.set(topic, list)
    else history.delete(topic)
  }
}

/**
 * Aplica un lote de mensajes al árbol copiando solo los nodos afectados, de modo
 * que los nodos sin cambios conservan su identidad y no se vuelven a pintar.
 */
function applyToTree(tree: Tree, batch: MqttMessage[], totalTopics: number, now = Date.now()) {
  const newTree = new Map(tree)
  const owned = new Set<TopicNode>()
  const accepted: MqttMessage[] = []
  let topics = totalTopics
  let dropped = false

  for (const msg of batch) {
    const parts = msg.topic.split('/')
    const existing = findNode(newTree, msg.topic)
    const isNewTopic = !existing?.latestMessage
    if (isNewTopic && topics >= LIMITS.topics) {
      dropped = true
      continue
    }

    let level = newTree
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      let node = level.get(part)
      if (!node) {
        node = {
          name: part,
          fullPath: parts.slice(0, i + 1).join('/'),
          children: new Map(),
          messageCount: 0,
          topicCount: 0,
          isExpanded: false,
        }
        owned.add(node)
        level.set(part, node)
      } else if (!owned.has(node)) {
        node = { ...node, children: new Map(node.children) }
        owned.add(node)
        level.set(part, node)
      }
      node.messageCount += 1
      node.lastSubtreeMessage = now
      if (i === parts.length - 1) {
        node.latestMessage = msg
        node.lastOwnMessage = now
      } else if (isNewTopic) node.topicCount += 1
      level = node.children
    }
    if (isNewTopic) topics++
    accepted.push(msg)
  }

  return { tree: newTree, accepted, topics, dropped }
}

// ─── Store ───────────────────────────────────────────────────────────────────

interface MqttStore {
  statusInfo: StatusInfo
  warnings: string[]
  readOnly: boolean

  topicTree: Tree
  /** null = nada seleccionado ("" es un nivel válido de un topic) */
  selectedTopic: string | null
  messageHistory: History

  totalTopics: number
  totalMessages: number
  messagesPerSecond: number

  filterText: string

  setStatus: (info: StatusInfo) => void
  addWarning: (warning: string) => void
  setReadOnly: (readOnly: boolean) => void
  enqueueMessage: (msg: MqttMessage) => void
  flush: () => void
  tickRate: () => void
  selectTopic: (path: string | null) => void
  toggleExpand: (path: string) => void
  clearTopic: (path: string) => void
  clearAll: () => void
  resetCounts: () => void
  setFilter: (text: string) => void
}

export const useMqttStore = create<MqttStore>((set, get) => ({
  statusInfo: { status: 'disconnected', brokerUrl: '' },
  warnings: [],
  readOnly: true,
  topicTree: new Map(),
  selectedTopic: null,
  messageHistory: new Map(),
  totalTopics: 0,
  totalMessages: 0,
  messagesPerSecond: 0,
  filterText: '',

  setStatus: (statusInfo) => set({ statusInfo }),

  addWarning: (warning) =>
    set((state) => (state.warnings.includes(warning) ? state : { warnings: [...state.warnings, warning] })),

  setReadOnly: (readOnly) => set({ readOnly }),

  enqueueMessage: (msg) => {
    pending.push(msg)
    rateCounter++
    // Una pestaña en segundo plano ralentiza los temporizadores
    if (pending.length >= 5000) get().flush()
    else flushTimer ??= setTimeout(() => get().flush(), FLUSH_MS)
  },

  flush: () => {
    clearTimeout(flushTimer)
    flushTimer = undefined
    if (!pending.length) return
    const batch = pending
    pending = []

    const state = get()
    const { tree, accepted, topics, dropped } = applyToTree(state.topicTree, batch, state.totalTopics)
    const history = new Map(state.messageHistory)
    addToHistory(history, accepted)
    set({
      topicTree: tree,
      messageHistory: history,
      totalTopics: topics,
      totalMessages: state.totalMessages + batch.length,
    })
    if (dropped) state.addWarning(`Topic limit reached (${LIMITS.topics}): new topics are ignored`)
  },

  tickRate: () => {
    const rate = rateCounter
    rateCounter = 0
    if (rate !== get().messagesPerSecond) set({ messagesPerSecond: rate })
  },

  selectTopic: (path) => set({ selectedTopic: path }),

  toggleExpand: (path) => {
    set((state) => {
      if (!findNode(state.topicTree, path)) return state
      const newTree = new Map(state.topicTree)
      let level = newTree
      const parts = path.split('/')
      parts.forEach((part, i) => {
        const original = level.get(part)!
        const node = { ...original, children: new Map(original.children) }
        if (i === parts.length - 1) node.isExpanded = !node.isExpanded
        level.set(part, node)
        level = node.children
      })
      return { topicTree: newTree }
    })
  },

  clearTopic: (path) => {
    set((state) => {
      const newHistory = new Map(state.messageHistory)
      for (const msg of newHistory.get(path) ?? []) forget(msg.seq)
      newHistory.delete(path)
      return { messageHistory: newHistory }
    })
  },

  clearAll: () => {
    resetBuffers()
    set({
      topicTree: new Map(),
      messageHistory: new Map(),
      selectedTopic: null,
      totalTopics: 0,
      totalMessages: 0,
      messagesPerSecond: 0,
      warnings: [],
    })
  },

  resetCounts: () => {
    get().flush()
    set((state) => {
      const zero = (level: Tree): Tree =>
        new Map(Array.from(level, ([key, node]) => [key, { ...node, messageCount: 0, children: zero(node.children) }]))
      rateCounter = 0
      return { topicTree: zero(state.topicTree), totalMessages: 0, messagesPerSecond: 0 }
    })
  },

  setFilter: (text) => set({ filterText: text }),
}))
