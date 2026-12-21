import { repairBiblePlanTitle } from '../lib/biblePlanTitle'
import { trackSyncChanges } from '../lib/icloud/merge'
import type { SyncMetadata } from '../lib/icloud/types'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { appStorage } from '../lib/appStorage'
import {
  DEFAULT_PRACTICE_IDEAS,
  DEFAULT_REFLECTION_PROMPTS,
  buildDecisionConclusion,
} from '../lib/studyMethod'
import { uid } from '../lib/id'
import { normalizeMinistryCards } from '../lib/ministryCards'
import { normalizeReviewProgress } from '../lib/review'
import { normalizeStudyPaths } from '../lib/studyPaths'
import { normalizeDiscourseTrials } from '../lib/discourseTrials'
import {
  normalizeTrash,
  pruneTrash,
  trashBibleReadingPlan,
  trashDecision,
  trashDiscourse,
  trashMinistryCard,
  trashSavedResource,
  trashSessionLog,
  trashStudyPath,
  trashTopic,
  type TrashItem,
} from '../lib/trash'
import { defaultSections, joinSections } from '../lib/discourseStructure'
import { decideSessionStart, pendingSessionStart, type PendingSessionStart } from '../lib/sessionStart'
import { keyVerseFromResources, mergeSessionIntoTopic } from '../lib/sessionComplete'
import { normalizeNotebookTab, type NotebookTab } from '../lib/simpleFlows'
import type { SearchLanding } from '../lib/searchLanding'
import { isSectionHeading, normalizeJwItalian } from '../lib/jwItalianTerms'
import {
  cleanGuideItem,
  cleanSavedGuideLinesPreservingEmpty,
  isGuideHeadingFragment,
  stripGuideMarkdown,
} from '../lib/guideText'
import type {
  AiMessage,
  AppSettings,
  AppView,
  BibleReadingPlan,
  DecisionItem,
  DiscourseKind,
  DiscourseNote,
  DiscourseTrial,
  MinistryAssistNote,
  MinistryConversationCard,
  ReviewProgress,
  SavedResource,
  SavedSearch,
  SavedVideoTranscript,
  ScheduledStudy,
  StudyResource,
  StudySessionDraft,
  StudySessionLog,
  StudyPath,
  StudyTopic,
  ThemeConfig,
} from '../types'

const defaultTheme: ThemeConfig = {
  preset: 'chiaro',
  primary: '#14524B',
  secondary: '#17685B',
  accent: '#14524B',
  background: '#F7F4ED',
  surface: '#FFFFFF',
  text: '#1E2A26',
  muted: '#4A5D55',
  radius: 18,
  fontDisplay: '"Fraunces", Georgia, serif',
  fontBody: '"Manrope", "Segoe UI", sans-serif',
  density: 'media',
  textScale: 'normale',
  eveningMode: 'automatico',
  heroStyle: 'pieno',
}

const defaultSettings: AppSettings = {
  welcomeGuideDone: false,
  language: 'I',
  theme: defaultTheme,
  features: {
    home: true,
    argomenti: true,
    sessione: true,
    studio: true,
    diario: true,
    pdfJwpub: true,
    videoStudio: true,
    salvati: true,
    lettureBibbia: true,
    ministero: true,
    discorso: true,
    decisioni: true,
    obiettiviDecisioni: true,
    assistente: true,
    impostazioni: true,
    recentJwFeed: true,
    schedule: true,
  },
  navOrder: [
    'home',
    'sessione',
    'argomenti',
    'studio',
    'diario',
    'pdfJwpub',
    'videoStudio',
    'salvati',
    'lettureBibbia',
    'ministero',
    'discorso',
    'decisioni',
    'obiettiviDecisioni',
    'assistente',
    'impostazioni',
  ],
  narrationVoice: 'isabella',
  narrationEngine: 'neural',
  brandName: 'JW Studio',
  tagline: 'Studia con cuore, un passo alla volta, con l’aiuto di jw.org',
  studyMethodNotes:
    'Metodo ispirato ai consigli di articoli e video recenti su jw.org: preghiera, obiettivo, materiale aggiornato, meditazione, domande e applicazione pratica.',
  iCloud: {
    enabled: false,
    containerId: String(import.meta.env?.VITE_CLOUDKIT_CONTAINER_ID || ''),
    apiToken: String(import.meta.env?.VITE_CLOUDKIT_API_TOKEN || ''),
    environment:
      import.meta.env?.VITE_CLOUDKIT_ENVIRONMENT === 'production'
        ? 'production'
        : 'development',
  },
  cloudSync: {
    enabled: false,
    syncKey: '',
  },
  ai: {
    provider: 'free',
    geminiApiKey: '',
    geminiApiKeys: [],
    geminiModel: 'gemini-3.1-flash-lite',
    groqApiKey: '',
    groqApiKeys: [],
    openRouterApiKey: '',
    openRouterApiKeys: [],
  },
}

function emptyDraft(topicId: string | null = null): StudySessionDraft {
  return {
    topicId,
    step: 0,
    prayer: '',
    goal: '',
    resourceTitle: '',
    resourceUrl: '',
    highlight: '',
    keyVerse: '',
    reflection: '',
    question: 'Cosa mi insegna questo su Geova?',
    answer: '',
    practice: '',
    gratitude: '',
    startedAt: new Date().toISOString(),
    minutesSpent: 0,
  }
}

function seededDraft(
  id: string | null,
  mode: StudySessionDraft['mode'],
  topics: StudyTopic[],
): StudySessionDraft {
  const topic = topics.find((t) => t.id === id)
  const draft = { ...emptyDraft(id), mode }
  if (topic) {
    draft.goal = topic.objectives[0] || ''
    draft.question = topic.questions[0]?.question || draft.question
    draft.practice = topic.practices.find((p) => !p.tried)?.action || ''
    if (topic.resources[0]) {
      draft.resourceTitle = topic.resources[0].title
      draft.resourceUrl = topic.resources[0].url
      draft.resourceLank = topic.resources[0].lank
      draft.resourceDocid = topic.resources[0].docid
    }
    // Se il materiale offre una Scrittura, la sessione (anche rapida)
    // la propone già come Scrittura chiave, modificabile.
    draft.keyVerse = keyVerseFromResources(topic.resources)
  }
  return draft
}

