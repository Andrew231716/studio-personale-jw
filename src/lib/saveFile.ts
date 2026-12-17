/**
 * Salva un file nel modo più chiaro su iPhone: prima il foglio di
 * condivisione (Andrea sceglie dove metterlo, es. File o un'altra app),
 * altrimenti il download normale dicendo dove finisce il file.
 * Il messaggio restituito dice sempre, in italiano semplice, dove
 * trovare il file oppure che è stato annullato.
 */
export interface SaveFileResult {
  shared: boolean
  cancelled: boolean
  filename: string
  message: string
}

/** Dove finisce un file scaricato con Safari su iPhone. */
export function downloadedWhereMessage(filename: string): string {
  return `File «${filename}» scaricato. Su iPhone lo trovi in File, nella cartella Download.`
}

export async function shareOrDownloadFile(
  blob: Blob,
  filename: string,
  title?: string,
): Promise<SaveFileResult> {
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean
    share?: (data: { files: File[]; title?: string }) => Promise<void>
  }
  if (typeof File !== 'undefined' && nav.share && nav.canShare) {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' })
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: title || filename })
        return {
          shared: true,
          cancelled: false,
          filename,
          message: `Fatto: hai scelto tu dove salvare o inviare «${filename}».`,
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          return {
            shared: false,
            cancelled: true,
            filename,
            message: 'Annullato: il file non è stato salvato né inviato.',
          }
        }
        // Condivisione non riuscita: si passa al download normale.
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  return {
    shared: false,
    cancelled: false,
    filename,
    message: downloadedWhereMessage(filename),
  }
}
