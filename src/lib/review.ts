import type { ReviewProgress, StudySessionLog } from '../types'

/**
 * Ripasso gentile (proposta 17).
 *
 * I punti chiave e i versetti degli studi passati tornano in Home
 * «Oggi» a distanza di tempo: dopo 1 giorno, poi dopo una settimana,
 * poi dopo un mese. Niente punteggi e niente classifiche: solo due
 * pulsanti, «Lo ricordo» e «Da rivedere». Se tocchi «Da rivedere»,
 * la scheda torna domani e il percorso ricomincia da capo, senza
 * fretta e senza sensi di colpa.
 *
 * Il contenuto si legge sempre dallo studio salvato (sessionLogs):
 * qui si tiene solo a che punto è il ripasso di ciascuna scheda.
 * Se uno studio viene eliminato, le sue schede spariscono da sole;
 * se viene ripristinato dal cestino, il ripasso torna com'era.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** Attese tra un ripasso e l'altro, in giorni: 1, 7, 30. */
export const REVIEW_INTERVALS_DAYS = [1, 7, 30] as const

export interface ReviewCard {
  /** Id stabile della scheda: `sessionLogId:punto` o `sessionLogId:versetto`. */
  id: string
  sessionLogId: string
  kind: 'punto' | 'versetto'
  /** Titolo dello studio da cui viene la scheda. */
  topicTitle: string
  /** Il punto chiave o il versetto da ricordare. */
  text: string
  /** Quando è stato fatto lo studio (ISO). */
  studiedAt: string
  stage: 0 | 1 | 2 | 3
  dueAt: string
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function validTime(value: unknown): number {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) ? time : NaN
}

export function reviewCardId(sessionLogId: string, kind: 'punto' | 'versetto'): string {
  return `${sessionLogId}:${kind}`
}

/**
 * Legge i progressi di ripasso salvati in modo difensivo: dati vecchi,
 * mancanti o strani non devono mai far cadere l'app.
 */
export function normalizeReviewProgress(raw: unknown): ReviewProgress[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, ReviewProgress>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const sessionLogId = clean(e.sessionLogId)
    const kind = e.kind === 'versetto' ? 'versetto' : e.kind === 'punto' ? 'punto' : null
    if (!sessionLogId || !kind) continue
    const stageNumber = typeof e.stage === 'number' ? Math.floor(e.stage) : NaN
    if (!Number.isFinite(stageNumber) || stageNumber < 0 || stageNumber > 3) continue
    const stage = stageNumber as ReviewProgress['stage']
    const dueTime = validTime(e.dueAt)
    if (stage < 3 && !Number.isFinite(dueTime)) continue
    const updatedTime = validTime(e.updatedAt)
    const createdTime = validTime(e.createdAt)
    const item: ReviewProgress = {
      id: reviewCardId(sessionLogId, kind),
      sessionLogId,
      kind,
      stage,
      dueAt: stage >= 3 ? '' : new Date(dueTime).toISOString(),
      lastReviewedAt: Number.isFinite(validTime(e.lastReviewedAt))
        ? new Date(validTime(e.lastReviewedAt)).toISOString()
        : undefined,
      createdAt: Number.isFinite(createdTime)
        ? new Date(createdTime).toISOString()
        : new Date(Number.isFinite(updatedTime) ? updatedTime : 0).toISOString(),
      updatedAt: Number.isFinite(updatedTime)
        ? new Date(updatedTime).toISOString()
        : new Date(Number.isFinite(createdTime) ? createdTime : 0).toISOString(),
    }
    const prev = byId.get(item.id)
    if (!prev || item.updatedAt >= prev.updatedAt) byId.set(item.id, item)
  }
  return [...byId.values()].slice(0, 400)
}

/** Tutte le schede di ripasso che nascono dagli studi salvati. */
export function buildReviewCards(
  logs: StudySessionLog[],
  progress: ReviewProgress[],
): ReviewCard[] {
  const progressById = new Map(normalizeReviewProgress(progress).map((p) => [p.id, p]))
  const cards: ReviewCard[] = []
  for (const log of Array.isArray(logs) ? logs : []) {
    if (!log || typeof log.id !== 'string' || !log.id) continue
    const studiedTime = validTime(log.completedAt)
    if (!Number.isFinite(studiedTime)) continue
    const sources: Array<{ kind: 'punto' | 'versetto'; text: string }> = [
      { kind: 'punto', text: clean(log.highlight) },
      { kind: 'versetto', text: clean(log.keyVerse) },
    ]
    for (const source of sources) {
      if (!source.text) continue
      const id = reviewCardId(log.id, source.kind)
      const saved = progressById.get(id)
      cards.push({
        id,
        sessionLogId: log.id,
        kind: source.kind,
        topicTitle: clean(log.topicTitle) || 'Studio personale',
        text: source.text,
        studiedAt: new Date(studiedTime).toISOString(),
        stage: saved?.stage ?? 0,
        dueAt:
          saved?.dueAt ||
          new Date(studiedTime + REVIEW_INTERVALS_DAYS[0] * DAY_MS).toISOString(),
      })
    }
  }
  return cards
}

