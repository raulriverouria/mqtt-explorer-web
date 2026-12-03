import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MqttMessage } from '../types'

const storage = vi.hoisted(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  // Perfiles tal y como los dejaba la versión anterior, con una clave filtrada
  data.set(
    'mqtt-explorer-profiles',
    JSON.stringify([
      { id: 'a', name: 'A', host: 'broker.emqx.io', port: 8084, useTls: true, password: 'p', tlsKey: 'SECRET-KEY', mqttVersion: 3 },
      { id: 'b', name: 'B', host: 'casa', port: 9001, useTls: false, password: '' },
    ])
  )
  return data
})

import { newProfile, useProfileStore } from './profileStore'
import { findNode, LIMITS, useMqttStore } from './mqttStore'

const stored = () => storage.get('mqtt-explorer-profiles')!

describe('profileStore', () => {
  it('limpia las claves guardadas por versiones anteriores y migra los campos', () => {
    expect(stored()).not.toContain('SECRET-KEY')
    const [a, b] = useProfileStore.getState().profiles
    expect(a).toMatchObject({ protocol: 'wss', path: '/mqtt', rememberPassword: true, readOnly: true, mqttVersion: 4 })
    expect(b).toMatchObject({ protocol: 'ws', path: '/', rememberPassword: false })
  })

  it('mantiene useTls para que una versión anterior pueda leer los perfiles', () => {
    expect(JSON.parse(stored()).map((p: { useTls: boolean }) => p.useTls)).toEqual([true, false])
  })

  it('no persiste la contraseña salvo que se pida, tampoco al borrar otro perfil', () => {
    const { saveProfile, deleteProfile } = useProfileStore.getState()
    saveProfile({ ...newProfile(), id: 'c', password: 'TOPSECRET' })
    expect(stored()).not.toContain('TOPSECRET')
    deleteProfile('b')
    expect(stored()).not.toContain('TOPSECRET')
    expect(useProfileStore.getState().profiles.find((p) => p.id === 'c')?.password).toBe('TOPSECRET')
  })
})

let seq = 0
const message = (topic: string, payload = 'x'): MqttMessage => ({
  seq: ++seq, topic, payload, isBinary: false, truncated: false, size: payload.length, qos: 0, retain: false, timestamp: 0,
})

function receive(...messages: MqttMessage[]) {
  const store = useMqttStore.getState()
  messages.forEach(store.enqueueMessage)
  store.flush()
  return useMqttStore.getState()
}

describe('mqttStore', () => {
  beforeEach(() => useMqttStore.getState().clearAll())

  it('cuenta topics reales, no niveles intermedios', () => {
    const state = receive(message('a/b/c'), message('a/b/c'), message('a/d'))
    expect(state.totalTopics).toBe(2)
    expect(state.totalMessages).toBe(3)
    expect(findNode(state.topicTree, 'a')).toMatchObject({ topicCount: 2, messageCount: 3 })
  })

  it('solo cambia la identidad de los nodos afectados', () => {
    const before = receive(message('a/b'), message('z/y'))
    const untouched = findNode(before.topicTree, 'z')
    const changed = findNode(before.topicTree, 'a')!
    const after = receive(message('a/b'))
    expect(findNode(after.topicTree, 'z')).toBe(untouched)
    expect(findNode(after.topicTree, 'a')).not.toBe(changed)
    expect(changed.messageCount).toBe(1)
  })

  it('distingue un nivel vacío inicial', () => {
    const state = receive(message('/lead/t'))
    expect(findNode(state.topicTree, '')?.fullPath).toBe('')
    expect(findNode(state.topicTree, '/lead/t')?.latestMessage).toBeDefined()
  })

  it('limita el historial por topic y en total', () => {
    const state = receive(...Array.from({ length: LIMITS.historyPerTopic + 5 }, () => message('t')))
    expect(state.messageHistory.get('t')).toHaveLength(LIMITS.historyPerTopic)

    useMqttStore.getState().clearAll()
    const big = 'x'.repeat(LIMITS.historyChars / 4)
    const limited = receive(...['a', 'b', 'c', 'd', 'e'].map((t) => message(t, big)))
    expect(limited.messageHistory.has('a')).toBe(false)
    expect(limited.messageHistory.has('e')).toBe(true)
    expect(findNode(limited.topicTree, 'a')?.latestMessage).toBeDefined()
  })

  it('anota cuándo llega cada mensaje para resaltar la fila visible', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(1_000)
      receive(message('casa'), message('casa/cocina/temperatura'))
      vi.setSystemTime(5_000)
      const { topicTree } = receive(message('casa/cocina/temperatura'))
      const casa = findNode(topicTree, 'casa')!
      const cocina = findNode(topicTree, 'casa/cocina')!
      const leaf = findNode(topicTree, 'casa/cocina/temperatura')!

      // Todo el camino sabe que ha llegado algo por debajo
      expect([casa, cocina, leaf].map((n) => n.lastSubtreeMessage)).toEqual([5_000, 5_000, 5_000])
      // Solo el topic que recibe el mensaje lo anota como propio
      expect([casa, cocina, leaf].map((n) => n.lastOwnMessage)).toEqual([1_000, undefined, 5_000])
    } finally {
      vi.useRealTimers()
    }
  })

  it('descarta los mensajes pendientes al limpiar', () => {
    useMqttStore.getState().enqueueMessage(message('old'))
    useMqttStore.getState().clearAll()
    useMqttStore.getState().flush()
    expect(useMqttStore.getState().totalMessages).toBe(0)
  })
})
