import type { DiscourseKind, DiscourseNote } from '../types'

/**
 * Le due sezioni di Discorso: «I miei discorsi» (quelli che preparo io) e
 * «Discorsi ascoltati» (quelli di altri relatori, con appunti e registrazione).
 * I discorsi salvati prima di questa distinzione non hanno `kind`:
 * si leggono come «mio», senza riscrivere i dati.
 */

export const DISCOURSE_KIND_LABELS: Record<DiscourseKind, string> = {
  mio: 'I miei discorsi',
  ascoltato: 'Discorsi ascoltati',
}

export function discourseKindOf(note: Pick<DiscourseNote, 'kind'>): DiscourseKind {
  return note.kind === 'ascoltato' ? 'ascoltato' : 'mio'
}

export function discourseKindLabel(note: Pick<DiscourseNote, 'kind'>): string {
  return DISCOURSE_KIND_LABELS[discourseKindOf(note)]
}

/** Avviso una tantum alla prima apertura di Discorso (solo su questo dispositivo). */
export const DISCOURSE_SECTIONS_INTRO_KEY = 'jw-discourse-sections-intro-seen'

export function discourseSectionsIntroSeen(): boolean {
  try {
    return localStorage.getItem(DISCOURSE_SECTIONS_INTRO_KEY) === '1'
  } catch {
    return false
  }
}

export function markDiscourseSectionsIntroSeen() {
  try {
    localStorage.setItem(DISCOURSE_SECTIONS_INTRO_KEY, '1')
  } catch {
    /* L'avviso resta chiuso per questa apertura anche senza spazio locale. */
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Giorno locale a mezzanotte, per confrontare le date senza l'ora. */
function localDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Legge una data «AAAA-MM-GG» vera (niente 2026-02-31); altrimenti null. */
export function parseTalkDate(value: string | undefined): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return date
}

/**
 * Data usata per ordinare e raggruppare: la data del discorso se c'è,
 * altrimenti il giorno in cui è stato creato. Null se nessuna è leggibile.
 */
export function discourseDay(
  note: Pick<DiscourseNote, 'talkDate' | 'createdAt'>,
): Date | null {
  const talk = parseTalkDate(note.talkDate)
  if (talk) return talk
  const created = new Date(note.createdAt)
  return Number.isFinite(created.getTime()) ? localDay(created) : null
}

/** «giovedì 17 dicembre», con l'anno se non è quello corrente. */
export function formatDiscourseDay(
  note: Pick<DiscourseNote, 'talkDate' | 'createdAt'>,
  now = new Date(),
): string {
  const day = discourseDay(note)
  if (!day) return 'Senza data'
  const sameYear = day.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(day)
}

function updatedTime(note: DiscourseNote): number {
  const time = Date.parse(note.updatedAt || note.createdAt || '')
  return Number.isFinite(time) ? time : 0
}

/** Ordine della lista: prima la data del discorso, poi l'ultima modifica. */
export function sortDiscourses(notes: DiscourseNote[]): DiscourseNote[] {
  return [...notes].sort((a, b) => {
    const dayA = discourseDay(a)?.getTime() ?? Number.NEGATIVE_INFINITY
    const dayB = discourseDay(b)?.getTime() ?? Number.NEGATIVE_INFINITY
    if (dayA !== dayB) return dayB - dayA
    return updatedTime(b) - updatedTime(a)
  })
}

export interface DiscourseDateGroup {
  /** Chiave stabile del gruppo (per la lista e i test). */
  id: string
  label: string
  notes: DiscourseNote[]
}

/**
 * Raggruppa i discorsi di una sezione per data, in italiano semplice:
 * In programma · Oggi · Ieri · Questa settimana · Questo mese ·
 * «dicembre 2026» per i più vecchi · Senza data in fondo.
 * La settimana parte dal lunedì.
 */
export function groupDiscoursesByDate(
  notes: DiscourseNote[],
  now = new Date(),
): DiscourseDateGroup[] {
  const today = localDay(now)
  const yesterday = localDay(new Date(today.getTime() - DAY_MS))
  // Lunedì della settimana corrente (getDay: 0 = domenica).
  const monday = localDay(new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY_MS))
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)

  const groups: DiscourseDateGroup[] = []
  const byId = new Map<string, DiscourseDateGroup>()
  const push = (id: string, label: string, note: DiscourseNote) => {
    let group = byId.get(id)
    if (!group) {
      group = { id, label, notes: [] }
      byId.set(id, group)
      groups.push(group)
    }
    group.notes.push(note)
  }

  for (const note of sortDiscourses(notes)) {
    const day = discourseDay(note)
    if (!day) {
      push('senza-data', 'Senza data', note)
    } else if (day.getTime() > today.getTime()) {
      push('in-programma', 'In programma', note)
    } else if (day.getTime() === today.getTime()) {
      push('oggi', 'Oggi', note)
    } else if (day.getTime() === yesterday.getTime()) {
      push('ieri', 'Ieri', note)
    } else if (day.getTime() >= monday.getTime()) {
      push('questa-settimana', 'Questa settimana', note)
    } else if (day.getTime() >= monthStart.getTime()) {
      push('questo-mese', 'Questo mese', note)
    } else {
      const label = new Intl.DateTimeFormat('it-IT', {
        month: 'long',
        year: 'numeric',
      }).format(day)
      push(
        `mese-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`,
        label,
        note,
      )
    }
  }

  // «Senza data» resta sempre in fondo, anche se l'ordine la metterebbe prima.
  const senzaData = byId.get('senza-data')
  if (senzaData && groups[groups.length - 1] !== senzaData) {
    groups.splice(groups.indexOf(senzaData), 1)
    groups.push(senzaData)
  }
  return groups
}
