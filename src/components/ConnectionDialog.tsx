import React, { useState, useEffect } from 'react'
import { newProfile, useProfileStore } from '../store/profileStore'
import { useMqttStore } from '../store/mqttStore'
import { mqttBrowserClient } from '../lib/mqttClient'
import {
  normalizePath,
  validateHost,
  validateKeepalive,
  validatePort,
  validateTopicFilter,
} from '../lib/validation'
import type { ConnectionProfile, Protocol } from '../types'

interface ConnectionDialogProps {
  onClose: () => void
}

const DEFAULT_PORTS: Record<Protocol, number> = { ws: 8080, wss: 8443 }

const copyProfile = (p: ConnectionProfile): ConnectionProfile => ({ ...p, subscriptions: [...p.subscriptions] })

/** Perfil que se muestra al abrir el diálogo */
function initialProfile(): ConnectionProfile {
  const { profiles, activeProfileId } = useProfileStore.getState()
  const profile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0]
  return profile ? copyProfile(profile) : newProfile()
}

function validate(p: ConnectionProfile): string | null {
  return (
    validateHost(p.host) ??
    validatePort(p.port) ??
    validateKeepalive(p.keepalive) ??
    p.subscriptions.map(validateTopicFilter).find((e) => e !== null) ??
    null
  )
}

