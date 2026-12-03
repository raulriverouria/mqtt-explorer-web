import { create } from 'zustand'
import type { ConnectionProfile } from '../types'
import { normalizePath } from '../lib/validation'

const STORAGE_KEY = 'mqtt-explorer-profiles'

/** Brokers públicos cuyo endpoint WebSocket exige la ruta /mqtt */
const HOSTS_REQUIRING_MQTT_PATH = new Set(['broker.hivemq.com', 'broker.emqx.io'])

export function newProfile(): ConnectionProfile {
  return {
    // crypto.randomUUID no está disponible sirviendo por HTTP
    id: `profile-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    name: 'New Connection',
    host: 'broker.hivemq.com',
    port: 8884,
    protocol: 'wss',
    path: '/mqtt',
    clientId: '',
    username: '',
    password: '',
    rememberPassword: false,
    readOnly: true,
    mqttVersion: 4,
    keepalive: 60,
    subscriptions: ['#'],
  }
}

function defaultProfiles(): ConnectionProfile[] {
  const base = newProfile()
  return [
    { ...base, id: 'mosquitto-test', name: 'Mosquitto Test Broker (WebSocket)', host: 'test.mosquitto.org', port: 8081, path: '/' },
    { ...base, id: 'hivemq-public', name: 'HiveMQ Public Broker (WebSocket)', host: 'broker.hivemq.com', port: 8884 },
    { ...base, id: 'emqx-public', name: 'EMQX Public Broker (WebSocket)', host: 'broker.emqx.io', port: 8084 },
  ]
}

/**
 * Convierte un perfil guardado (de esta versión o anteriores) al formato actual.
 * Solo se copian los campos conocidos: así desaparecen de localStorage los
 * certificados y claves privadas que versiones anteriores pudieron guardar.
 */
export function normalizeProfile(raw: Record<string, unknown>): ConnectionProfile {
  const base = newProfile()
  const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback)
  const number = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback

  const host = text(raw.host, base.host)
  const password = text(raw.password, '')
  // Las versiones anteriores conectaban según useTls y siempre a la ruta "/"
  const protocol = typeof raw.useTls === 'boolean'
    ? (raw.useTls ? 'wss' : 'ws')
    : raw.protocol === 'ws' ? 'ws' : 'wss'
  const path = typeof raw.path === 'string'
    ? normalizePath(raw.path)
    : HOSTS_REQUIRING_MQTT_PATH.has(host) ? '/mqtt' : '/'
  const subscriptions = Array.isArray(raw.subscriptions)
    ? raw.subscriptions.filter((s): s is string => typeof s === 'string' && s !== '')
    : []

  return {
    id: text(raw.id, '') || base.id,
    name: text(raw.name, base.name),
    host,
    port: number(raw.port, base.port),
    protocol,
    path,
    clientId: text(raw.clientId, ''),
    username: text(raw.username, ''),
    password,
    // Los perfiles que ya tenían contraseña guardada la conservan
    rememberPassword: typeof raw.rememberPassword === 'boolean' ? raw.rememberPassword : password !== '',
    readOnly: typeof raw.readOnly === 'boolean' ? raw.readOnly : true,
    mqttVersion: raw.mqttVersion === 5 ? 5 : 4,
    keepalive: number(raw.keepalive, base.keepalive),
    subscriptions: subscriptions.length ? subscriptions : ['#'],
  }
}

/** Único punto de escritura en localStorage */
function persist(profiles: ConnectionProfile[]) {
  try {
    const safe = profiles.map((p) => ({
      ...p,
      password: p.rememberPassword ? p.password : '',
      // Las versiones anteriores eligen ws/wss por este campo: permite volver atrás
      useTls: p.protocol === 'wss',
    }))
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe))
  } catch (err) {
    console.error('Could not save the connection profiles:', err)
  }
}

export function loadProfiles(): ConnectionProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultProfiles()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return defaultProfiles()
    const profiles = parsed
      .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
      .map(normalizeProfile)
    // Reescribir inmediatamente para eliminar datos sensibles antiguos
    persist(profiles)
    return profiles
  } catch {
    return defaultProfiles()
  }
}

interface ProfileStore {
  profiles: ConnectionProfile[]
  activeProfileId: string | null
  saveProfile: (profile: ConnectionProfile) => void
  deleteProfile: (id: string) => void
  setActive: (id: string | null) => void
}

export const useProfileStore = create<ProfileStore>((set, get) => ({
  profiles: loadProfiles(),
  activeProfileId: null,

  saveProfile: (profile) => {
    const profiles = get().profiles
    const exists = profiles.some((p) => p.id === profile.id)
    const updated = exists
      ? profiles.map((p) => (p.id === profile.id ? profile : p))
      : [...profiles, profile]
    persist(updated)
    set({ profiles: updated })
  },

  deleteProfile: (id) => {
    const updated = get().profiles.filter((p) => p.id !== id)
    persist(updated)
    set({ profiles: updated })
  },

  setActive: (id) => set({ activeProfileId: id }),
}))
