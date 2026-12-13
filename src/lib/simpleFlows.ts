/**
 * Semplificazioni medie 12–16: passi e schede, uno alla volta.
 * Solo logica pura (nomi, ordine, cosa si può aprire): i dati restano
 * dove sono sempre stati, niente viene rimosso o spostato di archivio.
 */

/* 12 · Decisioni a passi: Scelta → Pro e contro → Materiale → Conclusione */
export type DecisionStep = 'scelta' | 'procontro' | 'materiale' | 'conclusione'

export const DECISION_FLOW_STEPS: Array<{ id: DecisionStep; label: string; hint: string }> = [
  { id: 'scelta', label: 'La scelta', hint: 'Scrivi la scelta, il contesto e i tuoi appunti di preghiera.' },
  { id: 'procontro', label: 'Pro e contro', hint: 'Cosa conta per te, i vantaggi e i rischi, con calma.' },
  { id: 'materiale', label: 'Materiale', hint: 'Scritture, articoli, video e argomenti di studio collegati.' },
  { id: 'conclusione', label: 'Conclusione', hint: 'La tua conclusione, i passi dopo e gli obiettivi.' },
]

export function normalizeDecisionStep(value: unknown): DecisionStep {
  return DECISION_FLOW_STEPS.some((step) => step.id === value)
    ? (value as DecisionStep)
    : 'scelta'
}

export function decisionStepIndex(step: DecisionStep): number {
  return DECISION_FLOW_STEPS.findIndex((item) => item.id === step)
}

/** Passo prima/dopo, senza uscire dai bordi. */
export function decisionStepAt(index: number): DecisionStep {
  const clamped = Math.min(Math.max(index, 0), DECISION_FLOW_STEPS.length - 1)
  return DECISION_FLOW_STEPS[clamped].id
}

/* 13 · Quaderno a schede: Obiettivi · Domande · Pratiche (+ Appunti, Materiali) */
export type NotebookTab = 'obiettivi' | 'domande' | 'pratiche' | 'appunti' | 'materiali'

export const NOTEBOOK_TABS: Array<{ id: NotebookTab; label: string }> = [
  { id: 'obiettivi', label: 'Obiettivi' },
  { id: 'domande', label: 'Domande' },
  { id: 'pratiche', label: 'Pratiche' },
  { id: 'appunti', label: 'Appunti' },
  { id: 'materiali', label: 'Materiali' },
]

export function normalizeNotebookTab(value: unknown): NotebookTab {
  return NOTEBOOK_TABS.some((tab) => tab.id === value) ? (value as NotebookTab) : 'obiettivi'
}

/** Vecchi collegamenti (#notebook-…) continuano ad aprire la scheda giusta. */
export function notebookTabForHash(hash: string): NotebookTab | null {
  if (hash === '#notebook-resources' || hash === '#notebook-materiali') return 'materiali'
  if (hash === '#notebook-practice' || hash === '#notebook-pratiche') return 'pratiche'
  if (hash === '#notebook-notes' || hash === '#notebook-appunti') return 'appunti'
  if (hash === '#notebook-objectives' || hash === '#notebook-obiettivi') return 'obiettivi'
  if (hash === '#notebook-questions' || hash === '#notebook-domande') return 'domande'
  if (hash.startsWith('#notebook-reflection-')) return 'domande'
  return null
}

/* 14 · Ministero a schede: Conversazioni · Visite (il resto in «Altro») */
export type MinistryTab = 'conversazioni' | 'visite' | 'articoli' | 'video'

export const MINISTRY_MAIN_TABS: Array<{ id: 'conversazioni' | 'visite'; label: string }> = [
  { id: 'conversazioni', label: 'Conversazioni' },
  { id: 'visite', label: 'Visite' },
]

export function isMinistryMainTab(tab: MinistryTab): tab is 'conversazioni' | 'visite' {
  return tab === 'conversazioni' || tab === 'visite'
}

/* 15 · Letture pulite: un capitolo alla volta, «Capitolo finito» in basso */
/** Primo capitolo non ancora finito; -1 se sono finiti tutti. */
export function nextUnreadIndex(texts: string[], completed: string[]): number {
  return texts.findIndex((text) => !completed.includes(text))
}

export function clampReadingIndex(index: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(Math.max(index, 0), total - 1)
}

/** Segna un capitolo come finito, senza doppioni e senza perdere gli altri. */
export function markReadingDone(completed: string[], text: string): string[] {
  return completed.includes(text) ? completed : [...completed, text]
}

/* 16 · Video e PDF a 3 passi numerati */
export const VIDEO_STEPS = [
  { id: 1, label: 'Incolla il link' },
  { id: 2, label: 'Leggi e guarda' },
  { id: 3, label: 'Salva gli appunti' },
] as const

export const PDF_STEPS = [
  { id: 1, label: 'Scegli il file' },
  { id: 2, label: 'Aspetta e leggi' },
  { id: 3, label: 'Salva' },
] as const

export type StepState = 'done' | 'current' | 'todo'

export function stepState(current: number, step: number): StepState {
  if (step < current) return 'done'
  if (step === current) return 'current'
  return 'todo'
}

/** Video: il passo 2 serve la trascrizione, il 3 serve la guida. */
export function canOpenVideoStep(step: number, hasTranscript: boolean, hasGuide: boolean): boolean {
  if (step <= 1) return true
  if (step === 2) return hasTranscript
  return hasGuide
}

/** PDF: il passo 2 serve il file, il 3 serve il testo letto. */
export function canOpenPdfStep(step: number, hasFile: boolean, hasExtract: boolean): boolean {
  if (step <= 1) return true
  if (step === 2) return hasFile
  return hasExtract
}