export default function ConnectionDialog({ onClose }: ConnectionDialogProps) {
  const profiles = useProfileStore((s) => s.profiles)
  const saveProfile = useProfileStore((s) => s.saveProfile)
  const deleteProfile = useProfileStore((s) => s.deleteProfile)
  const setActive = useProfileStore((s) => s.setActive)
  const status = useMqttStore((s) => s.statusInfo.status)

  // El formulario solo se inicializa al montar: no debe reaccionar a los cambios del store
  const [form, setForm] = useState<ConnectionProfile>(initialProfile)
  const [error, setError] = useState<string | null>(() => {
    const info = useMqttStore.getState().statusInfo
    return info.status === 'error' ? info.error ?? 'Connection error' : null
  })

  const connecting = status === 'connecting'
  const insecurePage = window.location.protocol === 'https:' && form.protocol === 'ws'

  const update = (changes: Partial<ConnectionProfile>) => setForm((prev) => ({ ...prev, ...changes }))

  const close = () => {
    if (connecting) mqttBrowserClient.disconnect()
    onClose()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const handleProtocolChange = (protocol: Protocol) => {
    // Solo se cambia el puerto si era el habitual del otro protocolo
    const other: Protocol = protocol === 'ws' ? 'wss' : 'ws'
    update({ protocol, port: form.port === DEFAULT_PORTS[other] ? DEFAULT_PORTS[protocol] : form.port })
  }

  const handleSubChange = (idx: number, value: string) => {
    update({ subscriptions: form.subscriptions.map((s, i) => (i === idx ? value : s)) })
  }

  const handleRemoveSub = (idx: number) => {
    const subs = form.subscriptions.filter((_, i) => i !== idx)
    update({ subscriptions: subs.length ? subs : ['#'] })
  }

  /** Valida, normaliza y guarda el perfil. Devuelve null si hay errores. */
  const commit = (): ConnectionProfile | null => {
    const profile = { ...form, host: form.host.trim(), path: normalizePath(form.path) }
    const problem = validate(profile)
    setError(problem)
    if (problem) return null
    setForm(profile)
    saveProfile(profile)
    setActive(profile.id)
    return profile
  }

  const select = (profile: ConnectionProfile) => {
    setForm(copyProfile(profile))
    setActive(profile.id)
    setError(null)
  }

  const handleCreateNew = () => {
    setForm(newProfile())
    setActive(null)
    setError(null)
  }

  const handleDelete = (profile: ConnectionProfile) => {
    if (!window.confirm(`Delete the connection "${profile.name}"?`)) return
    deleteProfile(profile.id)
    if (profile.id === form.id) {
      const next = useProfileStore.getState().profiles[0]
      if (next) select(next)
      else handleCreateNew()
    }
  }

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault()
    const profile = commit()
    if (!profile) return

    const store = useMqttStore.getState()
    store.clearAll()
    store.setReadOnly(profile.readOnly)

    const result = await mqttBrowserClient.connect(profile)
    if (result.success) onClose()
    else if (!result.cancelled) setError(result.error ?? 'Failed to connect')
  }

  return (
    <div className="dialog-overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Connect to Broker">
        <div className="dialog-header">
          <span className="dialog-title">Connect to Broker</span>
          <button type="button" className="btn btn-ghost btn-icon" onClick={close} aria-label="Close">
            <svg style={{ width: 16, height: 16 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="dialog-body">
          {/* Profiles list */}
          <div className="dialog-profiles">
            <div className="dialog-profiles-title">Saved Connections</div>
            {profiles.map((p) => (
              <div key={p.id} className={`profile-item ${form.id === p.id ? 'active' : ''}`}>
                <button type="button" className="profile-select" onClick={() => select(p)}>
                  <span className="profile-name">{p.name}</span>
                  <span className="profile-host">{p.host}</span>
                </button>
                <button
                  type="button"
                  className="profile-delete"
                  onClick={() => handleDelete(p)}
                  aria-label={`Delete ${p.name}`}
                >
                  <svg style={{ width: 12, height: 12 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                  </svg>
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ width: '100%', marginTop: 8 }}
              onClick={handleCreateNew}
            >
              + New Profile
            </button>
          </div>

          {/* Form */}
          <form id="connect-form" className="dialog-form" onSubmit={handleConnect}>
            <label className="form-field">
              <span className="form-label">Profile Name</span>
              <input
                type="text"
                className="form-input"
                value={form.name}
                onChange={(e) => update({ name: e.target.value })}
                placeholder="e.g. Local Mosquitto"
                required
              />
            </label>

            <div className="form-row form-row-3">
              <label className="form-field">
                <span className="form-label">Host</span>
                <input
                  type="text"
                  className="form-input mono"
                  value={form.host}
                  onChange={(e) => update({ host: e.target.value })}
                  placeholder="broker.hivemq.com"
                  required
                />
              </label>
              <label className="form-field">
                <span className="form-label">Protocol</span>
                <select
                  className="form-select"
                  value={form.protocol}
                  onChange={(e) => handleProtocolChange(e.target.value as Protocol)}
                >
                  <option value="ws">ws://</option>
                  <option value="wss">wss://</option>
                </select>
              </label>
              <label className="form-field">
                <span className="form-label">Port</span>
                <input
                  type="number"
                  className="form-input mono"
                  value={form.port || ''}
                  onChange={(e) => update({ port: Number(e.target.value) })}
                  min={1}
                  max={65535}
                  required
                />
              </label>
            </div>

            <label className="form-field">
              <span className="form-label">WebSocket Path</span>
              <input
                type="text"
                className="form-input mono"
                value={form.path}
                onChange={(e) => update({ path: e.target.value })}
                placeholder="/mqtt"
              />
            </label>

            <div className="form-row form-row-2">
              <label className="form-field">
                <span className="form-label">Username</span>
                <input
                  type="text"
                  className="form-input"
                  autoComplete="off"
                  value={form.username}
                  onChange={(e) => update({ username: e.target.value })}
                  placeholder="Optional"
                />
              </label>
              <label className="form-field">
                <span className="form-label">Password</span>
                <input
                  type="password"
                  className="form-input"
                  autoComplete="off"
                  value={form.password}
                  onChange={(e) => update({ password: e.target.value })}
                  placeholder="Optional"
                />
              </label>
            </div>

            <label className="check-row">
              <input
                type="checkbox"
                checked={form.rememberPassword}
                onChange={(e) => update({ rememberPassword: e.target.checked })}
              />
              <span>Remember password (stored unencrypted in this browser)</span>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={form.readOnly}
                onChange={(e) => update({ readOnly: e.target.checked })}
              />
              <span>Read-only (disable publishing and clearing retained messages)</span>
            </label>

            <div className="form-row form-row-2">
              <label className="form-field">
                <span className="form-label">Client ID</span>
                <input
                  type="text"
                  className="form-input mono"
                  value={form.clientId}
                  onChange={(e) => update({ clientId: e.target.value })}
                  placeholder="auto-generated"
                />
              </label>
              <label className="form-field">
                <span className="form-label">MQTT Version</span>
                <select
                  className="form-select"
                  value={form.mqttVersion}
                  onChange={(e) => update({ mqttVersion: e.target.value === '5' ? 5 : 4 })}
                >
                  <option value={4}>v3.1.1</option>
                  <option value={5}>v5.0</option>
                </select>
              </label>
            </div>

            <label className="form-field">
              <span className="form-label">Keep Alive (s)</span>
              <input
                type="number"
                className="form-input mono"
                value={form.keepalive}
                onChange={(e) => update({ keepalive: Number(e.target.value) })}
                min={0}
                max={65535}
              />
            </label>

            {insecurePage && (
              <div className="banner banner-warning">
                <span>Esta página se sirve por HTTPS y el navegador bloqueará conexiones ws://. Usa wss://.</span>
              </div>
            )}
            {form.protocol === 'ws' && form.password && (
              <div className="banner banner-warning">
                <span>Con ws:// el usuario y la contraseña viajan sin cifrar.</span>
              </div>
            )}

            {/* Info banner about WebSocket */}
            <div className="banner banner-info">
              <svg style={{ width: 14, height: 14, flexShrink: 0 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
              <span>
                El navegador solo soporta conexiones WebSocket. En wss:// el certificado del broker lo valida el
                navegador, y los certificados de cliente (mTLS) deben instalarse en el sistema o en el navegador.
              </span>
            </div>

            <div className="divider" />

            <div className="form-field">
              <span className="form-label">Subscriptions</span>
              <div className="subs-list">
                {form.subscriptions.map((sub, idx) => (
                  <div key={idx} className="subs-item">
                    <input
                      type="text"
                      className="form-input mono"
                      aria-label={`Subscription ${idx + 1}`}
                      value={sub}
                      onChange={(e) => handleSubChange(idx, e.target.value)}
                      placeholder="#"
                      required
                    />
                    {form.subscriptions.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-outline btn-icon"
                        onClick={() => handleRemoveSub(idx)}
                        aria-label="Remove subscription"
                      >
                        <svg style={{ width: 12, height: 12 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="subs-add-btn"
                  onClick={() => update({ subscriptions: [...form.subscriptions, '#'] })}
                >
                  + Add Topic Subscription
                </button>
              </div>
            </div>
          </form>
        </div>

        {error && (
          <div className="banner banner-error dialog-error" role="alert">
            <svg style={{ width: 14, height: 14, flexShrink: 0 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <div className="dialog-footer">
          <div className="dialog-footer-left">
            <button type="button" className="btn btn-outline" onClick={commit} disabled={connecting}>
              Save
            </button>
          </div>
          <div className="dialog-footer-right">
            <button type="button" className="btn btn-outline" onClick={close}>
              Cancel
            </button>
            <button type="submit" form="connect-form" className="btn btn-primary" disabled={connecting}>
              {connecting ? 'Connecting...' : 'Connect'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
