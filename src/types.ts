export type ContentKind =
  | 'article'
  | 'video'
  | 'audio'
  | 'index'
  | 'book'
  | 'brochure'
  | 'bible'
  | 'other'

/** Sezioni come sulla ricerca / biblioteca di jw.org */
export type JwSectionId =
  | 'articoli'
  | 'libri'
  | 'opuscoli'
  | 'video'
  | 'audio'
  | 'guida_ricerche'
  | 'indici'
  | 'bibbia'
  | 'volantini'
  | 'programmi'
  | 'altro'

export interface JwResult {
  id: string
  title: string
  snippet: string
  kind: ContentKind
  section: JwSectionId
  url: string
  wolUrl?: string
  lank?: string
  docid?: string
  image?: string
  duration?: string
  /** Contesto pubblicazione dall’API (es. «LIBRI», «LA TORRE DI GUARDIA») */
  context?: string
  subtype?: string
  rank?: number
  themeScore?: number
  matchedQueries?: string[]
}

export interface JwResultSection {
  id: JwSectionId
  label: string
  items: JwResult[]
}

export interface JwDeepSearchResult {
  sections: JwResultSection[]
  flat: JwResult[]
  queriesUsed: string[]
  themeTokens: string[]
}

export interface StudyResource {
  id: string
  title: string
  url: string
  kind: ContentKind
  notes?: string
  lank?: string
  docid?: string
  wolUrl?: string
  /** Codice bible= per versetti / libri */
  bible?: string
  /** Simbolo pubblicazione (es. rff, ia) */
  pub?: string
  libraryUrl?: string
}

/** Materiale jw.org salvato per uno studio futuro (non ancora legato a un argomento). */
export interface SavedResource extends StudyResource {
  studied?: boolean
  savedAt: string
  sourceQuery?: string
}

/** Ricerca salvata per riprenderla più tardi. */
export interface SavedSearch {
  id: string
  query: string
  createdAt: string
  note?: string
  resultCount?: number
}

export interface StudyTopic {
  id: string
  title: string
  interest: string
  status: 'da_iniziare' | 'in_corso' | 'approfondire' | 'completato'
  createdAt: string
  updatedAt: string
  objectives: string[]
  /** Casella «raggiunto» per obiettivo, stessa posizione di objectives. */
  objectivesDone?: boolean[]
  reflections: ReflectionPoint[]
  questions: StudyQuestion[]
  practices: PracticeItem[]
  resources: StudyResource[]
  schedule?: StudySchedule
  /** Trascrizione da sottotitoli di un video JW, se lo studio nasce da un video. */
  transcript?: string
  transcriptMeta?: {
    lank: string
    videoTitle: string
    sourceUrl?: string
    createdAt: string
    /** Intervallo usato per la trascrizione, in secondi. */
    rangeStartSec?: number
    rangeEndSec?: number
  }
}

/** Trascrizione salvata nella sezione Video → studio (persistente). */
export interface SavedVideoTranscript {
  id: string
  title: string
  lank: string
  sourceUrl: string
  progressiveUrl?: string
  language: string
  /** Cue VTT completi del video (per riaprire intervallo e karaoke). */
  cues: Array<{ start: string; end: string; text: string }>
  transcript: string
  timedText?: string
  rangeStartSec: number
  rangeEndSec: number
  createdAt: string
  updatedAt: string
  notes?: string
}

export interface ReflectionPoint {
  id: string
  prompt: string
  response: string
}

export interface StudyQuestion {
  id: string
  question: string
  answer: string
}

export interface PracticeItem {
  id: string
  action: string
  tried: boolean
  outcome: string
}

export interface StudySchedule {
  days: string[]
  minutesPerSession: number
  startDate?: string
  notes?: string
}

export type DecisionScale = 'piccola' | 'grande'

/** Obiettivo pratico collegato a una decisione. */
export interface DecisionGoal {
  id: string
  title: string
  done: boolean
  notes?: string
  /** Scadenza (YYYY-MM-DD), opzionale. */
  dueDate?: string
  createdAt: string
}

export interface DecisionItem {
  reviewDate?: string
  id: string
  title: string
  context: string
  scale: DecisionScale
  priorities: PriorityItem[]
  pros: string[]
  cons: string[]
  /** Argomenti di studio collegati (anche più di uno) come base per decidere. */
  linkedTopicIds?: string[]
  relatedResources: StudyResource[]
  conclusion: string
  prayerNotes: string
  /** La scelta effettivamente presa (onesta). */
  chosenDecision?: string
  /** Motivazioni scritte in modo onesto, anche se scomode. */
  honestMotivations?: string
  /** Analisi di lucidità / ragionevolezza basata su jw.org. */
  lucidityAnalysis?: string
  lucidityAnalyzedAt?: string
  /** Elaborazione AI (pro/contro / conclusione) salvata. */
  aiElaboration?: string
  /** Riassunto della decisione presa. */
  conclusionsSummary?: string
  /** Obiettivi/passi dopo la decisione e possibili conseguenze (testo). */
  nextStepsPlan?: string
  /** Obiettivi gestibili (fatti / da fare). */
  goals?: DecisionGoal[]
  status: 'aperta' | 'in_valutazione' | 'decisa'
  createdAt: string
  updatedAt: string
}

