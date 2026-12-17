import type { DecisionItem, ScheduledStudy, StudyTopic } from '../types'

/**
 * Logica della Home "Oggi": un solo prossimo passo concreto, poi le
 * «Altre cose di oggi» senza proporre la stessa azione due volte, e lo
 * stato della sincronizzazione in una frase chiara, senza gergo.
 *
 * Priorità (Pacchetto 7 «Continua da dove eri»):
 * 1. sessione iniziata da riprendere;
 * 2. studio programmato tra poco (entro due ore, o appena iniziato);
 * 3. decisione da rivedere (data arrivata o passata);
 * 4. lettura del giorno, ripasso gentile, pratica da provare,
 *    tappa del percorso settimanale;
 * 5. studio programmato più avanti (oggi tardi o nei prossimi giorni)
 *    e studio di stamattina non fatto: restano visibili nelle altre
 *    cose, ma uno studio già passato non blocca tutto il resto;
 * 6. una sessione sull'argomento in evidenza;
 * 7. primo passo (o nuovo argomento, se ne esistono già archiviati).
 */

export type NextStepKind =
  | 'riprendi-sessione'
  | 'studio-oggi'
  | 'decisione-da-rivedere'
  | 'lettura'
  | 'ripasso'
  | 'pratica'
  | 'tappa-percorso'
  | 'argomento'
  | 'nuovo-argomento'
  | 'primo-passo'

export interface NextStep {
  kind: NextStepKind
  /** Chiave stabile dell'azione: serve a non proporla due volte. */
  key: string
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
  practiceId?: string
  /** Obiettivo da mettere nella sessione (tappa del percorso). */
  seedGoal?: string
}

export interface NextStepInput {
  now?: Date
  sessionDraft: {
    topicId: string | null
    goal?: string
    practice?: string
    step: number
    stepsTotal: number
    stepTitle?: string
  } | null
  schedules: ScheduledStudy[]
  decisions: DecisionItem[]
  readingPlan: { id: string; title: string; label: string } | null
  /** Schede del ripasso gentile da fare oggi (0 o assente = nessuna). */
  reviewDue?: number
  /** Prossima tappa di un percorso settimanale, se esiste. */
  pathStep?: {
    pathId: string
    pathTitle: string
    stepTitle: string
    stepGoal?: string
    topicId: string | null
  } | null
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

/** «oggi», «domani» o «venerdì 18 dicembre», sempre in italiano. */
export function italianDayLabel(date: Date, now: Date): string {
  if (sameDay(date, now)) return 'oggi'
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  if (sameDay(date, tomorrow)) return 'domani'
  return new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date)
}

/** «oggi alle 18:30», «domani, venerdì 18 dicembre, alle 17:00». */
export function italianWhenLabel(date: Date, now: Date): string {
  const day = italianDayLabel(date, now)
  if (day === 'oggi') return `oggi alle ${timeLabel(date)}`
  const full = new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date)
  if (day === 'domani') return `domani, ${full}, alle ${timeLabel(date)}`
  return `${full} alle ${timeLabel(date)}`
}

function normalized(value: unknown): string {
  return plain(value).toLocaleLowerCase('it')
}

interface Candidate {
  priority: number
  step: NextStep
  /** Azioni che avviano una sessione sullo stesso argomento si escludono. */
  sessionTopicId?: string | null
}

/**
 * Tutte le cose sensate di oggi, in ordine, senza doppioni:
 * la prima è il prossimo passo, le altre vanno in «Altre cose di oggi».
 */