/**
 * Le schede da ripassare adesso: quelle scadute, le più vecchie prima.
 * Al massimo poche per volta, per non riempire la Home.
 */
export function dueReviewCards(
  logs: StudySessionLog[],
  progress: ReviewProgress[],
  now = new Date(),
  limit = 3,
): ReviewCard[] {
  return buildReviewCards(logs, progress)
    .filter((card) => card.stage < 3 && Date.parse(card.dueAt) <= now.getTime())
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.studiedAt.localeCompare(b.studiedAt))
    .slice(0, Math.max(0, limit))
}

/** Quante schede sono in attesa di ripasso (anche oltre quelle mostrate). */
export function countDueReviewCards(
  logs: StudySessionLog[],
  progress: ReviewProgress[],
  now = new Date(),
): number {
  return dueReviewCards(logs, progress, now, Number.POSITIVE_INFINITY).length
}

/**
 * «Lo ricordo»: la scheda torna tra una settimana, poi tra un mese,
 * poi il percorso è finito. L'attesa parte da oggi, così un ripasso
 * fatto in ritardo non fa scattare subito il prossimo.
 */
export function rememberReviewCard(card: ReviewCard, now = new Date()): ReviewProgress {
  const nextStage = Math.min(3, card.stage + 1) as ReviewProgress['stage']
  const waitDays =
    card.stage === 0
      ? REVIEW_INTERVALS_DAYS[1] - REVIEW_INTERVALS_DAYS[0]
      : card.stage === 1
        ? REVIEW_INTERVALS_DAYS[2] - REVIEW_INTERVALS_DAYS[1]
        : 0
  // Da 1 giorno a una settimana mancano 6 giorni; da una settimana a
  // un mese ne mancano 23. In tutto: 1, 7 e 30 giorni dallo studio,
  // se i ripassi avvengono in tempo.
  const dueAt =
    nextStage >= 3 ? '' : new Date(now.getTime() + Math.max(1, waitDays) * DAY_MS).toISOString()
  return {
    id: card.id,
    sessionLogId: card.sessionLogId,
    kind: card.kind,
    stage: nextStage,
    dueAt,
    lastReviewedAt: now.toISOString(),
    createdAt: card.studiedAt,
    updatedAt: now.toISOString(),
  }
}

/**
 * «Da rivedere»: la scheda torna domani e il percorso ricomincia.
 * Nessun problema: rivedere è parte dello studio.
 */
export function reviewAgainCard(card: ReviewCard, now = new Date()): ReviewProgress {
  return {
    id: card.id,
    sessionLogId: card.sessionLogId,
    kind: card.kind,
    stage: 0,
    dueAt: new Date(now.getTime() + REVIEW_INTERVALS_DAYS[0] * DAY_MS).toISOString(),
    lastReviewedAt: now.toISOString(),
    createdAt: card.studiedAt,
    updatedAt: now.toISOString(),
  }
}

/** Frase gentile su quando la scheda tornerà, dopo «Lo ricordo». */
export function nextReviewLabel(card: ReviewCard): string {
  if (card.stage >= 2) return 'Ultimo ripasso: poi questa scheda è a posto.'
  if (card.stage === 1) return 'La prossima volta torna tra circa un mese.'
  return 'La prossima volta torna tra circa una settimana.'
}

/** Da quanto tempo è stato fatto lo studio, in parole semplici. */
export function studiedAgoLabel(studiedAt: string, now = new Date()): string {
  const time = validTime(studiedAt)
  if (!Number.isFinite(time)) return ''
  const days = Math.floor((now.getTime() - time) / DAY_MS)
  if (days <= 0) return 'studiato oggi'
  if (days === 1) return 'studiato ieri'
  if (days < 30) return `studiato ${days} giorni fa`
  const months = Math.floor(days / 30)
  return months === 1 ? 'studiato circa un mese fa' : `studiato circa ${months} mesi fa`
}
