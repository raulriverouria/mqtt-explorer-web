export type Protocol = 'ws' | 'wss'
export type Qos = 0 | 1 | 2

export interface ConnectionProfile {
  id: string
  name: string
  host: string
  port: number
  protocol: Protocol
  /** Ruta del endpoint WebSocket (p. ej. "/mqtt") */
  path: string
  clientId: string
  username: string
  password: string
  /** Si es false, la contraseña solo se mantiene en memoria */
  rememberPassword: boolean
  /** Impide publicar y borrar mensajes retenidos */
  readOnly: boolean
  mqttVersion: 4 | 5
  keepalive: number
  subscriptions: string[]
}

export interface MqttMessage {
  /** Identificador secuencial local, usado como clave estable */
  seq: number
  topic: string
  /** Texto UTF-8, o volcado hexadecimal si el payload es binario */
  payload: string
  isBinary: boolean
  /** El payload superaba el límite y se ha recortado */
  truncated: boolean
  /** Tamaño original en bytes */
  size: number
  qos: Qos
  retain: boolean
  timestamp: number
}

export interface TopicNode {
  name: string          // solo el segmento, p. ej. "temperature"
  fullPath: string      // topic completo, p. ej. "home/kitchen/temperature"
  children: Map<string, TopicNode>
  latestMessage?: MqttMessage
  /** Mensajes recibidos por este nodo y sus descendientes */
  messageCount: number
  /** Descendientes que han recibido algún mensaje */
  topicCount: number
  isExpanded: boolean
  /** Cuándo llegó el último mensaje de este mismo topic (ms) */
  lastOwnMessage?: number
  /** Cuándo llegó el último mensaje de este topic o de un descendiente (ms) */
  lastSubtreeMessage?: number
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'

export interface StatusInfo {
  status: ConnectionStatus
  brokerUrl: string
  error?: string
}
