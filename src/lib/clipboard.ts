/**
 * Copia texto al portapapeles. navigator.clipboard solo existe en contextos
 * seguros (HTTPS o localhost), así que por HTTP se usa execCommand.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // permiso denegado: probar el método alternativo
    }
  }

  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  try {
    if (!document.execCommand('copy')) throw new Error('Copy not supported')
  } finally {
    area.remove()
  }
}
