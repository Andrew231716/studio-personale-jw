import type { AppView } from '../types'
import type { StudySearchKind, StudySearchResult } from './studySearch'

/**
 * Atterraggio della ricerca globale (Pacchetto 5): ogni risultato ha una
 * sezione di destinazione, un id target in quella vista e un messaggio
 * «Aperto in …» così il tocco porta davvero lì, in modo visibile.
 */

export interface SearchLanding {
  kind: StudySearchKind
  id: string
  title: string
  view: AppView
  /** Nome della sezione in italiano semplice, per «Aperto in …». */
  viewLabel: string
  /** Id dell'elemento da evidenziare e portare in vista. */
  targetId: string
  /** Solo Ministero: scheda conversazione o nota visita. */
  ministryKind?: 'scheda' | 'nota'
  /** Solo Obiettivi: decisione a cui appartiene l'obiettivo. */
  decisionId?: string
  /** Cambia a ogni tocco, anche sullo stesso risultato. */
  request: string
}

const LANDING: Record<StudySearchKind, { view: AppView; viewLabel: string }> = {
  quaderno: { view: 'studio', viewLabel: 'Quaderno' },
  percorso: { view: 'argomenti', viewLabel: 'Argomenti · Percorso di studio' },
  sessione: { view: 'diario', viewLabel: 'Diario' },
  materiale: { view: 'salvati', viewLabel: 'Da leggere' },
  ricerca: { view: 'salvati', viewLabel: 'Da leggere' },
  lettura: { view: 'lettureBibbia', viewLabel: 'Letture Bibbia' },
  decisione: { view: 'decisioni', viewLabel: 'Decisioni' },
  obiettivo: { view: 'obiettiviDecisioni', viewLabel: 'Obiettivi' },
  discorso: { view: 'discorso', viewLabel: 'Discorso' },
  ministero: { view: 'ministero', viewLabel: 'Ministero' },
  video: { view: 'videoStudio', viewLabel: 'Video' },
  programma: { view: 'home', viewLabel: 'Oggi · Programma studio' },
}

export function searchTargetId(kind: StudySearchKind, id: string): string {
  return `studio-search-${kind}-${id}`
}

export function landingForResult(
  result: StudySearchResult,
  request: string,
): SearchLanding {
  const target = LANDING[result.kind]
  return {
    kind: result.kind,
    id: result.id,
    title: result.title,
    view: target.view,
    viewLabel: target.viewLabel,
    targetId: searchTargetId(result.kind, result.id),
    ministryKind: result.ministryKind,
    decisionId: result.decisionId,
    request,
  }
}

export function landingMessage(landing: SearchLanding, found: boolean): string {
  if (found) return `Aperto in ${landing.viewLabel}: «${landing.title}»`
  return `Aperto in ${landing.viewLabel}. Non ho trovato «${landing.title}» in pagina: potrebbe essere stato eliminato.`
}