interface AppState {
  syncMetadata?: SyncMetadata
  view: AppView
  settings: AppSettings
  topics: StudyTopic[]
  decisions: DecisionItem[]
  activeTopicId: string | null
  activeDecisionId: string | null
  aiMessages: AiMessage[]
  sessionDraft: StudySessionDraft | null
  /** Scelta in attesa: bozza su un altro argomento (non salvata). */
  pendingSessionStart: PendingSessionStart | null
  resolvePendingSessionStart: (choice: 'riprendi' | 'ricomincia' | 'annulla') => void
  /** Atterraggio dell'ultimo risultato di ricerca globale (non salvato). */
  searchLanding: SearchLanding | null
  setSearchLanding: (landing: SearchLanding | null) => void
  bibleReadingTarget: { id: string; request: string } | null
  openBibleReadingPlan: (id: string) => void
  /** Percorso e scheda Letture ricordati riaprendo l'app o la sezione. */
  readingResume: {
    planId: string | null
    tab: 'lettura' | 'catalogo' | 'ricerca' | 'piano'
    /** Capitolo dove eri rimasto in ogni percorso (anche in rilettura). */
    chapterByPlan: Record<string, number>
  }
  setReadingResume: (patch: Partial<AppState['readingResume']>) => void
  notebookArchiveTarget: string | null
  /** Scheda del Quaderno ricordata per ogni argomento. */
  notebookTabsByTopic: Record<string, NotebookTab>
  setNotebookTab: (topicId: string, tab: NotebookTab) => void
  openNotebookTopic: (id: string, tab?: NotebookTab) => void
  sessionLogs: StudySessionLog[]
  schedules: ScheduledStudy[]
  savedResources: SavedResource[]
  savedSearches: SavedSearch[]
  bibleReadingPlans: BibleReadingPlan[]
  ministryNotes: MinistryAssistNote[]
  /** Schede conversazione per il ministero, scritte da Andrea. */
  ministryCards: MinistryConversationCard[]
  studyPaths: StudyPath[]
  discourseTrials: DiscourseTrial[]
  /** A che punto è il ripasso gentile di punti chiave e versetti. */
  reviewProgress: ReviewProgress[]
  discourseNotes: DiscourseNote[]
  activeDiscourseId: string | null
  /** Trascrizioni salvate in Video → studio. */
  savedVideoTranscripts: SavedVideoTranscript[]
  /** Sessione appena completata: «E adesso?» solo in questa apertura, mai salvata. */
  lastCompletedSessionId: string | null
  /** Cestino: elementi eliminati, ripristinabili per 30 giorni. */
  trash: TrashItem[]
  restoreTrashItem: (id: string) => void
  deleteTrashItemForever: (id: string) => void
  emptyTrash: () => void
  setView: (view: AppView) => void
  /** Guida di benvenuto richiamata da Impostazioni (non salvata). */
  welcomeGuideForced: boolean
  setWelcomeGuideForced: (forced: boolean) => void
  /** Prototipo nuovo aspetto aperto da Impostazioni (non salvato). */
  designPrototypeOpen: boolean
  setDesignPrototypeOpen: (open: boolean) => void
  clearLastCompletedSession: () => void
  updateSettings: (patch: Partial<AppSettings>) => void
  updateTheme: (patch: Partial<ThemeConfig>) => void
  resetTheme: () => void
  addTopic: (title: string, interest?: string) => string
  /** Crea un argomento senza aprire la sessione (utile da Decisioni). */
  createTopic: (title: string, interest?: string) => string
  updateTopic: (id: string, patch: Partial<StudyTopic>) => void
  removeTopic: (id: string) => void
  setActiveTopic: (id: string | null) => void
  addDecision: (title: string, scale?: DecisionItem['scale']) => string
  updateDecision: (id: string, patch: Partial<DecisionItem>) => void
  removeDecision: (id: string) => void
  setActiveDecision: (id: string | null) => void
  recomputeDecisionConclusion: (id: string) => void
  pushAiMessage: (message: AiMessage) => void
  clearAi: () => void
  startSession: (topicId?: string | null, mode?: StudySessionDraft['mode'], seedGoal?: string) => void
  updateSessionDraft: (patch: Partial<StudySessionDraft>) => void
  completeSession: () => StudySessionLog | null
  abandonSession: () => void
  updateSessionLog: (id: string, patch: Partial<StudySessionLog>) => void
  removeSessionLog: (id: string) => void
  /** Collega una sessione libera a un argomento esistente. */
  linkSessionToTopic: (sessionId: string, topicId: string) => void
  /** Archivia un argomento (studiato / chiuso). */
  archiveTopic: (id: string) => void
  /** Riapri un argomento archiviato per continuare. */
  reopenTopic: (id: string, status?: 'in_corso' | 'approfondire') => void
  addSchedule: (event: ScheduledStudy) => void
  updateSchedule: (id: string, patch: Partial<ScheduledStudy>) => void
  removeSchedule: (id: string) => void
  saveResource: (resource: StudyResource, sourceQuery?: string) => SavedResource | null
  setSavedResourceStudied: (id: string, studied: boolean) => void
  removeSavedResource: (id: string) => void
  removeSavedResources: (ids: string[]) => void
  saveSearch: (query: string, note?: string, resultCount?: number) => SavedSearch | null
  removeSavedSearch: (id: string) => void
  pushBibleReadingPlan: (plan: BibleReadingPlan) => void
  updateBibleReadingPlan: (id: string, patch: Partial<BibleReadingPlan>) => void
  removeBibleReadingPlan: (id: string) => void
  pushMinistryNote: (note: MinistryAssistNote) => void
  updateMinistryNote: (id: string, patch: Partial<MinistryAssistNote>) => void
  removeMinistryNote: (id: string) => void
  addStudyPath: (path: StudyPath) => string
  updateStudyPath: (id: string, patch: Partial<StudyPath>) => void
  removeStudyPath: (id: string) => void
  addDiscourseTrial: (trial: DiscourseTrial) => string
  removeDiscourseTrial: (id: string) => void
  addMinistryCard: (card: MinistryConversationCard) => string
  updateMinistryCard: (id: string, patch: Partial<MinistryConversationCard>) => void
  removeMinistryCard: (id: string) => void
  /** Salva l'esito di un ripasso («Lo ricordo» / «Da rivedere»). */
  saveReviewProgress: (progress: ReviewProgress) => void
  addDiscourseNote: (
    title?: string,
    opts?: {
      body?: string
      sourceMinistryNoteId?: string
      /** Sezione del nuovo discorso; senza indicazione è un mio discorso. */
      kind?: DiscourseKind
      speaker?: string
      talkDate?: string
    },
  ) => string
  updateDiscourseNote: (id: string, patch: Partial<DiscourseNote>) => void
  removeDiscourseNote: (id: string) => void
  setActiveDiscourse: (id: string | null) => void
  saveVideoTranscript: (
    entry: Omit<SavedVideoTranscript, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => SavedVideoTranscript
  updateVideoTranscript: (id: string, patch: Partial<SavedVideoTranscript>) => void
  removeVideoTranscript: (id: string) => void
}

function resourceKey(r: { url: string; lank?: string; docid?: string }) {
  return `${r.url}|${r.lank || ''}|${r.docid || ''}`
}

/**
 * Allinea testi salvati alla terminologia jw.org (es. Corinti, ministero) e
 * ripulisce le guide già salvate dai difetti del vecchio parser: frammenti
 * di intestazione («di studio»), markdown ** visibile e continuazioni
 * spezzate in voci separate. Deterministico e conservativo: le risposte e
 * gli appunti dell'utente non vengono mai cancellati; una voce con risposta
 * resta anche se il suo titolo era un frammento.
 */
export function normalizeTopicTerms(topic: StudyTopic): StudyTopic {
  // Niente perdite silenziose: le righe vuote restano (si tolgono solo con
  // «Elimina») e una frase che inizia con «Obiettivi…» è un appunto vero,
  // non un'intestazione. Spariscono solo i frammenti di intestazione
  // esatti delle vecchie guide AI.
  const cleanedObjectives = cleanSavedGuideLinesPreservingEmpty(
    (topic.objectives || []).map((objective) => normalizeJwItalian(objective || '')),
  )
  const objectivePairs = cleanedObjectives.lines
    .map((line, i) => ({ line, sources: cleanedObjectives.sources[i] }))
    .filter(({ line }) => !isSectionHeading(line))
  const objectives = objectivePairs.map(({ line }) => line)
  const objectivesDone = Array.isArray(topic.objectivesDone)
    ? objectivePairs.map(({ sources }) =>
        sources.every((i) => topic.objectivesDone?.[i] === true),
      )
    : topic.objectivesDone
  return {
    ...topic,
    title: normalizeJwItalian(topic.title || ''),
    interest: stripGuideMarkdown(normalizeJwItalian(topic.interest || '')),
    objectives,
    objectivesDone,
    reflections: (topic.reflections || [])
      .map((r) => ({
        ...r,
        prompt: cleanGuideItem(normalizeJwItalian(r.prompt || '')),
        response: normalizeJwItalian(r.response || ''),
      }))
      .filter((r) => r.response.trim() || !isGuideHeadingFragment(r.prompt)),
    questions: (topic.questions || [])
      .map((q) => ({
        ...q,
        question: cleanGuideItem(normalizeJwItalian(q.question || '')),
        answer: normalizeJwItalian(q.answer || ''),
      }))
      .filter((q) => q.answer.trim() || !isGuideHeadingFragment(q.question)),
    practices: (topic.practices || [])
      .map((p) => ({
        ...p,
        action: cleanGuideItem(normalizeJwItalian(p.action || '')),
        outcome: normalizeJwItalian(p.outcome || ''),
      }))
      .filter(
        (p) => p.outcome.trim() || p.tried || !isGuideHeadingFragment(p.action),
      ),
    resources: Array.isArray(topic.resources) ? topic.resources : [],
    transcript: topic.transcript ? normalizeJwItalian(topic.transcript) : topic.transcript,
  }
}

export function normalizeDecisionTerms(decision: DecisionItem): DecisionItem {
  return {
    ...decision,
    title: normalizeJwItalian(decision.title || ''),
    context: normalizeJwItalian(decision.context || ''),
    conclusion: normalizeJwItalian(decision.conclusion || ''),
    prayerNotes: normalizeJwItalian(decision.prayerNotes || ''),
    chosenDecision: normalizeJwItalian(decision.chosenDecision || ''),
    honestMotivations: normalizeJwItalian(decision.honestMotivations || ''),
    conclusionsSummary: decision.conclusionsSummary
      ? normalizeJwItalian(decision.conclusionsSummary)
      : decision.conclusionsSummary,
    nextStepsPlan: decision.nextStepsPlan
      ? normalizeJwItalian(decision.nextStepsPlan)
      : decision.nextStepsPlan,
    goals: Array.isArray(decision.goals)
      ? decision.goals.map((g) => ({
          ...g,
          title: normalizeJwItalian(g.title || ''),
          notes: g.notes ? normalizeJwItalian(g.notes) : g.notes,
          dueDate: g.dueDate || undefined,
        }))
      : [],
    aiElaboration: decision.aiElaboration
      ? normalizeJwItalian(decision.aiElaboration)
      : decision.aiElaboration,
    lucidityAnalysis: decision.lucidityAnalysis
      ? normalizeJwItalian(decision.lucidityAnalysis)
      : decision.lucidityAnalysis,
    pros: (decision.pros || []).map((p) => normalizeJwItalian(p || '')),
    cons: (decision.cons || []).map((c) => normalizeJwItalian(c || '')),
    priorities: (decision.priorities || []).map((p) => ({
      ...p,
      label: normalizeJwItalian(p.label || ''),
      note: normalizeJwItalian(p.note || ''),
    })),
    relatedResources: Array.isArray(decision.relatedResources)
      ? decision.relatedResources
      : [],
    linkedTopicIds: Array.isArray(decision.linkedTopicIds) ? decision.linkedTopicIds : [],
  }
}

/** Impostazioni sempre raggiungibili + campi nuovi preservati. */
export function mergeAppSettings(
  base: AppSettings,
  incoming?: Partial<AppSettings> | null,
): AppSettings {
  if (!incoming) return base
  return {
    ...base,
    ...incoming,
    // displayMode (vecchia preferenza) passa dallo spread qui sopra e
    // resta ignorata: una sola modalità, nessuna funzione nascosta.
    welcomeGuideDone: incoming.welcomeGuideDone ?? base.welcomeGuideDone ?? false,
    features: {
      ...base.features,
      ...(incoming.features || {}),
      impostazioni: true,
    },
    theme: {
      ...base.theme,
      ...(incoming.theme || {}),
    },
    // Segreti: un valore vuoto in arrivo (per esempio da una copia di
    // sicurezza, che non contiene chiavi né token) non cancella mai
    // la chiave già presente su questo dispositivo.
    cloudSync: incoming.cloudSync
      ? {
          ...base.cloudSync,
          ...incoming.cloudSync,
          syncKey: incoming.cloudSync.syncKey || base.cloudSync?.syncKey || '',
        }
      : base.cloudSync,
    iCloud: incoming.iCloud
      ? {
          ...base.iCloud,
          ...incoming.iCloud,
          apiToken: incoming.iCloud.apiToken || base.iCloud?.apiToken || '',
        }
      : base.iCloud,
    ai: (() => {
      const fromNew = incoming.ai
      const fromLegacy = incoming.openAi
      const baseAi = base.ai || {
        provider: 'free' as const,
        geminiApiKey: '',
        geminiApiKeys: [] as string[],
        geminiModel: 'gemini-3.1-flash-lite' as const,
        groqApiKey: '',
        groqApiKeys: [] as string[],
        openRouterApiKey: '',
        openRouterApiKeys: [] as string[],
      }
      const providerRaw = fromNew?.provider || fromLegacy?.provider || baseAi.provider || 'free'
      const list = (value: unknown, fallback: string[] = []) => {
        if (!Array.isArray(value)) return fallback
        const cleaned = value.map((k) => String(k || '').trim()).filter(Boolean)
        // Lista vuota in arrivo (copia senza segreti): tieni le chiavi
        // già presenti invece di cancellarle in silenzio.
        return cleaned.length ? cleaned : fallback
      }
      return {
        provider: (providerRaw === 'gemini' ? 'gemini' : 'free') as 'free' | 'gemini',
        geminiApiKey:
          (fromNew?.geminiApiKey || '').trim() ||
          (fromLegacy?.geminiApiKey || '').trim() ||
          baseAi.geminiApiKey ||
          '',
        geminiApiKeys: list(fromNew?.geminiApiKeys, baseAi.geminiApiKeys || []),
        geminiModel:
          fromNew?.geminiModel ||
          fromLegacy?.geminiModel ||
          baseAi.geminiModel ||
          'gemini-3.1-flash-lite',
        groqApiKey: (fromNew?.groqApiKey || '').trim() || baseAi.groqApiKey || '',
        groqApiKeys: list(fromNew?.groqApiKeys, baseAi.groqApiKeys || []),
        openRouterApiKey:
          (fromNew?.openRouterApiKey || '').trim() || baseAi.openRouterApiKey || '',
        openRouterApiKeys: list(fromNew?.openRouterApiKeys, baseAi.openRouterApiKeys || []),
        syncAcrossDevices:
          typeof fromNew?.syncAcrossDevices === 'boolean'
            ? fromNew.syncAcrossDevices
            : baseAi.syncAcrossDevices === true,
      }
    })(),
    navOrder: Array.isArray(incoming.navOrder) && incoming.navOrder.length
      ? incoming.navOrder
      : base.navOrder,
  }
}

function seedTopic(title: string, interest = ''): StudyTopic {
  const now = new Date().toISOString()
  return {
    id: uid('topic'),
    title,
    interest,
    status: 'da_iniziare',
    createdAt: now,
    updatedAt: now,
    objectives: ['Capire meglio cosa insegna la Bibbia su questo tema'],
    reflections: DEFAULT_REFLECTION_PROMPTS.map((prompt) => ({
      id: uid('ref'),
      prompt,
      response: '',
    })),
    questions: [
      {
        id: uid('q'),
        question: 'Cosa posso imparare su Geova da questo argomento?',
        answer: '',
      },
      {
        id: uid('q'),
        question: 'Quale cambiamento concreto posso fare questa settimana?',
        answer: '',
      },
    ],
    practices: DEFAULT_PRACTICE_IDEAS.slice(0, 3).map((action) => ({
      id: uid('prac'),
      action,
      tried: false,
      outcome: '',
    })),
    resources: [],
    schedule: {
      days: ['lun', 'mer', 'ven'],
      minutesPerSession: 25,
      notes: '',
    },
  }
}

type AppWrite = (patch: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => void

function trackWrites(initialize: (set: AppWrite, get: () => AppState) => AppState) {
  return (write: AppWrite, get: () => AppState) => initialize((patch) =>
    write((state) => {
      const changes = typeof patch === 'function' ? patch(state) : patch
      const syncMetadata = trackSyncChanges(state, changes)
      return syncMetadata === state.syncMetadata ? changes : { ...changes, syncMetadata }
    }),
    get,
  )
}

export const useAppStore = create<AppState>()(
  persist(
    trackWrites((set, get) => ({
      view: 'home',
      settings: defaultSettings,
      topics: [],
      decisions: [],
      activeTopicId: null,
      activeDecisionId: null,
      aiMessages: [],
      sessionDraft: null,
      pendingSessionStart: null,
      searchLanding: null,
      setSearchLanding: (landing) => set({ searchLanding: landing }),
      resolvePendingSessionStart: (choice) => {
        const pending = get().pendingSessionStart
        if (!pending) return
        if (choice === 'annulla') {
          // Niente si tocca: bozza e schermata restano come sono.
          set({ pendingSessionStart: null })
          return
        }
        if (choice === 'riprendi') {
          set({ pendingSessionStart: null, view: 'sessione' })
          return
        }
        // Ricomincia: solo ora, dopo la scelta, la bozza viene sostituita.
        // Argomento, Quaderno e Diario non si toccano.
        const id = pending.requestedTopicId
        const draft = seededDraft(id, pending.mode || 'completa', get().topics)
        if (pending.seedGoal) draft.goal = pending.seedGoal
        set({
          pendingSessionStart: null,
          sessionDraft: draft,
          activeTopicId: id,
          view: 'sessione',
          lastCompletedSessionId: null,
        })
      },
      bibleReadingTarget: null,
      readingResume: { planId: null, tab: 'lettura', chapterByPlan: {} },
      setReadingResume: (patch) =>
        set((s) => ({ readingResume: { ...s.readingResume, ...patch } })),
      notebookArchiveTarget: null,
      notebookTabsByTopic: {},
      setNotebookTab: (topicId, tab) =>
        set((s) => ({
          notebookTabsByTopic: { ...s.notebookTabsByTopic, [topicId]: normalizeNotebookTab(tab) },
        })),
      openNotebookTopic: (id, tab) => {
        const topic = get().topics.find((item) => item.id === id)
        if (!topic) return
        // Atterraggio preciso: «pratica» apre la scheda Pratiche di
        // quell'argomento, e la scheda resta ricordata per lui.
        if (tab) get().setNotebookTab(id, tab)
        if (topic.status === 'completato') set({ view: 'studio', notebookArchiveTarget: id })
        else get().setActiveTopic(id)
      },
      openBibleReadingPlan: (id) =>
        set((s) => ({
          view: 'lettureBibbia',
          bibleReadingTarget: { id, request: uid('reading') },
          readingResume: { ...s.readingResume, planId: id, tab: 'lettura' },
        })),
      sessionLogs: [],
      schedules: [],
      savedResources: [],
      savedSearches: [],
      bibleReadingPlans: [],
      ministryNotes: [],
      ministryCards: [],
      studyPaths: [],
      discourseTrials: [],
      reviewProgress: [],
      discourseNotes: [],
      activeDiscourseId: null,
      savedVideoTranscripts: [],
      lastCompletedSessionId: null,
      trash: [],
      setView: (view) => set({ view }),
      welcomeGuideForced: false,
      setWelcomeGuideForced: (forced) => set({ welcomeGuideForced: forced }),
      designPrototypeOpen: false,
      setDesignPrototypeOpen: (open) => set({ designPrototypeOpen: open }),
      clearLastCompletedSession: () => set({ lastCompletedSessionId: null }),
      updateSettings: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),
      updateTheme: (patch) =>
        set((s) => ({
          settings: { ...s.settings, theme: { ...s.settings.theme, ...patch } },
        })),
      resetTheme: () =>
        set((s) => ({ settings: { ...s.settings, theme: defaultTheme } })),
      addTopic: (title, interest = '') => {
        // Crea e apre il Quaderno — non avvia una sessione fantasma.
        // Per studiare subito usare startSession(id) dopo createTopic/addTopic.
        const topic = seedTopic(title.trim(), interest.trim())
        set((s) => ({
          topics: [topic, ...s.topics],
          activeTopicId: topic.id,
          view: 'studio',
        }))
        return topic.id
      },
      createTopic: (title, interest = '') => {
        const topic = seedTopic(title.trim(), interest.trim())
        set((s) => ({
          topics: [topic, ...s.topics],
        }))
        return topic.id
      },
      updateTopic: (id, patch) =>
        set((s) => ({
          topics: s.topics.map((t) => {
            if (t.id !== id) return t
            const merged = { ...t, ...patch, updatedAt: new Date().toISOString() }
            // La casella «raggiunto» segue l'obiettivo: se gli obiettivi
            // cambiano senza dire quali sono raggiunti, resta raggiunto
            // solo quello uguale nella stessa posizione.
            if (patch.objectives && !patch.objectivesDone) {
              merged.objectivesDone = patch.objectives.map(
                (objective, i) =>
                  objective === t.objectives?.[i] && t.objectivesDone?.[i] === true,
              )
            }
            // Salvataggio dal Quaderno: il testo resta parola per parola,
            // come l'hai scritto. La pulizia delle guide AI avviene solo
            // sulle risposte AI (parseStudyStructure) e, in modo
            // conservativo, sulle guide già salvate alla riapertura
            // (normalizeTopicTerms): mai sugli appunti scritti a mano.
            // Così un obiettivo che inizia con «Obiettivi…» resta, e
            // svuotare un campo lascia la riga vuota invece di eliminarla
            // in silenzio (per toglierla c'è «Elimina», con Annulla).
            return {
              ...merged,
              objectives: Array.isArray(merged.objectives) ? merged.objectives : [],
              reflections: Array.isArray(merged.reflections) ? merged.reflections : [],
              questions: Array.isArray(merged.questions) ? merged.questions : [],
              practices: Array.isArray(merged.practices) ? merged.practices : [],
              resources: Array.isArray(merged.resources) ? merged.resources : [],
            }
          }),
        })),
      removeTopic: (id) =>
        set((s) => {
          const topic = s.topics.find((t) => t.id === id)
          const removedSchedules = s.schedules.filter((ev) => ev.topicId === id)
          const linkedDecisionIds = s.decisions
            .filter((d) => (d.linkedTopicIds || []).includes(id))
            .map((d) => d.id)
          return {
            topics: s.topics.filter((t) => t.id !== id),
            activeTopicId: s.activeTopicId === id ? null : s.activeTopicId,
            schedules: s.schedules.filter((ev) => ev.topicId !== id),
            decisions: s.decisions.map((d) => ({
              ...d,
              linkedTopicIds: (d.linkedTopicIds || []).filter((tid) => tid !== id),
            })),
            trash: topic
              ? [trashTopic(topic, removedSchedules, linkedDecisionIds), ...pruneTrash(s.trash)]
              : s.trash,
          }
        }),
      setActiveTopic: (id) => set({ activeTopicId: id, view: id ? 'studio' : get().view }),
      addDecision: (title, scale = 'piccola') => {
        const now = new Date().toISOString()
        const decision: DecisionItem = {
          id: uid('dec'),
          title: title.trim(),
          context: '',
          scale,
          priorities: [
            { id: uid('pri'), label: 'Rapporto con Geova', weight: 10, note: '' },
            { id: uid('pri'), label: 'Pace di coscienza', weight: 8, note: '' },
            { id: uid('pri'), label: 'Effetti sulla famiglia/congregazione', weight: 7, note: '' },
          ],
          pros: [''],
          cons: [''],
          linkedTopicIds: [],
          relatedResources: [],
          conclusion: '',
          prayerNotes: '',
          chosenDecision: '',
          honestMotivations: '',
          conclusionsSummary: '',
          nextStepsPlan: '',
          goals: [],
          aiElaboration: '',
          lucidityAnalysis: '',
          status: 'aperta',
          createdAt: now,
          updatedAt: now,
        }
        set((s) => ({
          decisions: [decision, ...s.decisions],
          activeDecisionId: decision.id,
          view: 'decisioni',
        }))
        return decision.id
      },
      updateDecision: (id, patch) =>
        set((s) => ({
          decisions: s.decisions.map((d) => {
            if (d.id !== id) return d
            return normalizeDecisionTerms({
              ...d,
              ...patch,
              linkedTopicIds: patch.linkedTopicIds ?? d.linkedTopicIds ?? [],
              updatedAt: new Date().toISOString(),
            })
          }),
        })),
      removeDecision: (id) =>
        set((s) => {
          const decision = s.decisions.find((d) => d.id === id)
          return {
            decisions: s.decisions.filter((d) => d.id !== id),
            activeDecisionId: s.activeDecisionId === id ? null : s.activeDecisionId,
            trash: decision ? [trashDecision(decision), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      setActiveDecision: (id) => set({ activeDecisionId: id }),
      recomputeDecisionConclusion: (id) => {
        const decision = get().decisions.find((d) => d.id === id)
        if (!decision) return
        const conclusion = buildDecisionConclusion({
          title: decision.title,
          priorities: decision.priorities,
          pros: decision.pros,
          cons: decision.cons,
          prayerNotes: decision.prayerNotes,
        })
        get().updateDecision(id, { conclusion, status: 'in_valutazione' })
      },
      pushAiMessage: (message) =>
        set((s) => ({ aiMessages: [...s.aiMessages, message] })),
      clearAi: () => set({ aiMessages: [] }),
      startSession: (topicId, mode = 'completa', seedGoal) => {
        const draft = get().sessionDraft
        const decision = decideSessionStart({
          hasDraft: Boolean(draft),
          draftTopicId: draft?.topicId ?? null,
          requestedTopicId: topicId,
        })
        if (decision === 'riprendi') {
          // Stessa bozza, stesso argomento: si riprende subito. Se la
          // richiesta porta un obiettivo preciso (tappa del percorso),
          // la bozza lo mostra, senza perdere gli altri appunti.
          set({
            view: 'sessione',
            ...(seedGoal && draft
              ? { sessionDraft: { ...draft, goal: seedGoal } }
              : {}),
          })
          return
        }
        if (decision === 'chiedi' && draft) {
          // Bozza su un altro argomento: si chiede, senza aprire in
          // silenzio la bozza vecchia e senza sostituirla.
          set({
            pendingSessionStart: pendingSessionStart({
              draftTopicId: draft.topicId ?? null,
              requestedTopicId: topicId ?? null,
              mode,
              seedGoal,
              topics: get().topics,
            }),
          })
          return
        }
        const id = topicId === undefined ? get().activeTopicId : topicId
        const nextDraft = seededDraft(id, mode, get().topics)
        if (seedGoal) nextDraft.goal = seedGoal
        set({
          sessionDraft: nextDraft,
          activeTopicId: id,
          view: 'sessione',
          lastCompletedSessionId: null,
        })
      },
      updateSessionDraft: (patch) =>
        set((s) =>
          s.sessionDraft
            ? { sessionDraft: { ...s.sessionDraft, ...patch } }
            : s,
        ),
      completeSession: () => {
        const draft = get().sessionDraft
        if (!draft) return null
        const topic = get().topics.find((t) => t.id === draft.topicId)
        const started = new Date(draft.startedAt).getTime()
        const minutes = Math.max(
          draft.minutesSpent,
          Math.round((Date.now() - started) / 60000) || 1,
        )
        const log: StudySessionLog = {
          id: uid('sess'),
          topicId: draft.topicId,
          topicTitle: topic?.title || draft.goal || 'Studio personale',
          completedAt: new Date().toISOString(),
          goal: draft.goal,
          highlight: draft.highlight || draft.reflection,
          keyVerse: draft.keyVerse,
          practice: draft.practice,
          gratitude: draft.gratitude,
          minutesSpent: minutes,
          prayer: draft.prayer,
          reflection: draft.reflection,
          question: draft.question,
          answer: draft.answer,
          resourceTitle: draft.resourceTitle,
          resourceUrl: draft.resourceUrl,
        }

        // Nel Quaderno entra solo ciò che è nuovo: obiettivo, domanda,
        // pratica e materiale presi dal Quaderno a inizio sessione non
        // rientrano come doppioni (completamento idempotente).
        if (topic) {
          const { patch } = mergeSessionIntoTopic(
            topic,
            draft,
            uid,
            get().settings.language,
          )
          get().updateTopic(topic.id, patch)
        }

        // Resta in Sessione così compare la schermata «completata» con le scelte successive
        set((s) => ({
          sessionLogs: [log, ...s.sessionLogs],
          sessionDraft: null,
          view: 'sessione',
          lastCompletedSessionId: log.id,
        }))
        return log
      },
      abandonSession: () => set({ sessionDraft: null, lastCompletedSessionId: null }),
      updateSessionLog: (id, patch) =>
        set((s) => ({
          sessionLogs: s.sessionLogs.map((log) =>
            log.id === id ? { ...log, ...patch, updatedAt: new Date().toISOString() } : log,
          ),
        })),
      removeSessionLog: (id) =>
        set((s) => {
          const log = s.sessionLogs.find((entry) => entry.id === id)
          return {
            sessionLogs: s.sessionLogs.filter((entry) => entry.id !== id),
            trash: log ? [trashSessionLog(log), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      linkSessionToTopic: (sessionId, topicId) => {
        const topic = get().topics.find((t) => t.id === topicId)
        const log = get().sessionLogs.find((l) => l.id === sessionId)
        if (!topic || !log) return
        get().updateSessionLog(sessionId, {
          topicId,
          topicTitle: topic.title,
        })
        if (topic.status === 'da_iniziare') {
          get().updateTopic(topicId, { status: 'in_corso' })
        }
      },
      archiveTopic: (id) => {
        get().updateTopic(id, { status: 'completato' })
      },
      reopenTopic: (id, status = 'in_corso') => {
        get().updateTopic(id, { status })
      },
      addSchedule: (event) => {
        // Programmare altri giorni = non archiviare: tieni l’argomento attivo
        if (event.topicId) {
          const topic = get().topics.find((t) => t.id === event.topicId)
          if (topic && (topic.status === 'completato' || topic.status === 'da_iniziare')) {
            get().updateTopic(event.topicId, { status: 'in_corso' })
          }
        }
        set((s) => ({
          schedules: [event, ...s.schedules].sort((a, b) =>
            a.startsAt.localeCompare(b.startsAt),
          ),
        }))
      },
      updateSchedule: (id, patch) =>
        set((s) => ({
          schedules: s.schedules
            .map((ev) => ev.id === id ? { ...ev, ...patch, updatedAt: new Date().toISOString() } : ev)
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        })),
      removeSchedule: (id) =>
        set((s) => ({ schedules: s.schedules.filter((x) => x.id !== id) })),
      saveResource: (resource, sourceQuery) => {
        const key = resourceKey(resource)
        const existing = get().savedResources.find((r) => resourceKey(r) === key)
        if (existing) return null
        const saved: SavedResource = {
          ...resource,
          id: resource.id || uid('saved'),
          savedAt: new Date().toISOString(),
          sourceQuery: sourceQuery?.trim() || undefined,
        }
        set((s) => ({
          savedResources: [saved, ...s.savedResources],
        }))
        return saved
      },
      removeSavedResource: (id) =>
        set((s) => {
          const resource = s.savedResources.find((r) => r.id === id)
          return {
            savedResources: s.savedResources.filter((r) => r.id !== id),
            trash: resource ? [trashSavedResource(resource), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      setSavedResourceStudied: (id, studied) =>
        set((s) => ({ savedResources: s.savedResources.map((r) => r.id === id ? { ...r, studied } : r) })),
      removeSavedResources: (ids) => {
        if (!ids.length) return
        const setIds = new Set(ids)
        set((s) => ({
          savedResources: s.savedResources.filter((r) => !setIds.has(r.id)),
          trash: [
            ...s.savedResources.filter((r) => setIds.has(r.id)).map((r) => trashSavedResource(r)),
            ...pruneTrash(s.trash),
          ],
        }))
      },
      saveSearch: (query, note, resultCount) => {
        const q = query.trim()
        if (!q) return null
        const dup = get().savedSearches.find(
          (s) => s.query.toLowerCase() === q.toLowerCase(),
        )
        if (dup) {
          const updated: SavedSearch = {
            ...dup,
            note: note?.trim() || dup.note,
            resultCount: resultCount ?? dup.resultCount,
            createdAt: new Date().toISOString(),
          }
          set((s) => ({
            savedSearches: [
              updated,
              ...s.savedSearches.filter((x) => x.id !== dup.id),
            ],
          }))
          return updated
        }
        const saved: SavedSearch = {
          id: uid('search'),
          query: q,
          createdAt: new Date().toISOString(),
          note: note?.trim() || undefined,
          resultCount,
        }
        set((s) => ({
          savedSearches: [saved, ...s.savedSearches],
        }))
        return saved
      },
      removeSavedSearch: (id) =>
        set((s) => ({ savedSearches: s.savedSearches.filter((x) => x.id !== id) })),
      pushBibleReadingPlan: (plan) =>
        set((s) => ({
          bibleReadingPlans: [plan, ...s.bibleReadingPlans],
        })),
      updateBibleReadingPlan: (id, patch) =>
        set((s) => ({
          bibleReadingPlans: s.bibleReadingPlans.map((p) =>
            p.id === id
              ? { ...p, ...patch, updatedAt: new Date().toISOString() }
              : p,
          ),
        })),
      removeBibleReadingPlan: (id) =>
        set((s) => {
          const plan = s.bibleReadingPlans.find((p) => p.id === id)
          return {
            bibleReadingPlans: s.bibleReadingPlans.filter((p) => p.id !== id),
            // Come sessioni e materiali: resta nel Cestino 30 giorni,
            // con riflessioni e progressi, e si può ripristinare.
            trash: plan
              ? [trashBibleReadingPlan(plan), ...pruneTrash(s.trash)]
              : s.trash,
          }
        }),
      pushMinistryNote: (note) =>
        set((s) => ({
          ministryNotes: [note, ...s.ministryNotes],
        })),
      updateMinistryNote: (id, patch) =>
        set((s) => ({
          ministryNotes: s.ministryNotes.map((n) =>
            n.id === id
              ? { ...n, ...patch, updatedAt: new Date().toISOString() }
              : n,
          ),
        })),
      removeMinistryNote: (id) =>
        set((s) => ({
          ministryNotes: s.ministryNotes.filter((n) => n.id !== id),
        })),
      addStudyPath: (path) => {
        const clean = normalizeStudyPaths([path])[0] || path
        set((s) => ({ studyPaths: [clean, ...s.studyPaths.filter((x) => x.id !== clean.id)] }))
        return clean.id
      },
      updateStudyPath: (id, patch) =>
        set((s) => ({
          studyPaths: normalizeStudyPaths(
            s.studyPaths.map((x) => x.id === id ? { ...x, ...patch, id: x.id, updatedAt: new Date().toISOString() } : x),
          ),
        })),
      removeStudyPath: (id) =>
        set((s) => {
          const path = s.studyPaths.find((x) => x.id === id)
          return {
            studyPaths: s.studyPaths.filter((x) => x.id !== id),
            trash: path ? [trashStudyPath(path), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      addDiscourseTrial: (trial) => {
        const clean = normalizeDiscourseTrials([trial])[0] || trial
        set((s) => ({ discourseTrials: [clean, ...s.discourseTrials.filter((x) => x.id !== clean.id)] }))
        return clean.id
      },
      removeDiscourseTrial: (id) =>
        set((s) => ({ discourseTrials: s.discourseTrials.filter((x) => x.id !== id) })),
      addMinistryCard: (card) => {
        const clean = normalizeMinistryCards([card])[0] || card
        set((s) => ({
          ministryCards: [
            clean,
            ...s.ministryCards.filter((c) => c.id !== clean.id),
          ],
        }))
        return clean.id
      },
      updateMinistryCard: (id, patch) =>
        set((s) => ({
          ministryCards: normalizeMinistryCards(
            s.ministryCards.map((c) =>
              c.id === id
                ? { ...c, ...patch, id: c.id, updatedAt: new Date().toISOString() }
                : c,
            ),
          ),
        })),
      removeMinistryCard: (id) =>
        set((s) => {
          const card = s.ministryCards.find((c) => c.id === id)
          return {
            ministryCards: s.ministryCards.filter((c) => c.id !== id),
            trash: card ? [trashMinistryCard(card), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      saveReviewProgress: (progress) =>
        set((s) => ({
          reviewProgress: normalizeReviewProgress([
            progress,
            ...s.reviewProgress.filter((entry) => entry.id !== progress.id),
          ]),
        })),
      addDiscourseNote: (title, opts) => {
        const now = new Date().toISOString()
        const sections = defaultSections(opts?.body || '')
        const kind: DiscourseKind = opts?.kind === 'ascoltato' ? 'ascoltato' : 'mio'
        const fallbackTitle =
          kind === 'ascoltato' ? 'Nuovo discorso ascoltato' : 'Nuovo discorso'
        const note: DiscourseNote = {
          id: uid('disc'),
          title: title?.trim() || fallbackTitle,
          body: joinSections(sections),
          sections,
          // Nessuna durata preimpostata: la scrive Andrea a mano oppure
          // arriva dalla prima registrazione.
          durationMigrated: true,
          kind,
          speaker: opts?.speaker,
          talkDate: opts?.talkDate,
          sourceMinistryNoteId: opts?.sourceMinistryNoteId,
          createdAt: now,
          updatedAt: now,
        }
        // Nessun tetto al numero di discorsi: crearne uno nuovo non deve
        // mai far sparire in silenzio il più vecchio.
        set((s) => ({
          discourseNotes: [note, ...s.discourseNotes],
          activeDiscourseId: note.id,
          view: 'discorso',
        }))
        return note.id
      },
      updateDiscourseNote: (id, patch) =>
        set((s) => ({
          discourseNotes: s.discourseNotes.map((n) => {
            if (n.id !== id) return n
            const next = {
              ...n,
              ...patch,
              title: patch.title !== undefined ? patch.title : n.title,
              body: patch.body !== undefined ? patch.body : n.body,
              sections: patch.sections !== undefined ? patch.sections : n.sections,
              updatedAt: new Date().toISOString(),
            }
            if (patch.sections) {
              next.body = joinSections(patch.sections)
              // La vecchia stima non è la durata: non si ricalcola più
              // e una modifica ai blocchi la toglie dai dati salvati.
              if (patch.estimatedMinutes === undefined) {
                next.estimatedMinutes = undefined
              }
            }
            return next
          }),
        })),
      removeDiscourseNote: (id) =>
        set((s) => {
          const next = s.discourseNotes.filter((n) => n.id !== id)
          const note = s.discourseNotes.find((n) => n.id === id)
          return {
            discourseNotes: next,
            activeDiscourseId:
              s.activeDiscourseId === id ? next[0]?.id || null : s.activeDiscourseId,
            trash: note ? [trashDiscourse(note), ...pruneTrash(s.trash)] : s.trash,
          }
        }),
      setActiveDiscourse: (id) => set({ activeDiscourseId: id, view: 'discorso' }),
      saveVideoTranscript: (entry) => {
        const now = new Date().toISOString()
        const fingerprint = `${entry.lank}|${entry.rangeStartSec}|${entry.rangeEndSec}|${entry.language}`
        const existing = get().savedVideoTranscripts.find(
          (t) =>
            t.id === entry.id ||
            `${t.lank}|${t.rangeStartSec}|${t.rangeEndSec}|${t.language}` === fingerprint,
        )
        if (existing) {
          const updated: SavedVideoTranscript = {
            ...existing,
            ...entry,
            id: existing.id,
            createdAt: existing.createdAt,
            updatedAt: now,
          }
          set((s) => ({
            savedVideoTranscripts: [
              updated,
              ...s.savedVideoTranscripts.filter((t) => t.id !== existing.id),
            ],
          }))
          return updated
        }
        const created: SavedVideoTranscript = {
          ...entry,
          id: entry.id || uid('vtr'),
          createdAt: now,
          updatedAt: now,
        }
        set((s) => ({
          savedVideoTranscripts: [created, ...s.savedVideoTranscripts],
        }))
        return created
      },
      updateVideoTranscript: (id, patch) =>
        set((s) => ({
          savedVideoTranscripts: s.savedVideoTranscripts.map((t) =>
            t.id === id
              ? { ...t, ...patch, id: t.id, updatedAt: new Date().toISOString() }
              : t,
          ),
        })),
      removeVideoTranscript: (id) =>
        set((s) => ({
          savedVideoTranscripts: s.savedVideoTranscripts.filter((t) => t.id !== id),
        })),
      restoreTrashItem: (id) =>
        set((s) => {
          const entry = s.trash.find((t) => t.id === id)
          if (!entry) return s
          const trash = pruneTrash(s.trash.filter((t) => t.id !== id))
          // Data aggiornata: così la sincronizzazione capisce che il
          // ripristino è più recente dell'eliminazione e non lo ricancella.
          const now = new Date().toISOString()
          switch (entry.kind) {
            case 'argomento': {
              if (s.topics.some((t) => t.id === entry.item.id)) return { trash }
              const schedules = (entry.schedules || []).filter(
                (ev) => !s.schedules.some((existing) => existing.id === ev.id),
              )
              return {
                trash,
                topics: [normalizeTopicTerms({ ...entry.item, updatedAt: now }), ...s.topics],
                schedules: [...schedules, ...s.schedules].sort((a, b) =>
                  a.startsAt.localeCompare(b.startsAt),
                ),
                decisions: s.decisions.map((d) =>
                  (entry.linkedDecisionIds || []).includes(d.id) &&
                  !(d.linkedTopicIds || []).includes(entry.item.id)
                    ? { ...d, linkedTopicIds: [...(d.linkedTopicIds || []), entry.item.id] }
                    : d,
                ),
              }
            }
            case 'decisione':
              return s.decisions.some((d) => d.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    decisions: [
                      normalizeDecisionTerms({ ...entry.item, updatedAt: now }),
                      ...s.decisions,
                    ],
                  }
            case 'discorso':
              return s.discourseNotes.some((n) => n.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    discourseNotes: [{ ...entry.item, updatedAt: now }, ...s.discourseNotes],
                  }
            case 'materiale':
              return s.savedResources.some((r) => r.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    savedResources: [{ ...entry.item, savedAt: now }, ...s.savedResources],
                  }
            case 'sessione':
              return s.sessionLogs.some((log) => log.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    sessionLogs: [
                      { ...entry.item, updatedAt: now },
                      ...s.sessionLogs,
                    ].sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
                  }
            case 'percorso':
              return s.studyPaths.some((x) => x.id === entry.item.id)
                ? { trash }
                : { trash, studyPaths: normalizeStudyPaths([{ ...entry.item, updatedAt: now }, ...s.studyPaths]) }
            case 'lettura':
              return s.bibleReadingPlans.some((plan) => plan.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    bibleReadingPlans: [
                      repairBiblePlanTitle({ ...entry.item, updatedAt: now }),
                      ...s.bibleReadingPlans,
                    ],
                  }
            case 'scheda-ministero':
              return s.ministryCards.some((c) => c.id === entry.item.id)
                ? { trash }
                : {
                    trash,
                    ministryCards: normalizeMinistryCards([
                      { ...entry.item, updatedAt: now },
                      ...s.ministryCards,
                    ]),
                  }
          }
        }),
      deleteTrashItemForever: (id) =>
        set((s) => ({ trash: pruneTrash(s.trash.filter((t) => t.id !== id)) })),
      emptyTrash: () => set({ trash: [] }),
    })),
    {
      name: 'studio-personale-jw-v1',
      storage: createJSONStorage(() => appStorage),
      merge: (persisted, current) => {
        const p = (persisted || {}) as Partial<AppState>
        return {
          ...current,
          ...p,
          settings: {
            ...current.settings,
            ...(p.settings || {}),
            // Impostazioni vecchie senza i campi nuovi: si completano con
            // i valori di partenza, mai undefined (es. density, eveningMode).
            // displayMode vecchia: conservata dallo spread, ignorata.
            theme: {
              ...current.settings.theme,
              ...(p.settings?.theme || {}),
            },
            features: {
              ...current.settings.features,
              ...(p.settings?.features || {}),
              pdfJwpub: p.settings?.features?.pdfJwpub !== false,
              videoStudio: p.settings?.features?.videoStudio !== false,
              salvati: p.settings?.features?.salvati !== false,
              lettureBibbia: p.settings?.features?.lettureBibbia !== false,
              ministero: p.settings?.features?.ministero !== false,
              discorso: p.settings?.features?.discorso !== false,
            },
            iCloud: {
              ...current.settings.iCloud!,
              ...(p.settings?.iCloud || {}),
            },
            cloudSync: {
              ...current.settings.cloudSync!,
              ...(p.settings?.cloudSync || {}),
              enabled: p.settings?.cloudSync?.enabled === true &&
                p.settings.cloudSync.consent === true,
            },
            ai: (() => {
              const fromNew = p.settings?.ai
              const fromLegacy = p.settings?.openAi
              const cur = current.settings.ai
              const providerRaw =
                fromNew?.provider || fromLegacy?.provider || cur?.provider || 'free'
              const list = (value: unknown, fallback: string[] = []) =>
                Array.isArray(value)
                  ? value.map((k) => String(k || '').trim()).filter(Boolean)
                  : fallback
              return {
                provider: (providerRaw === 'gemini' ? 'gemini' : 'free') as 'free' | 'gemini',
                geminiApiKey:
                  (fromNew?.geminiApiKey || '').trim() ||
                  (fromLegacy?.geminiApiKey || '').trim() ||
                  cur?.geminiApiKey ||
                  '',
                geminiApiKeys: list(fromNew?.geminiApiKeys, cur?.geminiApiKeys || []),
                geminiModel:
                  fromNew?.geminiModel ||
                  fromLegacy?.geminiModel ||
                  cur?.geminiModel ||
                  'gemini-3.1-flash-lite',
                groqApiKey: (fromNew?.groqApiKey || '').trim() || cur?.groqApiKey || '',
                groqApiKeys: list(fromNew?.groqApiKeys, cur?.groqApiKeys || []),
                openRouterApiKey:
                  (fromNew?.openRouterApiKey || '').trim() || cur?.openRouterApiKey || '',
                openRouterApiKeys: list(
                  fromNew?.openRouterApiKeys,
                  cur?.openRouterApiKeys || [],
                ),
                syncAcrossDevices:
                  typeof fromNew?.syncAcrossDevices === 'boolean'
                    ? fromNew.syncAcrossDevices
                    : cur?.syncAcrossDevices === true,
              }
            })(),
            navOrder: (() => {
              let order = [...(p.settings?.navOrder || current.settings.navOrder)]
              if (!order.includes('sessione')) {
                order = ['home', 'sessione', ...order.filter((v) => v !== 'home')]
              }
              if (!order.includes('diario')) {
                const studioIdx = order.indexOf('studio')
                if (studioIdx >= 0) order.splice(studioIdx + 1, 0, 'diario')
                else order.push('diario')
              }
              if (!order.includes('pdfJwpub')) {
                const diarioIdx = order.indexOf('diario')
                if (diarioIdx >= 0) order.splice(diarioIdx + 1, 0, 'pdfJwpub')
                else order.push('pdfJwpub')
              }
              if (!order.includes('videoStudio')) {
                const pdfIdx = order.indexOf('pdfJwpub')
                if (pdfIdx >= 0) order.splice(pdfIdx + 1, 0, 'videoStudio')
                else order.push('videoStudio')
              }
              if (!order.includes('salvati')) {
                const videoIdx = order.indexOf('videoStudio')
                if (videoIdx >= 0) order.splice(videoIdx + 1, 0, 'salvati')
                else order.push('salvati')
              }
              if (!order.includes('lettureBibbia')) {
                const salvatiIdx = order.indexOf('salvati')
                if (salvatiIdx >= 0) order.splice(salvatiIdx + 1, 0, 'lettureBibbia')
                else order.push('lettureBibbia')
              }
              if (!order.includes('ministero')) {
                const lettureIdx = order.indexOf('lettureBibbia')
                if (lettureIdx >= 0) order.splice(lettureIdx + 1, 0, 'ministero')
                else order.push('ministero')
              }
              if (!order.includes('discorso')) {
                const minIdx = order.indexOf('ministero')
                if (minIdx >= 0) order.splice(minIdx + 1, 0, 'discorso')
                else order.push('discorso')
              }
              if (!order.includes('obiettiviDecisioni')) {
                const decIdx = order.indexOf('decisioni')
                if (decIdx >= 0) order.splice(decIdx + 1, 0, 'obiettiviDecisioni')
                else order.push('obiettiviDecisioni')
              }
              return order
            })(),
          },
          sessionLogs: p.sessionLogs || [],
          sessionDraft: p.sessionDraft || null,
          schedules: p.schedules || [],
          savedResources: p.savedResources || [],
          savedSearches: p.savedSearches || [],
          bibleReadingPlans: (p.bibleReadingPlans || []).map(repairBiblePlanTitle),
          ministryNotes: p.ministryNotes || [],
          ministryCards: normalizeMinistryCards(p.ministryCards),
          studyPaths: normalizeStudyPaths(p.studyPaths),
          discourseTrials: normalizeDiscourseTrials(p.discourseTrials),
          reviewProgress: normalizeReviewProgress(p.reviewProgress),
          discourseNotes: p.discourseNotes || [],
          activeDiscourseId: p.activeDiscourseId ?? null,
          savedVideoTranscripts: Array.isArray(p.savedVideoTranscripts)
            ? p.savedVideoTranscripts
            : current.savedVideoTranscripts || [],
          // La celebrazione vale solo per l'apertura in cui la sessione
          // finisce: riaprendo l'app non deve riapparire.
          lastCompletedSessionId: null,
          readingResume: (() => {
            const saved = (
              p as {
                readingResume?: {
                  planId?: unknown
                  tab?: unknown
                  chapterByPlan?: unknown
                }
              }
            ).readingResume
            const tabs = ['lettura', 'catalogo', 'ricerca', 'piano'] as const
            const chapterByPlan: Record<string, number> = {}
            if (saved?.chapterByPlan && typeof saved.chapterByPlan === 'object') {
              for (const [planId, index] of Object.entries(
                saved.chapterByPlan as Record<string, unknown>,
              )) {
                if (typeof index === 'number' && Number.isFinite(index) && index >= 0) {
                  chapterByPlan[planId] = Math.floor(index)
                }
              }
            }
            return {
              planId: typeof saved?.planId === 'string' ? saved.planId : null,
              tab: tabs.includes(saved?.tab as (typeof tabs)[number])
                ? (saved?.tab as (typeof tabs)[number])
                : 'lettura',
              chapterByPlan,
            }
          })(),
          notebookTabsByTopic: (() => {
            const saved = (p as { notebookTabsByTopic?: Record<string, unknown> }).notebookTabsByTopic
            if (!saved || typeof saved !== 'object') return {}
            return Object.fromEntries(
              Object.entries(saved).map(([topicId, tab]) => [topicId, normalizeNotebookTab(tab)]),
            )
          })(),
          trash: normalizeTrash(p.trash),
          view: (p.view as AppView | undefined) || current.view || 'home',
          topics: (p.topics || current.topics || []).map(normalizeTopicTerms),
          decisions: (p.decisions || current.decisions || []).map(normalizeDecisionTerms),
          aiMessages: (p.aiMessages || current.aiMessages || []).map((m) =>
            m.role === 'assistant'
              ? { ...m, content: normalizeJwItalian(m.content || '') }
              : m,
          ),
        }
      },
      partialize: (s) => ({
        syncMetadata: s.syncMetadata,
        view: s.view,
        settings: s.settings,
        topics: s.topics,
        decisions: s.decisions,
        activeTopicId: s.activeTopicId,
        activeDecisionId: s.activeDecisionId,
        aiMessages: s.aiMessages,
        sessionDraft: s.sessionDraft,
        sessionLogs: s.sessionLogs,
        schedules: s.schedules,
        savedResources: s.savedResources,
        savedSearches: s.savedSearches,
        bibleReadingPlans: s.bibleReadingPlans,
        ministryNotes: s.ministryNotes,
        ministryCards: s.ministryCards,
        studyPaths: s.studyPaths,
        discourseTrials: s.discourseTrials,
        reviewProgress: s.reviewProgress,
        discourseNotes: s.discourseNotes,
        activeDiscourseId: s.activeDiscourseId,
        savedVideoTranscripts: s.savedVideoTranscripts,
        readingResume: s.readingResume,
        notebookTabsByTopic: s.notebookTabsByTopic,
        trash: s.trash,
      }),
    },
  ),
)

export const VIEW_LABELS: Record<AppView, string> = {
  home: 'Oggi',
  argomenti: 'Argomenti',
  sessione: 'Sessione',
  studio: 'Quaderno',
  diario: 'Diario',
  pdfJwpub: 'PDF → EPUB',
  videoStudio: 'Video → studio',
  salvati: 'Da leggere',
  lettureBibbia: 'Letture Bibbia',
  ministero: 'Ministero',
  discorso: 'Discorso',
  decisioni: 'Decisioni',
  obiettiviDecisioni: 'Obiettivi',
  assistente: 'Assistente',
  impostazioni: 'Impostazioni',
}
