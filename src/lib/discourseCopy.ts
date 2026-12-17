import { SECTION_KIND_LABEL } from './discourseStructure'
import { parseTalkDate } from './discourseList'
import type { DiscourseNote, DiscourseSection } from '../types'

/**
 * Copia con un tocco di trascrizioni e testo del discorso.
 * Se la copia automatica non è possibile (clipboard negata o assente,
 * capita su iPhone/Safari), non si mostra mai un errore tecnico:
 * chi chiama apre un pannello col testo già selezionato da copiare a
 * mano, con «Condividi» come alternativa se disponibile.
 */

export interface TranscriptClip {
  createdAt: string
  transcript?: string
}

/** Registrazioni con una trascrizione vera, in ordine di data. */
export function transcribedClips<T extends TranscriptClip>(recordings: T[]): T[] {
  return recordings
    .filter((item) => item.transcript?.trim())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatDayTime(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/**
 * Tutta la trascrizione in un testo solo: titolo, relatore e data se
 * presenti, poi le clip in ordine di data con separatori semplici.
 * Stringa vuota se nessuna registrazione è ancora trascritta.
 */
export function buildFullTranscriptText(
  note: Pick<DiscourseNote, 'title' | 'speaker' | 'talkDate' | 'createdAt'>,
  recordings: TranscriptClip[],
): string {
  const clips = transcribedClips(recordings)
  if (!clips.length) return ''
  const header = [note.title?.trim() || 'Discorso senza titolo']
  if (note.speaker?.trim()) header.push(`Relatore: ${note.speaker.trim()}`)
  const talkDay = parseTalkDate(note.talkDate)
  const created = new Date(note.createdAt)
  const day = talkDay || (Number.isFinite(created.getTime()) ? created : null)
  if (day) header.push(`Data: ${formatDay(day)}`)
  const parts = clips.map((clip) => {
    const when = formatDayTime(clip.createdAt)
    const separator = when ? `— Registrazione del ${when} —` : '— Registrazione —'
    return `${separator}\n\n${clip.transcript!.trim()}`
  })
  return `${header.join('\n')}\n\n${parts.join('\n\n')}\n`
}

/** Testo del discorso (Scrivi/Appunti) da copiare con un tocco. */
export function buildDiscourseTextCopy(
  note: Pick<DiscourseNote, 'title' | 'speaker' | 'talkDate'>,
  sections: DiscourseSection[],
): string {
  const header = [note.title?.trim() || 'Discorso senza titolo']
  if (note.speaker?.trim()) header.push(`Relatore: ${note.speaker.trim()}`)
  const talkDay = parseTalkDate(note.talkDate)
  if (talkDay) header.push(`Data: ${formatDay(talkDay)}`)
  const blocks = sections
    .map((section) => {
      const body = section.body.trim()
      if (!body) return ''
      const head =
        section.title.trim() ||
        (section.kind === 'libera' ? '' : SECTION_KIND_LABEL[section.kind])
      return head ? `${head}\n\n${body}` : body
    })
    .filter(Boolean)
  if (!blocks.length) return ''
  return `${header.join('\n')}\n\n${blocks.join('\n\n')}\n`
}

export type CopyTextResult =
  | { status: 'copied' }
  | { status: 'fallback'; text: string; canShare: boolean }

export interface CopyTextDeps {
  writeText?: ((text: string) => Promise<void>) | null
  canShare?: boolean
}

/**
 * Prova la copia automatica; se la clipboard manca o viene negata,
 * restituisce il fallback (pannello con testo selezionato) invece di
 * un errore. Le dipendenze sono iniettabili per i test.
 */
export async function copyTextWithFallback(
  text: string,
  deps: CopyTextDeps = {},
): Promise<CopyTextResult> {
  const writeText =
    deps.writeText !== undefined
      ? deps.writeText
      : typeof navigator !== 'undefined' && navigator.clipboard?.writeText
        ? (value: string) => navigator.clipboard.writeText(value)
        : null
  const canShare =
    deps.canShare ??
    (typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  if (writeText) {
    try {
      await writeText(text)
      return { status: 'copied' }
    } catch {
      return { status: 'fallback', text, canShare }
    }
  }
  return { status: 'fallback', text, canShare }
}

/** Condivisione tramite share sheet; false se annullata o non disponibile. */
export async function shareText(
  text: string,
  share?: ((data: { text: string }) => Promise<void>) | null,
): Promise<boolean> {
  const fn =
    share !== undefined
      ? share
      : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? (data: { text: string }) => navigator.share(data)
        : null
  if (!fn) return false
  try {
    await fn({ text })
    return true
  } catch {
    return false
  }
}
