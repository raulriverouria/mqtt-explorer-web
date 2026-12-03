import mqtt, { type MqttClient as MqttJsClient, type IClientOptions } from 'mqtt'
import type { ConnectionProfile, MqttMessage, Qos, StatusInfo } from '../types'
import { decodePayload } from './payload'
import { buildBrokerUrl, validatePublishTopic } from './validation'

export type ConnectionOptions = Omit<ConnectionProfile, 'id' | 'name' | 'rememberPassword'>

export interface Result {
  success: boolean
  error?: string
  /** El intento fue anulado por el usuario o por otra conexión */
  cancelled?: boolean
}

export type MessageCallback = (msg: MqttMessage) => void
export type StatusCallback = (status: StatusInfo) => void
export type WarningCallback = (warning: string) => void

const CONNECT_TIMEOUT_MS = 12000
/** Códigos CONNACK con los que no tiene sentido reintentar (MQTT 3.1.1 y 5) */
const FATAL_CONNACK_CODES = new Set([1, 2, 4, 5, 132, 133, 134, 135, 138, 140])

/**
 * Wrapper sobre mqtt.js que funciona íntegramente en el navegador.
 *
 * En el navegador solo se pueden usar conexiones WebSocket (ws:// o wss://),
 * por lo que el broker debe exponer un endpoint WebSocket. El TLS de wss://
 * (incluidos los certificados de cliente) lo gestiona el propio navegador.
 *
 * Ciclo de vida:
 *  - Si falla el primer intento de conexión, se abandona (sin reintentos).
 *  - Si se pierde una conexión ya establecida, mqtt.js reintenta y se emite
 *    "reconnecting" hasta que vuelve, o hasta que el usuario desconecta.
 */
class MqttBrowserClient {
  private client: MqttJsClient | null = null
  private cancelPending: (() => void) | null = null
  private readOnly = true
  private brokerUrl = ''
  private seq = 0
  private messageCallbacks = new Set<MessageCallback>()
  private statusCallbacks = new Set<StatusCallback>()
  private warningCallbacks = new Set<WarningCallback>()

  connect(opts: ConnectionOptions): Promise<Result> {
    this.teardown()

    const url = buildBrokerUrl(opts)
    this.brokerUrl = url
    this.readOnly = opts.readOnly

    const clientOptions: IClientOptions = {
      clientId: opts.clientId || `mqtt-explorer-${Math.random().toString(16).slice(2, 10)}`,
      clean: true,
      keepalive: opts.keepalive,
      reconnectPeriod: 3000,
      connectTimeout: 10000,
      protocolVersion: opts.mqttVersion,
    }
    if (opts.username) clientOptions.username = opts.username
    if (opts.password) clientOptions.password = opts.password

    this.emitStatus({ status: 'connecting', brokerUrl: url })

    return new Promise((resolve) => {
      let client: MqttJsClient
      try {
        client = mqtt.connect(url, clientOptions)
      } catch (err: unknown) {
        const error = err instanceof Error ? err.message : String(err)
        this.emitStatus({ status: 'error', brokerUrl: url, error })
        resolve({ success: false, error })
        return
      }
      this.client = client

      let settled = false
      let everConnected = false
      let lastError: string | undefined

      const finish = (result: Result) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        this.cancelPending = null
        resolve(result)
      }
      // Los eventos de un cliente ya sustituido se ignoran
      const isCurrent = () => this.client === client
      const fail = (error: string) => {
        if (!isCurrent()) return
        this.client = null
        client.end(true)
        this.emitStatus({ status: 'error', brokerUrl: url, error })
        finish({ success: false, error })
      }

      this.cancelPending = () => finish({ success: false, cancelled: true })
      const timeout = setTimeout(() => fail(lastError ?? 'Connection timeout'), CONNECT_TIMEOUT_MS)

      client.on('connect', () => {
        if (!isCurrent()) return
        const firstTime = !everConnected
        everConnected = true
        lastError = undefined
        this.emitStatus({ status: 'connected', brokerUrl: url })
        // Al reconectar, mqtt.js vuelve a suscribirse por sí mismo
        if (firstTime) this.subscribeAll(client, opts.subscriptions)
        finish({ success: true })
      })

      client.on('error', (err: Error & { code?: number | string }) => {
        if (!isCurrent()) return
        lastError = err.message || 'Connection error'
        if (!everConnected || (typeof err.code === 'number' && FATAL_CONNACK_CODES.has(err.code))) {
          fail(lastError)
        }
      })

      client.on('close', () => {
        if (!isCurrent()) return
        if (!everConnected) {
          fail(lastError ?? 'Could not connect to the broker (check host, port, protocol and path)')
        } else {
          this.emitStatus({ status: 'reconnecting', brokerUrl: url, error: lastError })
        }
      })

      client.on('message', (topic, payload, packet) => {
        if (!isCurrent()) return
        const msg: MqttMessage = {
          seq: ++this.seq,
          topic,
          ...decodePayload(payload),
          qos: packet.qos,
          retain: packet.retain,
          timestamp: Date.now(),
        }
        this.messageCallbacks.forEach((cb) => cb(msg))
      })
    })
  }

  /** Cierra la conexión (o anula el intento en curso) a petición del usuario */
  disconnect(): void {
    this.teardown()
    this.emitStatus({ status: 'disconnected', brokerUrl: '' })
  }

  publish(args: { topic: string; payload: string; qos: Qos; retain: boolean }): Promise<Result> {
    const client = this.client
    const error = this.readOnly
      ? 'This connection is read-only'
      : !client?.connected
        ? 'Not connected'
        : validatePublishTopic(args.topic)
    if (error || !client) return Promise.resolve({ success: false, error: error ?? 'Not connected' })

    return new Promise((resolve) => {
      client.publish(args.topic, args.payload, { qos: args.qos, retain: args.retain }, (err) => {
        if (err) resolve({ success: false, error: err.message })
        else resolve({ success: true })
      })
    })
  }

  onMessage(cb: MessageCallback): () => void {
    this.messageCallbacks.add(cb)
    return () => { this.messageCallbacks.delete(cb) }
  }

  onStatus(cb: StatusCallback): () => void {
    this.statusCallbacks.add(cb)
    return () => { this.statusCallbacks.delete(cb) }
  }

  onWarning(cb: WarningCallback): () => void {
    this.warningCallbacks.add(cb)
    return () => { this.warningCallbacks.delete(cb) }
  }

  get currentBrokerUrl(): string {
    return this.brokerUrl
  }

  private subscribeAll(client: MqttJsClient, subscriptions: string[]) {
    const filters = subscriptions.length ? subscriptions : ['#']
    for (const filter of filters) {
      // El callback recibe error también cuando el SUBACK deniega la suscripción
      client.subscribe(filter, { qos: 1 }, (err) => {
        if (err && this.client === client) {
          this.warningCallbacks.forEach((cb) => cb(`Subscription to "${filter}" failed: ${err.message}`))
        }
      })
    }
  }

  private teardown() {
    const client = this.client
    this.client = null
    this.cancelPending?.()
    client?.end(true)
  }

  private emitStatus(status: StatusInfo) {
    this.statusCallbacks.forEach((cb) => cb(status))
  }
}

// Singleton
export const mqttBrowserClient = new MqttBrowserClient()
