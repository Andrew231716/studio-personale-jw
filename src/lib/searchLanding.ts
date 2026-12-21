import type {
  AppView,
  BibleReadingPlan,
  DecisionItem,
  StudyTopic,
} from '../types'
import type { DecisionStep, NotebookTab } from './simpleFlows'
import { DECISION_FLOW_STEPS, NOTEBOOK_TABS } from './simpleFlows'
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
  /** Testo intero che ha combaciato nella ricerca. */
  matchedText?: string
  /** Solo Quaderno: scheda dove sta il contenuto cercato. */
  notebookTab?: NotebookTab
  /** Solo Decisioni: passo dove sta il contenuto cercato. */
  decisionStep?: DecisionStep
  /** Solo Letture: «Leggi» o «Piano» secondo il contenuto cercato. */
  readingTab?: 'lettura' | 'piano'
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
    matchedText: result.matchedText,
    request,
  }
}

export function landingMessage(landing: SearchLanding, found: boolean): string {
  if (found) return `Aperto in ${landing.viewLabel}: «${landing.title}»`
  return `Aperto in ${landing.viewLabel}. Non ho trovato «${landing.title}» in pagina: potrebbe essere stato eliminato.`
}

function sameText(field: string | undefined, matchedText: string | undefined): boolean {
  if (!field?.trim() || !matchedText?.trim()) return false
  return field.trim() === matchedText.trim()
}

/**
 * Quaderno: in quale scheda sta il contenuto cercato, e quale voce
 * evidenziare. Senza questo l'atterraggio mostrava la scheda ricordata
 * e il risultato restava invisibile in un'altra scheda.
 */
export function notebookLandingFor(
  topic: StudyTopic,
  matchedText: string | undefined,
): { tab: NotebookTab; tabLabel: string; targetId: string } {
  const label = (tab: NotebookTab) =>
    NOTEBOOK_TABS.find((item) => item.id === tab)?.label || tab
  const objectiveIndex = topic.objectives.findIndex((item) => sameText(item, matchedText))
  if (objectiveIndex >= 0) {
    return { tab: 'obiettivi', tabLabel: label('obiettivi'), targetId: `notebook-objective-${objectiveIndex}` }
  }
  const reflection = topic.reflections.find(
    (item) => sameText(item.prompt, matchedText) || sameText(item.response, matchedText),
  )
  if (reflection) {
    return { tab: 'domande', tabLabel: label('domande'), targetId: `notebook-reflection-${reflection.id}` }
  }
  const question = topic.questions.find(
    (item) => sameText(item.question, matchedText) || sameText(item.answer, matchedText),
  )
  if (question) {
    return { tab: 'domande', tabLabel: label('domande'), targetId: `notebook-question-${question.id}` }
  }
  const practice = topic.practices.find(
    (item) => sameText(item.action, matchedText) || sameText(item.outcome, matchedText),
  )
  if (practice) {
    return { tab: 'pratiche', tabLabel: label('pratiche'), targetId: `notebook-practice-${practice.id}` }
  }
  const resource = topic.resources.find(
    (item) => sameText(item.title, matchedText) || sameText(item.notes, matchedText),
  )
  if (resource) {
    return { tab: 'materiali', tabLabel: label('materiali'), targetId: `notebook-resource-${resource.id}` }
  }
  // Appunti (perché mi interessa / trascrizione) o solo titolo.
  return { tab: 'appunti', tabLabel: label('appunti'), targetId: 'notebook-notes' }
}

/** Decisioni: il passo dove sta il contenuto cercato. */
export function decisionStepFor(
  decision: DecisionItem,
  matchedText: string | undefined,
): { step: DecisionStep; stepLabel: string } {
  const pick = (step: DecisionStep) => ({
    step,
    stepLabel: DECISION_FLOW_STEPS.find((item) => item.id === step)?.label || step,
  })
  if (
    decision.priorities.some((item) => sameText(item.label, matchedText) || sameText(item.note, matchedText)) ||
    decision.pros.some((item) => sameText(item, matchedText)) ||
    decision.cons.some((item) => sameText(item, matchedText))
  ) return pick('procontro')
  if (
    decision.relatedResources.some(
      (item) => sameText(item.title, matchedText) || sameText(item.notes, matchedText),
    )
  ) return pick('materiale')
  if (
    [decision.conclusion, decision.chosenDecision, decision.honestMotivations,
     decision.conclusionsSummary, decision.nextStepsPlan]
      .some((item) => sameText(item, matchedText))
  ) return pick('conclusione')
  return pick('scelta')
}

/** Letture: risposte/riflessioni/piano stanno in «Piano», il resto in «Leggi». */
export function readingTabFor(
  plan: BibleReadingPlan,
  matchedText: string | undefined,
): 'lettura' | 'piano' {
  const answers = Object.values(plan.studyProgress?.answers || {}).flat()
  if (
    answers.some((item) => sameText(item, matchedText)) ||
    sameText(plan.studyProgress?.action, matchedText) ||
    (plan.reflections || []).some((item) => sameText(item.text, matchedText)) ||
    sameText(plan.plan, matchedText)
  ) return 'piano'
  return 'lettura'
}
