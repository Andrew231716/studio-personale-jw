/**
 * Decisione all'avvio di una sessione (Pacchetto 5: niente tocchi a vuoto).
 *
 * Se esiste già una bozza su un altro argomento, non si apre in silenzio
 * la bozza vecchia e non la si sostituisce in silenzio: si chiede ad
 * Andrea «Riprendi [X] o ricomincia con [Y]?». La bozza viene sostituita
 * solo dopo la sua scelta esplicita.
 */

export type SessionStartDecision = 'nuova' | 'riprendi' | 'chiedi'

export interface PendingSessionStart {
  /** Argomento della bozza già in corso (null = sessione libera). */
  draftTopicId: string | null
  draftTitle: string
  /** Argomento richiesto con il tocco (null = sessione libera). */
  requestedTopicId: string | null
  requestedTitle: string
  mode?: 'rapida' | 'completa'
  /** Obiettivo preciso della richiesta (es. tappa del percorso). */
  seedGoal?: string
}

export function sessionTopicTitle(
  topicId: string | null,
  topics: Array<{ id: string; title: string }>,
): string {
  if (!topicId) return 'Sessione libera'
  return topics.find((topic) => topic.id === topicId)?.title.trim() || 'Sessione libera'
}

/**
 * - nessuna bozza: si crea la nuova sessione;
 * - bozza sullo stesso argomento (o richiesta senza argomento preciso):
 *   si riprende direttamente, senza domande;
 * - bozza su un altro argomento: si chiede prima di toccare qualsiasi cosa.
 */
export function decideSessionStart(input: {
  draftTopicId: string | null | undefined
  hasDraft: boolean
  /** undefined = nessuna richiesta precisa (es. «continua» generico). */
  requestedTopicId: string | null | undefined
}): SessionStartDecision {
  if (!input.hasDraft) return 'nuova'
  if (input.requestedTopicId === undefined) return 'riprendi'
  if ((input.draftTopicId ?? null) === input.requestedTopicId) return 'riprendi'
  return 'chiedi'
}

export function pendingSessionStart(input: {
  draftTopicId: string | null
  requestedTopicId: string | null
  mode?: 'rapida' | 'completa'
  seedGoal?: string
  topics: Array<{ id: string; title: string }>
}): PendingSessionStart {
  return {
    draftTopicId: input.draftTopicId,
    draftTitle: sessionTopicTitle(input.draftTopicId, input.topics),
    requestedTopicId: input.requestedTopicId,
    requestedTitle: sessionTopicTitle(input.requestedTopicId, input.topics),
    mode: input.mode,
    seedGoal: input.seedGoal,
  }
}
