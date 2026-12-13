/** Guida gentile al primo avvio (proposta 21): tre schermate semplici
 * «Studia, prepara, ritrova» e la scelta delle sole sezioni che Andrea
 * usa. Si mostra solo alla prima apertura, si può saltare, si richiama
 * da Impostazioni e non blocca mai chi ha già dati nell'app. */
import type { FeatureFlags } from '../types'

export const WELCOME_STEPS = [
  {
    title: 'Studia',
    text: 'Da «Oggi» parti sempre dal prossimo passo. In «Studia» trovi la sessione guidata, un passo alla volta, le letture della Bibbia e gli argomenti, con materiale da jw.org.',
  },
  {
    title: 'Prepara',
    text: 'In «Prepara» ti prepari con calma: schede per il ministero, il discorso da scrivere e provare, e le decisioni da valutare un passo alla volta.',
  },
  {
    title: 'Ritrova',
    text: 'In «Quaderno» e nel Diario ritrovi i tuoi studi. Con «Cerca in tutta l’app» trovi tutto da ovunque, anche una parola scritta tempo fa.',
  },
] as const

/** Sezioni facoltative che si possono spegnere nella guida.
 * Spente non si perdono: si riaccendono rivedendo la guida da
 * Impostazioni, oppure in Completa → Avanzate → Funzioni. */
export const WELCOME_OPTIONAL_SECTIONS: Array<{
  key: keyof FeatureFlags
  label: string
  description: string
}> = [
  { key: 'lettureBibbia', label: 'Letture Bibbia', description: 'Piani di lettura e capitoli' },
  { key: 'ministero', label: 'Ministero', description: 'Schede per le conversazioni' },
  { key: 'discorso', label: 'Discorso', description: 'Scrivi, prova e registra' },
  { key: 'decisioni', label: 'Decisioni', description: 'Valuta una scelta con calma' },
  { key: 'videoStudio', label: 'Video', description: 'Studia dai video salvati' },
  { key: 'pdfJwpub', label: 'Convertitore PDF', description: 'Trasforma i PDF in e-book' },
  { key: 'assistente', label: 'Assistente', description: 'Domande e aiuto in chat' },
]

export type WelcomeDataCounts = {
  topics: number
  decisions: number
  sessionLogs: number
  schedules: number
  savedResources: number
  bibleReadingPlans: number
  ministryNotes: number
  ministryCards: number
  studyPaths: number
  discourseNotes: number
  savedVideoTranscripts: number
  aiMessages: number
  hasSessionDraft: boolean
}

/** Chi ha già studi o dati nell'app non deve mai essere bloccato
 * dalla guida: per lui conta come già vista. */
export function hasUserData(counts: WelcomeDataCounts): boolean {
  return (
    counts.hasSessionDraft ||
    counts.topics > 0 ||
    counts.decisions > 0 ||
    counts.sessionLogs > 0 ||
    counts.schedules > 0 ||
    counts.savedResources > 0 ||
    counts.bibleReadingPlans > 0 ||
    counts.ministryNotes > 0 ||
    counts.ministryCards > 0 ||
    counts.studyPaths > 0 ||
    counts.discourseNotes > 0 ||
    counts.savedVideoTranscripts > 0 ||
    counts.aiMessages > 0
  )
}

export function shouldShowWelcomeGuide(options: {
  done: unknown
  hasData: boolean
  forced: boolean
  hydrated: boolean
}): boolean {
  if (!options.hydrated) return false
  if (options.forced) return true
  return options.done !== true && !options.hasData
}