export interface PriorityItem {
  id: string
  label: string
  weight: number
  note: string
}

export interface AiSource {
  title: string
  url: string
  /**
   * Vero solo se la risposta cita davvero questa fonte (link o titolo
   * nel testo). Assente/false = risultato di ricerca consultato.
   */
  cited?: boolean
}

export interface AiMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: string
  /** Fonti jw.org usate per questa risposta (solo assistente). */
  sources?: AiSource[]
  /** Vero se la ricerca non ha trovato materiale su jw.org. */
  noSources?: boolean
}

export type AppView =
  | 'home'
  | 'argomenti'
  | 'sessione'
  | 'studio'
  | 'diario'
  | 'pdfJwpub'
  | 'videoStudio'
  | 'salvati'
  | 'lettureBibbia'
  | 'ministero'
  | 'discorso'
  | 'decisioni'
  | 'obiettiviDecisioni'
  | 'assistente'
  | 'impostazioni'

export type DiscourseSectionKind = 'libera' | 'introduzione' | 'punto' | 'conclusione'

export interface DiscourseSection {
  id: string
  kind: DiscourseSectionKind
  title: string
  body: string
  /**
   * Obiettivo facoltativo del blocco, in minuti. Vuoto = nessun obiettivo:
   * mai preimpostato, si imposta solo se lo scrive Andrea.
   */
  minutes?: number
  recordedDurationMs?: number
  revision?: { text: string; source: 'ai' | 'local'; recordingId?: string }
}

/**
 * Sezione di Discorso: «mio» = discorso che preparo io,
 * «ascoltato» = discorso di un altro relatore (appunti e registrazione).
 */
export type DiscourseKind = 'mio' | 'ascoltato'

/** Bozza appunti per un discorso pubblico. */
export interface DiscourseNote {
  id: string
  title: string
  /** Testo unificato (compatibilità / export). */
  body: string
  sections?: DiscourseSection[]
  /**
   * Dato vecchio (somma dei minuti dei blocchi): non è la durata del
   * discorso e non viene più mostrato né ricalcolato. Resta solo nei
   * discorsi salvati prima, finché una modifica ai blocchi lo toglie.
   */
  estimatedMinutes?: number
  /**
   * Durata del discorso in secondi. Assente = durata non impostata:
   * nessun valore inventato. La imposta Andrea a mano oppure si
   * aggiorna da sola con la somma delle registrazioni.
   */
  durationSeconds?: number
  /** Da dove viene la durata: scritta a mano o dalle registrazioni. */
  durationSource?: 'manuale' | 'registrazione'
  /**
   * La migrazione dei vecchi 8 minuti preimpostati è già stata valutata
   * per questo discorso (o è nato dopo): un obiettivo di 8 minuti scelto
   * a mano non deve mai essere cancellato come fosse il vecchio preset.
   */
  durationMigrated?: boolean
  /**
   * Sezione del discorso. Assente nei discorsi salvati prima delle due
   * sezioni: si leggono come «mio», senza riscrivere i dati.
   */
  kind?: DiscourseKind
  /** Relatore, solo per i discorsi ascoltati. */
  speaker?: string
  /** Data in cui il discorso è stato fatto o ascoltato (AAAA-MM-GG). */
  talkDate?: string
  /** Scheda Ministero da cui è nata la bozza. */
  sourceMinistryNoteId?: string
  createdAt: string
  updatedAt: string
}

export type SummaryPeriod = 'giorno' | 'settimana' | 'mese'

export type BibleReadingKind = 'personaggio' | 'racconto' | 'libro' | 'tema'

export interface BibleScriptureRef {
  id: string
  label: string
  /** Codice bible= jw.org / JW Library */
  bible?: string
  url?: string
  note?: string
}

export interface BibleReflection {
  id: string
  text: string
  createdAt: string
}

export interface BibleReadingProgress {
  completedReadings?: string[]
  answers?: Record<string, string>
  action?: string
  actionDone?: boolean
}

export interface BibleReadingPlan {
  id: string
  title: string
  kind: BibleReadingKind
  query: string
  plan: string
  aiEnriched?: boolean
  studyProgress?: BibleReadingProgress
  notebookTopicId?: string
  resources: StudyResource[]
  scriptures?: BibleScriptureRef[]
  reflections?: BibleReflection[]
  blurb?: string
  createdAt: string
  updatedAt?: string
}

