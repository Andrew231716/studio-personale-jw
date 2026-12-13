import type { DecisionItem, ScheduledStudy, StudyTopic } from '../types'

/**
 * Logica della Home "Oggi": un solo prossimo passo concreto e lo stato
 * della sincronizzazione in una frase chiara, senza gergo.
 */

export type NextStepKind =
  | 'riprendi-sessione'
  | 'studio-oggi'
  | 'decisione-da-rivedere'
  | 'lettura'
  | 'pratica'
  | 'argomento'
  | 'primo-passo'

export interface NextStep {
  kind: NextStepKind
  /** Titolo breve del passo, in italiano semplice. */
  title: string
  /** Una riga che spiega il passo. */
  detail: string
  /** Testo del pulsante principale. */
  actionLabel: string
  topicId?: string | null
  scheduleId?: string
  decisionId?: string
  readingPlanId?: string
}

export interface NextStepInput {
  now?: Date
  sessionDraft: { topicId: string | null; goal?: string; step: number; stepsTotal: number; stepTitle?: string } | null
  schedules: ScheduledStudy[]
  decisions: DecisionItem[]
  readingPlan: { id: string; title: string; label: string } | null
  topics: StudyTopic[]
  focusTopic: StudyTopic | null
  features: {
    sessione?: boolean
    lettureBibbia?: boolean
    decisioni?: boolean
    argomenti?: boolean
  }
}

/**
 * Testo pulito da qualsiasi valore salvato: i dati vecchi o parziali
 * (null, numeri, campi mancanti) non devono mai far cadere la Home.
 */
function plain(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\*{1,3}/g, '').replace(/_{1,3}/g, '').replace(/\s+/g, ' ').trim()
}

function asArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value.filter((item) => item != null) : []
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' }).format(date)
}

/** Sceglie il prossimo passo più utile per oggi, in ordine di urgenza. */
export function pickNextStep(input: NextStepInput): NextStep {
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date()
  const features = input.features ?? {}
  const topics = asArray(input.topics)

  if (input.sessionDraft && features.sessione !== false) {
    const topic = topics.find((t) => t.id === input.sessionDraft?.topicId)
    const name = plain(topic?.title || input.sessionDraft.goal || '') || 'Sessione libera'
    return {
      kind: 'riprendi-sessione',
      title: 'Continua la sessione iniziata',
      detail: `${name} · passo ${finiteNumber(input.sessionDraft.step, 0) + 1} di ${finiteNumber(input.sessionDraft.stepsTotal, 1)}${plain(input.sessionDraft.stepTitle) ? ` · ${plain(input.sessionDraft.stepTitle)}` : ''}`,
      actionLabel: 'Riprendi la sessione',
      topicId: input.sessionDraft.topicId,
    }
  }

  const todaySchedule = asArray(input.schedules)
    .filter((s) => typeof s.startsAt === 'string' && sameDay(new Date(s.startsAt), now))
    .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))[0]
  if (todaySchedule && features.sessione !== false) {
    const when = new Date(todaySchedule.startsAt)
    return {
      kind: 'studio-oggi',
      title: 'Studio programmato oggi',
      detail: `${plain(todaySchedule.title) || 'Studio personale'} · ore ${timeLabel(when)}`,
      actionLabel: 'Inizia lo studio',
      topicId: todaySchedule.topicId,
      scheduleId: todaySchedule.id,
    }
  }

  if (features.decisioni) {
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const due = asArray(input.decisions)
      .filter((d) => d.status !== 'decisa' && typeof d.reviewDate === 'string' && d.reviewDate && d.reviewDate <= todayKey)
      .sort((a, b) => String(a.reviewDate || '').localeCompare(String(b.reviewDate || '')))[0]
    if (due) {
      return {
        kind: 'decisione-da-rivedere',
        title: 'Una decisione da rivedere',
        detail: plain(due.title) || 'Decisione in sospeso',
        actionLabel: 'Rivedi la decisione',
        decisionId: due.id,
      }
    }
  }

  if (input.readingPlan && features.lettureBibbia !== false) {
    return {
      kind: 'lettura',
      title: 'Lettura del giorno',
      detail: [plain(input.readingPlan.title), plain(input.readingPlan.label)].filter(Boolean).join(' · ') || 'Lettura Bibbia',
      actionLabel: 'Riprendi la lettura',
      readingPlanId: input.readingPlan.id,
    }
  }

  const practiceTopic = topics.find((t) =>
    asArray(t.practices).some((p) => !p.tried && plain(p.action)),
  )
  const practice = practiceTopic
    ? asArray(practiceTopic.practices).find((p) => !p.tried && plain(p.action))
    : undefined
  if (practiceTopic && practice) {
    return {
      kind: 'pratica',
      title: 'Una pratica da provare',
      detail: `${plain(practice.action)} · ${plain(practiceTopic.title)}`,
      actionLabel: 'Apri il quaderno',
      topicId: practiceTopic.id,
    }
  }

  if (input.focusTopic && features.sessione !== false) {
    return {
      kind: 'argomento',
      title: 'Pronto per studiare',
      detail: plain(input.focusTopic.title) || 'Il tuo argomento di studio',
      actionLabel: 'Inizia una sessione',
      topicId: input.focusTopic.id,
    }
  }

  return {
    kind: 'primo-passo',
    title: 'Inizia da un argomento',
    detail: 'Scegli un tema che ti sta a cuore: da lì nasce il tuo percorso di studio.',
    actionLabel: 'Crea il primo argomento',
  }
}

export interface SyncSentenceInput {
  now?: Date
  cloud: { enabled: boolean; status: string; lastSyncedAt: string | null }
  icloud: { enabled: boolean; status: string; lastSyncedAt: string | null }
}

function syncedLabel(iso: string, now: Date): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Sincronizzato'
  if (sameDay(date, now)) return `Sincronizzato alle ${timeLabel(date)}`
  const day = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' }).format(date)
  return `Sincronizzato il ${day} alle ${timeLabel(date)}`
}

/** Stato sincronizzazione in una sola frase chiara, senza gergo. */
export function syncSentence(input: SyncSentenceInput): string {
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date()
  const active = [input.cloud, input.icloud].filter((s) => s != null && s.enabled === true)
  if (active.length === 0) return 'Dati salvati su questo telefono. Sincronizzazione non attiva.'
  if (active.some((s) => s.status === 'syncing')) return 'Sincronizzazione in corso…'
  if (active.some((s) => s.status === 'error')) {
    return 'Sincronizzazione non riuscita: i dati sono salvati su questo telefono.'
  }
  if (active.some((s) => s.status === 'offline')) {
    return 'Sei offline: i dati sono salvati su questo telefono.'
  }
  const last = active
    .map((s) => s.lastSyncedAt)
    .filter((v): v is string => typeof v === 'string' && Boolean(v))
    .sort()
    .at(-1)
  if (last) return `${syncedLabel(last, now)}.`
  return 'Sincronizzazione attiva.'
}
