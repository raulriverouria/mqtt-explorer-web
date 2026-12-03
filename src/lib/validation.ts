// Validaciones del formulario. Devuelven un mensaje de error o null si es válido.

export function validateHost(host: string): string | null {
  const value = host.trim()
  if (!value) return 'Host is required'
  if (value.includes('://')) return 'Host must not include the protocol (use the Protocol field)'
  if (/[\s/?#@]/.test(value)) return 'Host must be a hostname or IP address (use the Path field for the path)'
  return null
}

export function validatePort(port: number): string | null {
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? null : 'Port must be between 1 and 65535'
}

export function validateKeepalive(keepalive: number): string | null {
  return Number.isInteger(keepalive) && keepalive >= 0 && keepalive <= 65535
    ? null
    : 'Keep Alive must be between 0 and 65535'
}

export function validateTopicFilter(filter: string): string | null {
  if (!filter) return 'Subscriptions cannot be empty'
  if (filter.includes('\0')) return 'Subscriptions cannot contain null characters'
  const levels = filter.split('/')
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i]
    if (level.includes('#') && (level !== '#' || i !== levels.length - 1)) {
      return `Invalid filter "${filter}": # must be the whole last level`
    }
    if (level.includes('+') && level !== '+') {
      return `Invalid filter "${filter}": + must be a whole level`
    }
  }
  return null
}

export function validatePublishTopic(topic: string): string | null {
  if (!topic) return 'Topic is required'
  if (/[#+\0]/.test(topic)) return 'Wildcards (# and +) are not allowed when publishing'
  return null
}

export function normalizePath(path: string): string {
  const value = path.trim()
  if (!value) return '/'
  return value.startsWith('/') ? value : `/${value}`
}

export function buildBrokerUrl(opts: { protocol: 'ws' | 'wss'; host: string; port: number; path: string }): string {
  const host = opts.host.trim()
  // Las direcciones IPv6 van entre corchetes
  const hostPart = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return `${opts.protocol}://${hostPart}:${opts.port}${normalizePath(opts.path)}`
}