/**
 * Ripasso gentile: a che punto è il ripasso di un punto chiave o di
 * un versetto di uno studio passato. Il contenuto resta nello studio
 * (sessionLogs): qui c'è solo quando riproporlo.
 */
export interface ReviewProgress {
  /** Id stabile: `sessionLogId:punto` oppure `sessionLogId:versetto`. */
  id: string
  sessionLogId: string
  kind: 'punto' | 'versetto'
  /** 0 = dopo 1 giorno, 1 = dopo una settimana, 2 = dopo un mese, 3 = finito. */
  stage: 0 | 1 | 2 | 3
  /** Quando riproporlo (ISO). Vuoto se il ripasso è finito. */
  dueAt: string
  lastReviewedAt?: string
  createdAt: string
  updatedAt: string
}

/**
 * Scheda conversazione per il ministero: domande frequenti, versetti
 * collegati (solo riferimenti, con link di ricerca su jw.org) e
 * appunti per la visita. Tutto scritto da Andrea, tutto locale.
 */
export interface MinistryConversationCard {
  id: string
  title: string
  /** Punti principali da ricordare, uno per riga. Facoltativo (schede vecchie). */
  points?: string
  /** Domande frequenti, una per riga. */
  questions: string
  /** Riferimenti biblici, uno per riga (es. «Matteo 6:9, 10»). */
  verses: string
  /** Appunti per la visita: cosa dire, cosa portare, cosa ricordare. */
  visitNotes: string
  /** Articolo/video jw.org da cui nasce la scheda, se creata da link o ricerca. */
  sourceTitle?: string
  /** Link sorgente su jw.org, mostrato come «Apri su jw.org». */
  sourceUrl?: string
  /** Anteprima breve attribuita a jw.org (mai il testo integrale). */
  sourceSnippet?: string
  sourceDocid?: string
  /** Chiave interna del video, se la sorgente è un video (non mostrata). */
  sourceLank?: string
  /** True se punti/domande/Scritture sono stati preparati con l'AI da titolo e anteprima. */
  preparedWithAi?: boolean
  createdAt: string
  updatedAt: string
}

export interface StudyPathStep {
  id: string
  title: string
  goal: string
  materialTitle: string
  /** Solo link/ricerca jw.org: nessun contenuto copiato. */
  materialUrl: string
  done: boolean
  doneAt?: string
}

export interface StudyPath {
  id: string
  title: string
  theme: string
  topicId: string | null
  weeks: number
  steps: StudyPathStep[]
  finalReflection: string
  completedAt?: string
  createdAt: string
  updatedAt: string
}

export interface DiscourseTrialSection {
  sectionId: string
  title: string
  targetSeconds: number
  seconds: number
  words: number
}

export interface DiscourseTrial {
  id: string
  discourseId: string
  discourseTitle: string
  sections: DiscourseTrialSection[]
  totalSeconds: number
  targetSeconds: number
  words: number
  wordsPerMinute: number
  pauses: Array<{ atSecond: number; seconds: number }>
  feedback: string[]
  createdAt: string
  updatedAt: string
}

export type MinistryAssistKind = 'riassunto' | 'schema' | 'spunto' | 'scritture' | 'presentazione'

export interface MinistryAssistNote {
  id: string
  title: string
  kind: MinistryAssistKind
  topic: string
  content: string
  resources: StudyResource[]
  sourceTitle?: string
  sourceUrl?: string
  createdAt: string
  updatedAt?: string
}

export interface FeatureFlags {
  home: boolean
  argomenti: boolean
  sessione: boolean
  studio: boolean
  diario: boolean
  pdfJwpub: boolean
  videoStudio: boolean
  salvati: boolean
  lettureBibbia: boolean
  ministero: boolean
  discorso: boolean
  decisioni: boolean
  obiettiviDecisioni: boolean
  assistente: boolean
  impostazioni: boolean
  recentJwFeed: boolean
  schedule: boolean
}

export interface StudySessionDraft {
  mode?: 'rapida' | 'completa'
  topicId: string | null
  step: number
  prayer: string
  goal: string
  resourceTitle: string
  resourceUrl: string
  resourceLank?: string
  resourceDocid?: string
  highlight: string
  keyVerse: string
  reflection: string
  question: string
  answer: string
  practice: string
  gratitude: string
  startedAt: string
  minutesSpent: number
}

export interface StudySessionLog {
  id: string
  topicId: string | null
  topicTitle: string
  completedAt: string
  updatedAt?: string
  goal: string
  highlight: string
  keyVerse: string
  practice: string
  gratitude: string
  minutesSpent: number
  prayer?: string
  reflection?: string
  question?: string
  answer?: string
  resourceTitle?: string
  resourceUrl?: string
}

