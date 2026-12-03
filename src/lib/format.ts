// Formateo y resaltado de payloads. Produce tokens (texto + clase CSS) que React
// pinta como elementos: nunca se genera HTML a partir de datos del broker.

export type ViewFormat = 'json' | 'xml' | 'raw'

export interface Token {
  text: string
  cls?: string
}

/** Por encima de este tamaño no se resalta (demasiados nodos en el DOM) */
const MAX_HIGHLIGHT_CHARS = 100_000
const MAX_DEPTH = 100

function isValidJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/**
 * Reindenta un JSON sin reinterpretarlo: los números, cadenas, claves duplicadas
 * y su orden se conservan exactamente como llegaron.
 */
export function formatJson(source: string): Token[] | null {
  const text = source.trim()
  if (text.length > MAX_HIGHLIGHT_CHARS || !isValidJson(text)) return null

  const lexemes = text.match(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? []
  const tokens: Token[] = []
  let depth = 0
  const newline = () => tokens.push({ text: '\n' + '  '.repeat(depth) })

  for (let i = 0; i < lexemes.length; i++) {
    const lex = lexemes[i]
    if (lex === '{' || lex === '[') {
      tokens.push({ text: lex })
      const close = lex === '{' ? '}' : ']'
      if (lexemes[i + 1] === close) {
        tokens.push({ text: close })
        i++
      } else {
        if (++depth > MAX_DEPTH) return null
        newline()
      }
    } else if (lex === '}' || lex === ']') {
      depth--
      newline()
      tokens.push({ text: lex })
    } else if (lex === ',') {
      tokens.push({ text: ',' })
      newline()
    } else if (lex === ':') {
      tokens.push({ text: ': ' })
    } else if (lex.startsWith('"')) {
      tokens.push({ text: lex, cls: lexemes[i + 1] === ':' ? 'json-key' : 'json-string' })
    } else if (lex === 'true' || lex === 'false') {
      tokens.push({ text: lex, cls: 'json-bool' })
    } else if (lex === 'null') {
      tokens.push({ text: lex, cls: 'json-null' })
    } else {
      tokens.push({ text: lex, cls: 'json-number' })
    }
  }
  return tokens
}

type XmlPart = { kind: 'open' | 'close' | 'single' | 'text'; value: string }

/** Divide un XML en etiquetas y texto en tiempo lineal. */
function splitXml(xml: string): XmlPart[] {
  const parts: XmlPart[] = []
  let i = 0
  while (i < xml.length) {
    if (xml[i] !== '<') {
      const next = xml.indexOf('<', i)
      const end = next < 0 ? xml.length : next
      const value = xml.slice(i, end)
      if (value.trim()) parts.push({ kind: 'text', value })
      i = end
      continue
    }

    let end = -1
    const delimiter = xml.startsWith('<!--', i) ? '-->' : xml.startsWith('<![CDATA[', i) ? ']]>' : null
    if (delimiter) {
      const found = xml.indexOf(delimiter, i)
      if (found >= 0) end = found + delimiter.length
    } else {
      let quote = ''
      for (let j = i + 1; j < xml.length; j++) {
        const c = xml[j]
        if (quote) {
          if (c === quote) quote = ''
        } else if (c === '"' || c === "'") {
          quote = c
        } else if (c === '>') {
          end = j + 1
          break
        }
      }
    }
    if (end < 0) {
      parts.push({ kind: 'text', value: xml.slice(i) })
      break
    }

    const value = xml.slice(i, end)
    const kind = value.startsWith('</')
      ? 'close'
      : value.startsWith('<!') || value.startsWith('<?') || value.endsWith('/>')
        ? 'single'
        : 'open'
    parts.push({ kind, value })
    i = end
  }
  return parts
}

function highlightTag(tag: string): Token[] {
  const head = /^(<\/?)([\w:.-]+)/.exec(tag)
  if (!head) return [{ text: tag, cls: 'xml-bracket' }]

  const tokens: Token[] = [
    { text: head[1], cls: 'xml-bracket' },
    { text: head[2], cls: 'xml-tag' },
  ]
  const rest = tag.slice(head[0].length)
  const attr = /([^\s=/>"']+)(\s*=\s*)("[^"]*"|'[^']*')/g
  let last = 0
  for (let m = attr.exec(rest); m; m = attr.exec(rest)) {
    tokens.push({ text: rest.slice(last, m.index) })
    tokens.push({ text: m[1], cls: 'xml-attr-name' }, { text: m[2] }, { text: m[3], cls: 'xml-attr-value' })
    last = attr.lastIndex
  }
  tokens.push({ text: rest.slice(last), cls: 'xml-bracket' })
  return tokens
}

export function formatXml(source: string): Token[] | null {
  const text = source.trim()
  if (text.length > MAX_HIGHLIGHT_CHARS || !text.startsWith('<')) return null

  const parts = splitXml(text)
  const tokens: Token[] = []
  let depth = 0
  const startLine = () => {
    const prefix = (tokens.length ? '\n' : '') + '  '.repeat(Math.min(depth, MAX_DEPTH))
    if (prefix) tokens.push({ text: prefix })
  }

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part.kind === 'text') {
      startLine()
      tokens.push({ text: part.value.trim(), cls: 'xml-text' })
      continue
    }
    if (part.kind === 'close') depth = Math.max(0, depth - 1)
    startLine()
    tokens.push(...highlightTag(part.value))
    if (part.kind === 'open') {
      // <a>texto</a> se mantiene en una sola línea y sin tocar el texto
      if (parts[i + 1]?.kind === 'text' && parts[i + 2]?.kind === 'close') {
        tokens.push({ text: parts[i + 1].value, cls: 'xml-text' }, ...highlightTag(parts[i + 2].value))
        i += 2
      } else {
        depth++
      }
    }
  }
  return tokens
}

export function detectFormat(payload: string): ViewFormat {
  const text = payload.trim()
  if ((text.startsWith('{') || text.startsWith('[')) && isValidJson(text)) return 'json'
  if (text.startsWith('<') && text.endsWith('>') && (text.includes('</') || text.includes('/>'))) return 'xml'
  return 'raw'
}

/** Vista previa de una línea para el árbol */
export function previewPayload(payload: string, max = 30): string {
  const line = payload.slice(0, max * 4).replace(/\s+/g, ' ').trim()
  return line.length > max || payload.length > max * 4 ? `${line.slice(0, max)}...` : line
}
