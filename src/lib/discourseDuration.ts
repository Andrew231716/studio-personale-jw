import type { DiscourseNote } from '../types'

/**
 * Durata del discorso: mai preimpostata.
 * - Nuovo discorso: nessuna durata («durata non impostata»).
 * - Andrea può scriverla a mano (minuti/secondi, svuotabile).
 * - A fine registrazione (o import audio), se la durata non è manuale,
 *   diventa la somma di TUTTE le registrazioni del discorso, collegate
 *   a un blocco o no, con etichetta «dalla registrazione».
 * - Se è manuale, le registrazioni non la sovrascrivono mai.
 * - Eliminare una registrazione ricalcola solo se la fonte è
 *   «registrazione»; se non resta nessuna clip, la durata torna
 *   «non impostata» (dichiarato nell'interfaccia).
 */

export type DiscourseDurationSource = NonNullable<DiscourseNote['durationSource']>

/** «12:30» da secondi; «—» se non c'è una durata vera. */
export function formatDurationSeconds(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—'
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function validDuration(note: Pick<DiscourseNote, 'durationSeconds'>): number | null {
  const value = Number(note.durationSeconds)
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null
}

/** Etichetta breve per lista e scheda: mai un valore inventato. */
export function discourseDurationLabel(
  note: Pick<DiscourseNote, 'durationSeconds' | 'durationSource'>,
): string {
  const seconds = validDuration(note)
  if (seconds == null) return 'Durata non impostata'
  const source =
    note.durationSource === 'registrazione'
      ? ' · dalla registrazione'
      : note.durationSource === 'manuale'
        ? ' · impostata a mano'
        : ''
  return `Durata ${formatDurationSeconds(seconds)}${source}`
}

/** Somma in secondi di tutte le registrazioni del discorso. */
export function sumRecordingSeconds(
  recordings: Array<{ durationMs?: number }>,
): number {
  const ms = recordings.reduce((sum, item) => {
    const value = Number(item.durationMs)
    return sum + (Number.isFinite(value) && value > 0 ? value : 0)
  }, 0)
  return Math.round(ms / 1000)
}

/**
 * Patch da applicare quando le registrazioni cambiano (fine
 * registrazione, import, eliminazione): null = non toccare la durata
 * (è manuale, oppure è già quella giusta).
 */
export function durationPatchFromRecordings(
  note: Pick<DiscourseNote, 'durationSeconds' | 'durationSource'>,
  recordings: Array<{ durationMs?: number }>,
): Pick<DiscourseNote, 'durationSeconds' | 'durationSource' | 'durationMigrated'> | null {
  if (note.durationSource === 'manuale') return null
  const total = sumRecordingSeconds(recordings)
  if (total <= 0) {
    // Nessuna clip: torna «non impostata», ma solo se la durata veniva
    // dalle registrazioni (una durata senza fonte non si cancella qui).
    if (note.durationSource === 'registrazione' && validDuration(note) != null) {
      return {
        durationSeconds: undefined,
        durationSource: undefined,
        durationMigrated: true,
      }
    }
    return null
  }
  if (note.durationSource === 'registrazione' && validDuration(note) === total) {
    return null
  }
  return {
    durationSeconds: total,
    durationSource: 'registrazione',
    durationMigrated: true,
  }
}

/**
 * Patch della durata scritta a mano dalle due caselle minuti/secondi.
 * Entrambe vuote (o zero) = durata tolta: torna automatica, la prossima
 * registrazione la imposterà da sola.
 */
export function manualDurationPatch(
  minutesText: string,
  secondsText: string,
): Pick<DiscourseNote, 'durationSeconds' | 'durationSource' | 'durationMigrated'> {
  const minutes = Number.parseInt(minutesText, 10)
  const seconds = Number.parseInt(secondsText, 10)
  const total =
    (Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : 0) +
    (Number.isFinite(seconds) && seconds > 0 ? seconds : 0)
  if (total <= 0) {
    return {
      durationSeconds: undefined,
      durationSource: undefined,
      durationMigrated: true,
    }
  }
  return { durationSeconds: total, durationSource: 'manuale', durationMigrated: true }
}

export type ManualDurationParse =
  | { ok: true; totalSeconds: number | null }
  | { ok: false; message: string }

/**
 * Legge le caselle minuti/secondi senza correggere in silenzio:
 * - entrambe vuote (o zero) = nessuna durata;
 * - secondi da 0 a 59, minuti fino a 999: fuori limite è un errore
 *   dichiarato, il valore mostrato resta quello scritto e non si salva
 *   un valore diverso da quello che Andrea vede.
 */
export function parseManualDuration(
  minutesText: string,
  secondsText: string,
): ManualDurationParse {
  const minutesRaw = String(minutesText ?? '').trim()
  const secondsRaw = String(secondsText ?? '').trim()
  if (!minutesRaw && !secondsRaw) return { ok: true, totalSeconds: null }
  if (
    (minutesRaw && !/^\d+$/.test(minutesRaw)) ||
    (secondsRaw && !/^\d+$/.test(secondsRaw))
  ) {
    return {
      ok: false,
      message: 'Scrivi solo numeri nei minuti e nei secondi, per esempio 12 minuti e 34 secondi.',
    }
  }
  const minutes = minutesRaw ? Number.parseInt(minutesRaw, 10) : 0
  const seconds = secondsRaw ? Number.parseInt(secondsRaw, 10) : 0
  if (seconds > 59) {
    return {
      ok: false,
      message: `I secondi vanno da 0 a 59: «${secondsRaw}» non va bene. Correggi i secondi; la durata salvata non è cambiata.`,
    }
  }
  if (minutes > 999) {
    return {
      ok: false,
      message: 'I minuti vanno fino a 999. Correggi i minuti; la durata salvata non è cambiata.',
    }
  }
  const total = minutes * 60 + seconds
  return { ok: true, totalSeconds: total > 0 ? total : null }
}

/**
 * Valore di una casella durata dopo una scrittura col tocco.
 * Il difetto: casella secondi già «00», toccandola il cursore va in
 * fondo e scrivere «34» produce «0034»: tenere le prime due cifre
 * salvava 00 in silenzio. Qui, se le cifre superano il limite della
 * casella, restano le ultime scritte («0034» → «34», «005» → «05»),
 * cioè proprio quelle appena toccate.
 */
export function nextDurationFieldValue(
  part: 'minutes' | 'seconds',
  rawValue: string,
): string {
  const digits = String(rawValue ?? '').replace(/\D/g, '')
  const limit = part === 'seconds' ? 2 : 3
  return digits.length > limit ? digits.slice(-limit) : digits
}

/** Caselle minuti/secondi da mostrare per una durata salvata. */
export function durationInputValues(
  note: Pick<DiscourseNote, 'durationSeconds'>,
): { minutes: string; seconds: string } {
  const total = validDuration(note)
  if (total == null) return { minutes: '', seconds: '' }
  return {
    minutes: String(Math.floor(total / 60)),
    seconds: String(total % 60).padStart(2, '0'),
  }
}

/**
 * Il vecchio preset: un solo blocco libero con obiettivo 8 minuti,
 * nessuna registrazione e nessuna prova. Solo in questo caso gli
 * 8 minuti erano quasi certamente preimpostati dall'app, non scelti.
 */
export function isPresetDurationShape(
  note: Pick<
    DiscourseNote,
    'sections' | 'estimatedMinutes' | 'durationSeconds' | 'durationSource' | 'durationMigrated'
  >,
): boolean {
  if (note.durationMigrated) return false
  if (note.durationSource || validDuration(note) != null) return false
  if (note.estimatedMinutes != null && note.estimatedMinutes !== 8) return false
  const sections = note.sections || []
  if (sections.length !== 1) return false
  const [only] = sections
  return (
    only.kind === 'libera' &&
    only.minutes === 8 &&
    !only.recordedDurationMs &&
    !only.revision
  )
}

export interface DurationMigrationResult {
  note: DiscourseNote
  /** Il discorso è cambiato e va salvato. */
  changed: boolean
  /** Gli 8 minuti preimpostati sono stati tolti (per l'avviso una tantum). */
  presetCleared: boolean
}

/**
 * Migrazione dei discorsi salvati prima: pura e idempotente.
 * - Preset (blocco unico libero, 8 minuti, senza registrazioni/prove):
 *   obiettivo e stima tolti, durata «non impostata», testo intatto.
 * - Valori diversi o più blocchi: sono una scelta, restano come
 *   obiettivo dei blocchi (modificabile e svuotabile).
 * - Già migrato o con durata manuale/dalla registrazione: intatto.
 * In ogni caso il discorso viene marcato `durationMigrated`, così un
 * obiettivo di 8 minuti scelto dopo a mano non viene mai cancellato.
 * L'unica riscrittura possibile è questa, una volta sola; chi chiama
 * decide se salvare senza toccare `updatedAt`.
 */
export function migrateDiscourseDuration(
  note: DiscourseNote,
  opts: { hasRecordings: boolean; hasTrials: boolean },
): DurationMigrationResult {
  if (note.durationMigrated || note.durationSource || validDuration(note) != null) {
    return { note, changed: false, presetCleared: false }
  }
  if (isPresetDurationShape(note) && !opts.hasRecordings && !opts.hasTrials) {
    const sections = (note.sections || []).map((section) => {
      const { minutes: _preset, ...rest } = section
      return rest
    })
    return {
      note: {
        ...note,
        sections,
        estimatedMinutes: undefined,
        durationSeconds: undefined,
        durationSource: undefined,
        durationMigrated: true,
      },
      changed: true,
      presetCleared: true,
    }
  }
  // Scelta di Andrea (o preset con registrazioni/prove): resta tutto,
  // si segna solo che la migrazione è stata valutata.
  return {
    note: { ...note, durationMigrated: true },
    changed: true,
    presetCleared: false,
  }
}

/** Avviso una tantum dopo la migrazione (solo su questo dispositivo). */
export const DISCOURSE_DURATION_NOTICE_KEY = 'jw-discourse-duration-notice-seen'

export function discourseDurationNoticeSeen(): boolean {
  try {
    return localStorage.getItem(DISCOURSE_DURATION_NOTICE_KEY) === '1'
  } catch {
    return false
  }
}

export function markDiscourseDurationNoticeSeen() {
  try {
    localStorage.setItem(DISCOURSE_DURATION_NOTICE_KEY, '1')
  } catch {
    /* L'avviso resta chiuso per questa apertura anche senza spazio locale. */
  }
}

/**
 * Orologio della registrazione: le pause non contano.
 * Logica pura con orologio iniettabile, così i test la provano senza
 * microfono. `elapsedMs` da fermo o in pausa resta congelato.
 */
export interface RecordingClock {
  start: () => void
  pause: () => boolean
  resume: () => boolean
  elapsedMs: () => number
  isPaused: () => boolean
  isRunning: () => boolean
}

export function createRecordingClock(now: () => number = () => performance.now()): RecordingClock {
  let accumulatedMs = 0
  let segmentStartedAt: number | null = null
  let started = false

  return {
    start() {
      accumulatedMs = 0
      segmentStartedAt = now()
      started = true
    },
    pause() {
      if (!started || segmentStartedAt == null) return false
      accumulatedMs += Math.max(0, now() - segmentStartedAt)
      segmentStartedAt = null
      return true
    },
    resume() {
      if (!started || segmentStartedAt != null) return false
      segmentStartedAt = now()
      return true
    },
    elapsedMs() {
      if (!started) return 0
      const current =
        segmentStartedAt == null ? 0 : Math.max(0, now() - segmentStartedAt)
      return Math.round(accumulatedMs + current)
    },
    isPaused: () => started && segmentStartedAt == null,
    isRunning: () => started && segmentStartedAt != null,
  }
}
