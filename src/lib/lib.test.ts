import { describe, expect, it } from 'vitest'
import { diffStrings } from './diff'
import { detectFormat, formatJson, formatXml, Token } from './format'
import { decodePayload, MAX_PAYLOAD_BYTES } from './payload'
import { buildBrokerUrl, validateHost, validatePublishTopic, validateTopicFilter } from './validation'

const text = (tokens: Token[] | null) => tokens?.map((t) => t.text).join('')

describe('formatJson', () => {
  it('conserva los números tal y como llegaron', () => {
    expect(text(formatJson('{"id":9007199254740993,"v":1.0,"e":1E+2}'))).toBe(
      '{\n  "id": 9007199254740993,\n  "v": 1.0,\n  "e": 1E+2\n}'
    )
  })

  it('conserva claves duplicadas, escapes y contenedores vacíos', () => {
    expect(text(formatJson('{"a":"\\u00e9 \\" {,}","a":[],"b":{}}'))).toBe(
      '{\n  "a": "\\u00e9 \\" {,}",\n  "a": [],\n  "b": {}\n}'
    )
  })

  it('rechaza lo que no es JSON y el anidamiento excesivo', () => {
    expect(formatJson('{a:1}')).toBeNull()
    expect(formatJson('['.repeat(500) + ']'.repeat(500))).toBeNull()
  })
})

describe('formatXml', () => {
  it('indenta sin alterar el texto de los elementos', () => {
    expect(text(formatXml('<a><b x="1>2"> hola </b><c/></a>'))).toBe('<a>\n  <b x="1>2"> hola </b>\n  <c/>\n</a>')
  })

  it('tarda un tiempo lineal con entradas malformadas', () => {
    const start = Date.now()
    formatXml('<!--'.repeat(20_000))
    detectFormat('<a'.repeat(200_000) + '</a>')
    expect(Date.now() - start).toBeLessThan(1000)
  })
})

describe('decodePayload', () => {
  it('muestra en hexadecimal lo que no es texto', () => {
    const result = decodePayload(new Uint8Array([0xff, 0x00, 0x10]))
    expect(result).toMatchObject({ isBinary: true, payload: 'ff 00 10', size: 3 })
  })

  it('recorta los payloads enormes sin romper el último carácter', () => {
    const bytes = new TextEncoder().encode('a' + 'ñ'.repeat(MAX_PAYLOAD_BYTES))
    const result = decodePayload(bytes)
    expect(result).toMatchObject({ isBinary: false, truncated: true })
    expect(result.payload.endsWith('ñ')).toBe(true)
  })
})

describe('diffStrings', () => {
  it('marca solo lo que cambia', () => {
    expect(diffStrings('{"t":21,"h":40}', '{"t":22,"h":40}')).toEqual([
      { type: 'unchanged', value: '{"t":' },
      { type: 'removed', value: '21' },
      { type: 'added', value: '22' },
      { type: 'unchanged', value: ',"h":40}' },
    ])
  })

  it('renuncia cuando comparar sería demasiado costoso', () => {
    expect(diffStrings('a '.repeat(900), 'b '.repeat(900))).toBeNull()
  })
})

describe('validaciones', () => {
  it('filtros de suscripción', () => {
    for (const ok of ['#', 'a/+/b', 'a/#', '/', '$share/g/a/#']) expect(validateTopicFilter(ok)).toBeNull()
    for (const bad of ['', 'a/#/b', 'a#', 'a/b+']) expect(validateTopicFilter(bad)).not.toBeNull()
  })

  it('topics de publicación y host', () => {
    expect(validatePublishTopic('a/b')).toBeNull()
    expect(validatePublishTopic('a/#')).not.toBeNull()
    expect(validateHost('ws://x')).not.toBeNull()
    expect(validateHost('x/mqtt')).not.toBeNull()
    expect(validateHost('::1')).toBeNull()
  })

  it('construye la URL con ruta e IPv6', () => {
    expect(buildBrokerUrl({ protocol: 'wss', host: 'h', port: 1, path: 'mqtt' })).toBe('wss://h:1/mqtt')
    expect(buildBrokerUrl({ protocol: 'ws', host: '::1', port: 9, path: '' })).toBe('ws://[::1]:9/')
  })
})