export function listTodaySteps(input: NextStepInput): NextStep[] {
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date()
  const features = input.features ?? {}
  const topics = asArray(input.topics)
  const candidates: Candidate[] = []
  const sessioneOn = features.sessione !== false

  if (input.sessionDraft && sessioneOn) {
    const topic = topics.find((t) => t.id === input.sessionDraft?.topicId)
    const name = plain(topic?.title || input.sessionDraft.goal || '') || 'Sessione libera'
    candidates.push({
      priority: 10,
      sessionTopicId: input.sessionDraft.topicId,
      step: {
        kind: 'riprendi-sessione',
        key: 'riprendi-sessione',
        title: 'Continua la sessione iniziata',
        detail: `${name} · passo ${finiteNumber(input.sessionDraft.step, 0) + 1} di ${finiteNumber(input.sessionDraft.stepsTotal, 1)}${plain(input.sessionDraft.stepTitle) ? ` · ${plain(input.sessionDraft.stepTitle)}` : ''}`,
        actionLabel: 'Riprendi la sessione',
        topicId: input.sessionDraft.topicId,
      },
    })
  }

  if (sessioneOn) {
    const valid = asArray(input.schedules)
      .map((s) => ({ schedule: s, when: new Date(s.startsAt as string) }))
      .filter(({ schedule, when }) => typeof schedule.startsAt === 'string' && !Number.isNaN(when.getTime()))
      .sort((a, b) => a.when.getTime() - b.when.getTime())
    const soonMs = 2 * 60 * 60 * 1000
    const justStartedMs = 30 * 60 * 1000
    const nextFuture = valid.find(({ when }) => when.getTime() > now.getTime() - justStartedMs)
    if (nextFuture) {
      const { schedule, when } = nextFuture
      const soon = when.getTime() - now.getTime() <= soonMs
      candidates.push({
        priority: soon ? 20 : 60,
        sessionTopicId: schedule.topicId,
        step: {
          kind: 'studio-oggi',
          key: `studio:${schedule.id}`,
          title: soon ? 'Studio programmato tra poco' : 'Studio programmato',
          detail: `${plain(schedule.title) || 'Studio personale'} · ${italianWhenLabel(when, now)}`,
          actionLabel: 'Inizia lo studio',
          topicId: schedule.topicId,
          scheduleId: schedule.id,
        },
      })
    }
    // Studio di oggi già passato: resta da fare, ma non blocca il resto.
    const missedToday = valid
      .filter(({ when }) => sameDay(when, now) && when.getTime() <= now.getTime() - justStartedMs)
      .at(-1)
    if (missedToday && missedToday.schedule.id !== nextFuture?.schedule.id) {
      const { schedule, when } = missedToday
      candidates.push({
        priority: 65,
        sessionTopicId: schedule.topicId,
        step: {
          kind: 'studio-oggi',
          key: `studio:${schedule.id}`,
          title: 'Studio programmato da recuperare',
          detail: `${plain(schedule.title) || 'Studio personale'} · era oggi alle ${timeLabel(when)}: puoi farlo ora`,
          actionLabel: 'Inizia ora',
          topicId: schedule.topicId,
          scheduleId: schedule.id,
        },
      })
    }
  }

  if (features.decisioni) {
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const due = asArray(input.decisions)
      .filter((d) => d.status !== 'decisa' && typeof d.reviewDate === 'string' && d.reviewDate && d.reviewDate <= todayKey)
      .sort((a, b) => String(a.reviewDate || '').localeCompare(String(b.reviewDate || '')))[0]
    if (due) {
      const reviewDay = new Date(`${due.reviewDate}T12:00:00`)
      const whenText = Number.isNaN(reviewDay.getTime())
        ? ''
        : sameDay(reviewDay, now)
          ? ' · da rivedere oggi'
          : ` · da rivedere dal ${new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' }).format(reviewDay)}`
      candidates.push({
        priority: 30,
        step: {
          kind: 'decisione-da-rivedere',
          key: `decisione:${due.id}`,
          title: 'Una decisione da rivedere',
          detail: `${plain(due.title) || 'Decisione in sospeso'}${whenText}`,
          actionLabel: 'Rivedi la decisione',
          decisionId: due.id,
        },
      })
    }
  }

  if (input.readingPlan && features.lettureBibbia !== false) {
    candidates.push({
      priority: 40,
      step: {
        kind: 'lettura',
        key: `lettura:${input.readingPlan.id}`,
        title: 'Lettura del giorno',
        detail: [plain(input.readingPlan.title), plain(input.readingPlan.label)].filter(Boolean).join(' · ') || 'Lettura Bibbia',
        actionLabel: 'Riprendi la lettura',
        readingPlanId: input.readingPlan.id,
      },
    })
  }

  const reviewDue = finiteNumber(input.reviewDue, 0)
  if (reviewDue > 0) {
    candidates.push({
      priority: 45,
      step: {
        kind: 'ripasso',
        key: 'ripasso',
        title: 'Un piccolo ripasso',
        detail: reviewDue === 1
          ? '1 scheda da ripassare con calma'
          : `${reviewDue} schede da ripassare con calma`,
        actionLabel: 'Vai al ripasso',
      },
    })
  }

  const draftPractice = normalized(input.sessionDraft?.practice)
  const practiceTopic = topics.find((t) =>
    asArray(t.practices).some(
      (p) => !p.tried && plain(p.action) && normalized(p.action) !== draftPractice,
    ),
  )
  const practice = practiceTopic
    ? asArray(practiceTopic.practices).find(
        (p) => !p.tried && plain(p.action) && normalized(p.action) !== draftPractice,
      )
    : undefined
  if (practiceTopic && practice) {
    candidates.push({
      priority: 50,
      step: {
        kind: 'pratica',
        key: `pratica:${practice.id || normalized(practice.action)}`,
        title: 'Una pratica da provare',
        detail: `${plain(practice.action)} · ${plain(practiceTopic.title)}`,
        actionLabel: 'Apri le pratiche',
        topicId: practiceTopic.id,
        practiceId: practice.id,
      },
    })
  }

  if (input.pathStep && sessioneOn) {
    const stepTitle = plain(input.pathStep.stepTitle)
    if (stepTitle) {
      candidates.push({
        priority: 55,
        sessionTopicId: input.pathStep.topicId,
        step: {
          kind: 'tappa-percorso',
          key: `tappa:${input.pathStep.pathId}`,
          title: 'Tappa del percorso settimanale',
          detail: [plain(input.pathStep.pathTitle), stepTitle].filter(Boolean).join(' · '),
          actionLabel: 'Sessione su questa tappa',
          topicId: input.pathStep.topicId,
          seedGoal: plain(input.pathStep.stepGoal) || stepTitle,
        },
      })
    }
  }

  if (input.focusTopic && sessioneOn) {
    candidates.push({
      priority: 70,
      sessionTopicId: input.focusTopic.id,
      step: {
        kind: 'argomento',
        key: `argomento:${input.focusTopic.id}`,
        title: 'Pronto per studiare',
        detail: plain(input.focusTopic.title) || 'Il tuo argomento di studio',
        actionLabel: 'Inizia una sessione',
        topicId: input.focusTopic.id,
      },
    })
  }

  candidates.sort((a, b) => a.priority - b.priority)

  // Niente doppioni: stessa chiave una volta sola, e una sola azione
  // che avvia una sessione sullo stesso argomento (la più urgente).
  const seenKeys = new Set<string>()
  const seenSessionTopics = new Set<string>()
  const steps: NextStep[] = []
  for (const candidate of candidates) {
    if (seenKeys.has(candidate.step.key)) continue
    const sessionTopic = candidate.sessionTopicId
    if (sessionTopic) {
      if (seenSessionTopics.has(sessionTopic)) continue
      seenSessionTopics.add(sessionTopic)
    }
    seenKeys.add(candidate.step.key)
    steps.push(candidate.step)
  }

  if (steps.length === 0) {
    // Il riepilogo deve dire la verità: se esistono argomenti (anche
    // archiviati) non è il «primo» argomento, e se non c'è davvero
    // niente lo si dice con la prossima azione, non con «niente da fare».
    if (topics.length > 0) {
      steps.push({
        kind: 'nuovo-argomento',
        key: 'nuovo-argomento',
        title: 'Pronto per un nuovo argomento',
        detail: 'I tuoi argomenti sono a posto. Quando vuoi, scegline uno nuovo da studiare.',
        actionLabel: 'Crea un nuovo argomento',
      })
    } else {
      steps.push({
        kind: 'primo-passo',
        key: 'primo-passo',
        title: 'Inizia da un argomento',
        detail: 'Scegli un tema che ti sta a cuore: da lì nasce il tuo percorso di studio.',
        actionLabel: 'Crea il primo argomento',
      })
    }
  }

  return steps
}

/** Sceglie il prossimo passo più utile per oggi, in ordine di urgenza. */
export function pickNextStep(input: NextStepInput): NextStep {
  return listTodaySteps(input)[0]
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
    return 'Sei senza rete: i dati sono salvati su questo telefono.'
  }
  const last = active
    .map((s) => s.lastSyncedAt)
    .filter((v): v is string => typeof v === 'string' && Boolean(v))
    .sort()
    .at(-1)
  if (last) return `${syncedLabel(last, now)}.`
  return 'Sincronizzazione attiva.'
}
