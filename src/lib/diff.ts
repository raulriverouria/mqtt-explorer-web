export interface DiffPart {
  type: 'added' | 'removed' | 'unchanged'
  value: string
}

/** Tamaño máximo de los textos a comparar */
export const MAX_DIFF_CHARS = 4000
/** Tamaño máximo de la tabla LCS (tokens antiguos × tokens nuevos) */
const MAX_DIFF_CELLS = 250_000

const tokenize = (text: string): string[] => text.match(/\w+|[^\w\s]|\s+/g) ?? []

/**
 * Diff por tokens. Devuelve null cuando compararlos sería demasiado costoso;
 * en ese caso se muestra el payload sin resaltar.
 */
export function diffStrings(oldStr: string, newStr: string): DiffPart[] | null {
  if (oldStr.length > MAX_DIFF_CHARS || newStr.length > MAX_DIFF_CHARS) return null

  const a = tokenize(oldStr)
  const b = tokenize(newStr)

  // El principio y el final comunes no necesitan entrar en la tabla
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++

  const n = a.length - start - end
  const m = b.length - start - end
  if (n * m > MAX_DIFF_CELLS) return null

  const width = m + 1
  const dp = new Uint16Array((n + 1) * width)
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i * width + j] = a[start + i - 1] === b[start + j - 1]
        ? dp[(i - 1) * width + j - 1] + 1
        : Math.max(dp[(i - 1) * width + j], dp[i * width + j - 1])
    }
  }

  const middle: DiffPart[] = []
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[start + i - 1] === b[start + j - 1]) {
      middle.push({ type: 'unchanged', value: a[start + i - 1] })
      i--
      j--
    } else if (j > 0 && (i === 0 || dp[i * width + j - 1] >= dp[(i - 1) * width + j])) {
      middle.push({ type: 'added', value: b[start + j - 1] })
      j--
    } else {
      middle.push({ type: 'removed', value: a[start + i - 1] })
      i--
    }
  }
  middle.reverse()

  const parts: DiffPart[] = [
    { type: 'unchanged', value: a.slice(0, start).join('') },
    ...middle,
    { type: 'unchanged', value: a.slice(a.length - end).join('') },
  ]

  const merged: DiffPart[] = []
  for (const part of parts) {
    if (!part.value) continue
    const last = merged[merged.length - 1]
    if (last && last.type === part.type) last.value += part.value
    else merged.push({ ...part })
  }
  return merged
}
