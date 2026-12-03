export const MAX_PAYLOAD_BYTES = 1024 * 1024
const MAX_HEX_BYTES = 16 * 1024

export interface DecodedPayload {
  payload: string
  isBinary: boolean
  truncated: boolean
  size: number
}

function hexDump(bytes: Uint8Array): string {
  const lines: string[] = []
  for (let i = 0; i < bytes.length; i += 16) {
    lines.push(Array.from(bytes.subarray(i, i + 16), (b) => b.toString(16).padStart(2, '0')).join(' '))
  }
  return lines.join('\n')
}

/** Decodifica como UTF-8; si no es texto, devuelve un volcado hexadecimal. */
export function decodePayload(bytes: Uint8Array): DecodedPayload {
  const size = bytes.length
  const truncated = size > MAX_PAYLOAD_BYTES
  const slice = truncated ? bytes.subarray(0, MAX_PAYLOAD_BYTES) : bytes
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    // stream: true tolera un carácter partido por el recorte
    const text = decoder.decode(slice, { stream: truncated })
    if (!text.includes('\0')) return { payload: text, isBinary: false, truncated, size }
  } catch {
    // no es UTF-8 válido
  }
  return {
    payload: hexDump(bytes.subarray(0, MAX_HEX_BYTES)),
    isBinary: true,
    truncated: size > MAX_HEX_BYTES,
    size,
  }
}