export interface ScheduledStudy {
  id: string
  title: string
  topicId: string | null
  topicTitle: string
  startsAt: string
  durationMinutes: number
  reminderMinutes: number
  notes: string
  createdAt: string
  updatedAt?: string
}

export interface ThemeConfig {
  /** Tema scelto: Chiaro, Caldo, Scuro o Automatico (segue il telefono). Assente nei vecchi dati. */
  preset?: 'chiaro' | 'caldo' | 'scuro' | 'automatico'
  primary: string
  secondary: string
  accent: string
  background: string
  surface: string
  text: string
  muted: string
  radius: number
  fontDisplay: string
  fontBody: string
  density: 'comoda' | 'media' | 'compatta'
  /** Grandezza del testo: normale, grande o molto grande. */
  textScale?: 'normale' | 'grande' | 'molto-grande'
  /** Lettura serale: automatica la sera, mai, o sempre. */
  eveningMode?: 'automatico' | 'mai' | 'sempre'
  heroStyle: 'pieno' | 'morbido'
}

export interface ICloudSettings {
  enabled: boolean
  containerId: string
  apiToken: string
  environment: 'development' | 'production'
}

/** Sync cloud tra dispositivi (chiave JWS-…), gestita dal server. */
export interface CloudSyncSettings {
  enabled: boolean
  consent?: boolean
  syncKey: string
  /**
   * Attivazione chiesta ma non ancora riuscita (es. senza rete):
   * la sincronizzazione NON è attiva finché il server non risponde.
   */
  pending?: boolean
  /** Prima sincronizzazione riuscita e verificata col server. */
  verifiedAt?: string
}

/**
 * Motore AI gratuito (catena automatica):
 * - free: prova Gemini → Groq → OpenRouter → Pollinations
 * - gemini: preferisci Gemini, poi gli altri se fallback attivo
 */
export type AiProviderPref = 'free' | 'gemini'

export type GeminiModelPref = 'gemini-3.1-flash-lite' | 'gemini-2.0-flash' | 'gemini-2.0-flash-lite' | 'gemini-2.5-flash'

/** Impostazioni AI (solo motori con piani free). */
export interface AiSettings {
  provider?: AiProviderPref
  /** Chiave gratuita Google AI Studio (Gemini). */
  geminiApiKey?: string
  /** Chiavi Gemini aggiuntive (rotazione quando una va in limite 429). */
  geminiApiKeys?: string[]
  /** Modello Gemini. Default: gemini-3.1-flash-lite. */
  geminiModel?: GeminiModelPref
  /** Chiave Groq free (testo + Whisper trascrizione). */
  groqApiKey?: string
  groqApiKeys?: string[]
  /** Chiave OpenRouter (modelli :free). */
  openRouterApiKey?: string
  openRouterApiKeys?: string[]
  /**
   * Se true, le chiavi AI viaggiano con Sync cloud / iCloud
   * (stesso account/chiave JWS su telefono, iPad, ecc.). Default: false.
   */
  syncAcrossDevices?: boolean
}

export type NarrationVoicePref =
  | 'isabella'
  | 'elsa'
  | 'diego'
  | 'giuseppe'
  | 'jenny'
  | 'aria'

export type NarrationEnginePref = 'neural' | 'device'

export interface AppSettings {
  /**
   * @deprecated Vecchia preferenza di visualizzazione: resta solo per
   * compatibilità con backup e sincronizzazioni vecchie. Viene ignorata:
   * l'app ha una sola modalità e nessuna funzione è nascosta.
   */
  displayMode?: 'semplice' | 'completa'
  /** Guida di benvenuto già vista o saltata: non si mostra più da sola. */
  welcomeGuideDone?: boolean
  language: 'I' | 'E'
  theme: ThemeConfig
  features: FeatureFlags
  navOrder: AppView[]
  brandName: string
  tagline: string
  studyMethodNotes: string
  /** Voce narrativa neurale (cloud). Default: isabella. */
  narrationVoice?: NarrationVoicePref
  /** neural = voce narrativa cloud; device = solo offline/dispositivo. */
  narrationEngine?: NarrationEnginePref
  /** Sync database privato iCloud (CloudKit) — opzionale avanzato. */
  iCloud?: ICloudSettings
  /** Sync cloud automatica tra dispositivi. */
  cloudSync?: CloudSyncSettings
  /** Motore AI gratuito (Gemini / Pollinations). */
  ai?: AiSettings
  /** @deprecated migrato in `ai` — tenuto solo per backup vecchi. */
  openAi?: AiSettings & { apiKey?: string; model?: string }
}
