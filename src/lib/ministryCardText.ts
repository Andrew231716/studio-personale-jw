import { decodeHtmlEntities } from './htmlText'
import { cardLines } from './ministryCards'
import type { MinistryConversationCard } from '../types'

/**
 * Testo pulito di una scheda conversazione, per «Copia scheda» e
 * «Condividi». Privacy (Pacchetto 1): gli appunti per la visita sono
 * privati e NON entrano nel testo, salvo scelta esplicita di chi
 * chiama con `includeVisitNotes: true`. I titoli con entità HTML
 * («Romani&nbsp;9:2») escono decodificati.
 */
export function buildMinistryCardText(
  card: Pick<
    MinistryConversationCard,
    'title' | 'points' | 'questions' | 'verses' | 'visitNotes' | 'sourceTitle' | 'sourceUrl'
  >,
  opts: { includeVisitNotes?: boolean } = {},
): string {
  const parts: string[] = [decodeHtmlEntities(card.title).trim() || 'Scheda conversazione']
  const sourceTitle = decodeHtmlEntities(card.sourceTitle || '').trim()
  if (sourceTitle) parts.push(`Articolo su jw.org: ${sourceTitle}`)
  if (card.sourceUrl?.trim()) parts.push(card.sourceUrl.trim())

  const sections: Array<[string, string[]]> = [
    ['Punti principali', cardLines(card.points || '')],
    ['Domande frequenti', cardLines(card.questions)],
    ['Scritture collegate', cardLines(card.verses)],
  ]
  for (const [heading, lines] of sections) {
    if (!lines.length) continue
    parts.push(`${heading}\n${lines.map((line) => `- ${decodeHtmlEntities(line)}`).join('\n')}`)
  }

  if (opts.includeVisitNotes && card.visitNotes.trim()) {
    parts.push(`Appunti per la visita\n${card.visitNotes.trim()}`)
  }
  return `${parts.join('\n\n')}\n`
}

/** Testo pulito di una nota visita (titolo, testo, fonte jw.org). */
export function buildMinistryNoteText(note: {
  title: string
  content: string
  sourceTitle?: string
  sourceUrl?: string
}): string {
  const parts: string[] = [decodeHtmlEntities(note.title).trim() || 'Nota visita']
  const sourceTitle = decodeHtmlEntities(note.sourceTitle || '').trim()
  if (sourceTitle) parts.push(`Da: ${sourceTitle}`)
  if (note.content.trim()) parts.push(note.content.trim())
  if (note.sourceUrl?.trim()) parts.push(note.sourceUrl.trim())
  return `${parts.join('\n\n')}\n`
}

export type ShareTextOutcome =
  | { status: 'shared'; message: string }
  | { status: 'cancelled'; message: string }
  | { status: 'copied'; message: string }
  | { status: 'downloaded'; message: string }
  | { status: 'failed'; message: string }

export interface ShareTextDeps {
  share?: ((data: { title?: string; text: string }) => Promise<void>) | null
  writeText?: ((text: string) => Promise<void>) | null
  download?: ((text: string, filename: string) => void) | null
}

function defaultDownload(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Condividi con ripiego dichiarato, mai un tocco a vuoto:
 * share sheet se c'è; se manca (o non riesce), copia negli appunti;
 * se anche la copia è negata, scarica un file di testo. Ogni esito
 * ha un messaggio in italiano semplice che dice cosa è successo.
 * Annullare lo share sheet non è un errore e non fa partire ripieghi.
 */
export async function shareTextWithFallback(
  text: string,
  opts: { title?: string; filename?: string } & ShareTextDeps = {},
): Promise<ShareTextOutcome> {
  const share =
    opts.share !== undefined
      ? opts.share
      : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? (data: { title?: string; text: string }) => navigator.share(data)
        : null
  if (share) {
    try {
      await share({ title: opts.title, text })
      return { status: 'shared', message: 'Condiviso ✓' }
    } catch (error) {
      const name = (error as { name?: string } | null)?.name
      if (name === 'AbortError') {
        return { status: 'cancelled', message: 'Condivisione annullata: non ho inviato nulla.' }
      }
      // Altri errori dello share sheet: si passa al ripiego dichiarato.
    }
  }
  const writeText =
    opts.writeText !== undefined
      ? opts.writeText
      : typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? (value: string) => navigator.clipboard.writeText(value)
        : null
  if (writeText) {
    try {
      await writeText(text)
      return {
        status: 'copied',
        message:
          'La condivisione non è disponibile su questo dispositivo: ho copiato il testo, puoi incollarlo dove vuoi.',
      }
    } catch {
      // Copia negata: ripiego sul file, dichiarato sotto.
    }
  }
  const download =
    opts.download !== undefined
      ? opts.download
      : typeof document !== 'undefined'
        ? defaultDownload
        : null
  if (download) {
    try {
      download(text, opts.filename || 'scheda-ministero.txt')
      return {
        status: 'downloaded',
        message:
          'Condivisione e copia non disponibili: ho scaricato un file di testo con la scheda. Lo trovi nei Download o in File.',
      }
    } catch {
      // Sotto: messaggio semplice con riprova.
    }
  }
  return {
    status: 'failed',
    message: 'Non sono riuscito a condividere la scheda. Tocca di nuovo «Condividi» per riprovare.',
  }
}
