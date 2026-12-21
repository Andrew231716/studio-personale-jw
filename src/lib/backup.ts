import { backupReminderDue } from './backupReminder'
import { shareOrDownloadFile } from './saveFile'
import { mergeTrash, normalizeTrash, type TrashItem } from './trash'
import { repairBiblePlanTitle } from './biblePlanTitle'
import { trackSyncChanges } from './icloud/merge'
import {
  mergeAppSettings,
  normalizeDecisionTerms,
  normalizeTopicTerms,
  useAppStore,
} from '../store/useAppStore'
import { isValidSyncKey } from './cloudSync'
import { normalizeMinistryCards } from './ministryCards'
import { normalizeReviewProgress } from './review'
import { normalizeStudyPaths } from './studyPaths'
import { normalizeDiscourseTrials } from './discourseTrials'
import type {
  AiMessage,
  AppSettings,
  BibleReadingPlan,
  DecisionItem,
  DiscourseNote,
  DiscourseTrial,
  MinistryAssistNote,
  MinistryConversationCard,
  ReviewProgress,
  SavedResource,
  SavedSearch,
  SavedVideoTranscript,
  ScheduledStudy,
  StudySessionDraft,
  StudySessionLog,
  StudyPath,
  StudyTopic,
} from '../types'

export const BACKUP_FORMAT = 'studio-personale-jw-backup'
export const BACKUP_VERSION = 1

export interface StudioBackup {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  data: {
    settings: AppSettings
    topics: StudyTopic[]
    decisions: DecisionItem[]
    activeTopicId: string | null
    activeDecisionId: string | null
    aiMessages: AiMessage[]
    sessionDraft: StudySessionDraft | null
    sessionLogs: StudySessionLog[]
    schedules: ScheduledStudy[]
    savedResources: SavedResource[]
    savedSearches: SavedSearch[]
    bibleReadingPlans: BibleReadingPlan[]
    ministryNotes: MinistryAssistNote[]
    /** Schede conversazione. Assenti nei vecchi backup: si parte vuoti. */
    ministryCards?: MinistryConversationCard[]
    studyPaths?: StudyPath[]
    discourseTrials?: DiscourseTrial[]
    /** Progressi del ripasso gentile. Assenti nei vecchi backup. */
    reviewProgress?: ReviewProgress[]
    discourseNotes?: DiscourseNote[]
    activeDiscourseId?: string | null
    savedVideoTranscripts?: SavedVideoTranscript[]
    /** Cestino. Assente nei vecchi backup: si parte vuoti. */
    trash?: TrashItem[]
  }
}

/**
 * Impostazioni per la copia di sicurezza: SENZA segreti.
 * Chiavi AI, chiave di sincronizzazione e token iCloud non entrano
 * mai nel file: restano solo su questo dispositivo e, dopo un
 * ripristino su un telefono nuovo, vanno reinseriti in Impostazioni.
 * Il resto delle impostazioni (tema, lingua, motore AI scelto) resta.
 */
export function settingsForBackup(settings: AppSettings): AppSettings {
  const stripAiKeys = <T extends object>(ai: T | undefined): T | undefined =>
    ai
      ? {
          ...ai,
          geminiApiKey: '',
          geminiApiKeys: [],
          groqApiKey: '',
          groqApiKeys: [],
          openRouterApiKey: '',
          openRouterApiKeys: [],
          apiKey: '',
        }
      : ai
  return {
    ...settings,
    ai: stripAiKeys(settings.ai),
    openAi: stripAiKeys(settings.openAi),
    cloudSync: settings.cloudSync
      ? { enabled: false, consent: false, syncKey: '' }
      : settings.cloudSync,
    iCloud: settings.iCloud
      ? { ...settings.iCloud, enabled: false, apiToken: '' }
      : settings.iCloud,
  }
}

export function buildBackup(): StudioBackup {
  const s = useAppStore.getState()
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      settings: settingsForBackup(s.settings),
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
      trash: s.trash,
    },
  }
}

export { backupReminderDue }
export const LAST_BACKUP_KEY = 'jw-last-local-backup'

export function getLastBackupAt(): string {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY) || ''
  } catch {
    return ''
  }
}

export function markBackupExported(when = new Date()): string {
  const iso = when.toISOString()
  try {
    localStorage.setItem(LAST_BACKUP_KEY, iso)
  } catch {
    /* La data resta valida per questa sessione. */
  }
  return iso
}


function backupBlob(): { blob: Blob; filename: string } {
  const backup = buildBackup()
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const now = new Date()
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return { blob, filename: `studio-personale-jw-copia-sicurezza-${stamp}.json` }
}

export function downloadBackup(): string {
  const { blob, filename } = backupBlob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
  markBackupExported()
  return filename
}

/**
 * Salva il backup con il foglio di condivisione di iPhone quando è possibile
 * (così Andrea sceglie dove metterlo, es. File), altrimenti lo scarica
 * dicendo dove finisce. Restituisce come è andata, per spiegarlo in
 * italiano semplice. Se annulla, il backup non risulta fatto.
 */
export async function shareOrDownloadBackup(): Promise<{
  filename: string
  shared: boolean
  cancelled: boolean
  message: string
}> {
  const { blob, filename } = backupBlob()
  const result = await shareOrDownloadFile(blob, filename, 'Copia di sicurezza Studio Personale JW')
  if (!result.cancelled) markBackupExported()
  return result
}

export function parseBackup(raw: string): StudioBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Questo file non si può leggere: scegli la copia di sicurezza salvata da questa app.')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Copia di sicurezza non riconosciuta.')
  }
  const obj = parsed as Record<string, unknown>
  if (obj.format !== BACKUP_FORMAT) {
    throw new Error('Questo file non è una copia di sicurezza di Studio Personale JW.')
  }
  if (!obj.data || typeof obj.data !== 'object') {
    throw new Error('La copia di sicurezza non contiene dati.')
  }
  return obj as unknown as StudioBackup
}

const BACKUP_COUNT_LABELS: Array<[keyof StudioBackup['data'], string, string]> = [
  ['topics', 'argomento di studio', 'argomenti di studio'],
  ['decisions', 'decisione', 'decisioni'],
  ['sessionLogs', 'studio nel Diario', 'studi nel Diario'],
  ['schedules', 'appuntamento di studio', 'appuntamenti di studio'],
  ['savedResources', 'materiale da leggere', 'materiali da leggere'],
  ['savedSearches', 'ricerca salvata', 'ricerche salvate'],
  ['bibleReadingPlans', 'percorso di lettura Bibbia', 'percorsi di lettura Bibbia'],
  ['ministryNotes', 'nota per il ministero', 'note per il ministero'],
  ['ministryCards', 'scheda conversazione', 'schede conversazione'],
  ['studyPaths', 'percorso di studio', 'percorsi di studio'],
  ['discourseNotes', 'discorso', 'discorsi'],
  ['discourseTrials', 'prova di discorso', 'prove di discorso'],
  ['savedVideoTranscripts', 'trascrizione video', 'trascrizioni video'],
  ['aiMessages', 'messaggio con l’Assistente', 'messaggi con l’Assistente'],
  ['reviewProgress', 'ripasso', 'ripassi'],
  ['trash', 'elemento nel Cestino', 'elementi nel Cestino'],
]

/** Quanti elementi veri contiene la copia (le impostazioni non contano). */
export function backupItemCount(backup: StudioBackup): number {
  const d = (backup?.data || {}) as Record<string, unknown>
  let total = d.sessionDraft ? 1 : 0
  for (const [key] of BACKUP_COUNT_LABELS) {
    if (Array.isArray(d[key])) total += (d[key] as unknown[]).length
  }
  return total
}

/** Anteprima in italiano semplice: «Contiene 12 elementi: 3 argomenti…». */
export function describeBackupContents(backup: StudioBackup): string {
  const d = (backup?.data || {}) as Record<string, unknown>
  const parts: string[] = []
  for (const [key, one, many] of BACKUP_COUNT_LABELS) {
    const count = Array.isArray(d[key]) ? (d[key] as unknown[]).length : 0
    if (count > 0) parts.push(`${count} ${count === 1 ? one : many}`)
  }
  if (d.sessionDraft) parts.push('1 sessione in corso')
  const total = backupItemCount(backup)
  if (total === 0) return 'Questa copia non contiene nessun elemento (0 elementi).'
  return `Contiene ${total} ${total === 1 ? 'elemento' : 'elementi'}: ${parts.join(', ')}.`
}

export const EMPTY_BACKUP_MESSAGE =
  'Questa copia di sicurezza è vuota: contiene 0 elementi. Non l’ho importata, così i tuoi dati restano come sono. Scegli un’altra copia di sicurezza.'

function backupCloudSettings(current: AppSettings, incoming?: AppSettings) {
  const local = current.cloudSync
  const key = incoming?.cloudSync?.syncKey || ''
  return local?.syncKey || !isValidSyncKey(key) ? local : { enabled: false, syncKey: key }
}

/** Sostituisce i dati locali con quelli del backup (dopo conferma utente). */
export function applyBackup(backup: StudioBackup): void {
  const d = backup.data
  const cur = useAppStore.getState()
  const patch = {
    settings: { ...mergeAppSettings(cur.settings, d.settings), cloudSync: backupCloudSettings(cur.settings, d.settings) },
    topics: (Array.isArray(d.topics) ? d.topics : []).map(normalizeTopicTerms),
    decisions: (Array.isArray(d.decisions) ? d.decisions : []).map(normalizeDecisionTerms),
    activeTopicId: d.activeTopicId ?? null,
    activeDecisionId: d.activeDecisionId ?? null,
    aiMessages: Array.isArray(d.aiMessages) ? d.aiMessages : [],
    sessionDraft: d.sessionDraft ?? null,
    sessionLogs: Array.isArray(d.sessionLogs) ? d.sessionLogs : [],
    schedules: Array.isArray(d.schedules) ? d.schedules : [],
    savedResources: Array.isArray(d.savedResources) ? d.savedResources : [],
    savedSearches: Array.isArray(d.savedSearches) ? d.savedSearches : [],
    bibleReadingPlans: Array.isArray(d.bibleReadingPlans) ? d.bibleReadingPlans.map(repairBiblePlanTitle) : [],
    ministryNotes: Array.isArray(d.ministryNotes) ? d.ministryNotes : [],
    ministryCards: normalizeMinistryCards(d.ministryCards),
    studyPaths: normalizeStudyPaths(d.studyPaths),
    discourseTrials: normalizeDiscourseTrials(d.discourseTrials),
    reviewProgress: normalizeReviewProgress(d.reviewProgress),
    discourseNotes: Array.isArray(d.discourseNotes) ? d.discourseNotes : [],
    activeDiscourseId: d.activeDiscourseId ?? null,
    savedVideoTranscripts: Array.isArray(d.savedVideoTranscripts)
      ? d.savedVideoTranscripts
      : [],
    trash: normalizeTrash(d.trash),
  }
  useAppStore.setState({ ...patch, syncMetadata: trackSyncChanges(cur, patch) })
}

function stampOf(item: { updatedAt?: string; createdAt?: string; savedAt?: string }): number {
  const raw = item.updatedAt || item.createdAt || item.savedAt || ''
  const t = Date.parse(raw)
  return Number.isFinite(t) ? t : 0
}

/** Unisce due liste per id: resta la versione più recente; gli id solo locali restano. */
function mergeById<
  T extends { id: string; updatedAt?: string; createdAt?: string; savedAt?: string },
>(local: T[], incoming: T[]): T[] {
  const map = new Map<string, T>()
  for (const item of local) map.set(item.id, item)
  for (const item of incoming) {
    const prev = map.get(item.id)
    if (!prev || stampOf(item) >= stampOf(prev)) map.set(item.id, item)
  }
  return Array.from(map.values())
}

/**
 * Unisce backup e dati locali senza cancellare ciò che esiste solo qui.
 * A parità di id vince l’elemento più recente (updatedAt/createdAt).
 */
export function mergeBackup(backup: StudioBackup): void {
  const d = backup.data
  const cur = useAppStore.getState()
  const settings: AppSettings = {
    ...mergeAppSettings(cur.settings, d.settings),
    cloudSync: backupCloudSettings(cur.settings, d.settings),
  }

  const topics = mergeById(cur.topics, Array.isArray(d.topics) ? d.topics : []).map(
    normalizeTopicTerms,
  )
  const decisions = mergeById(
    cur.decisions,
    Array.isArray(d.decisions) ? d.decisions : [],
  ).map(normalizeDecisionTerms)
  const sessionLogs = mergeById(
    cur.sessionLogs,
    Array.isArray(d.sessionLogs) ? d.sessionLogs : [],
  )
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
  const schedules = mergeById(
    cur.schedules,
    Array.isArray(d.schedules) ? d.schedules : [],
  )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const savedResources = mergeById(
    cur.savedResources,
    Array.isArray(d.savedResources) ? d.savedResources : [],
  )
  const savedSearches = mergeById(
    cur.savedSearches,
    Array.isArray(d.savedSearches) ? d.savedSearches : [],
  )
  const bibleReadingPlans = mergeById(
    cur.bibleReadingPlans,
    Array.isArray(d.bibleReadingPlans) ? d.bibleReadingPlans.map(repairBiblePlanTitle) : [],
  )
  const ministryNotes = mergeById(
    cur.ministryNotes,
    Array.isArray(d.ministryNotes) ? d.ministryNotes : [],
  )
  const ministryCards = normalizeMinistryCards(
    mergeById(cur.ministryCards, normalizeMinistryCards(d.ministryCards)),
  )
  const reviewProgress = normalizeReviewProgress(
    mergeById(cur.reviewProgress, normalizeReviewProgress(d.reviewProgress)),
  )
  const studyPaths = normalizeStudyPaths(
    mergeById(cur.studyPaths, normalizeStudyPaths(d.studyPaths)),
  )
  const discourseTrials = normalizeDiscourseTrials(
    mergeById(cur.discourseTrials, normalizeDiscourseTrials(d.discourseTrials)),
  )
  // Nessun tetto ai discorsi: unire un backup non deve cancellarne in silenzio.
  // I campi kind/speaker/talkDate viaggiano con l'oggetto intero; i backup
  // vecchi senza kind si leggono come «I miei discorsi».
  const discourseNotes = mergeById(
    cur.discourseNotes,
    Array.isArray(d.discourseNotes) ? d.discourseNotes : [],
  )
  const savedVideoTranscripts = mergeById(
    cur.savedVideoTranscripts || [],
    Array.isArray(d.savedVideoTranscripts) ? d.savedVideoTranscripts : [],
  )
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
  const aiMessages = mergeById(
    cur.aiMessages,
    Array.isArray(d.aiMessages) ? d.aiMessages : [],
  )

  useAppStore.setState({
    settings,
    topics,
    decisions,
    sessionLogs,
    schedules,
    savedResources,
    savedSearches,
    bibleReadingPlans,
    ministryNotes,
    ministryCards,
    studyPaths,
    discourseTrials,
    reviewProgress,
    discourseNotes,
    savedVideoTranscripts,
    trash: mergeTrash(
      cur.trash,
      normalizeTrash(d.trash),
      new Set([
        ...topics.map((item) => item.id),
        ...decisions.map((item) => item.id),
        ...discourseNotes.map((item) => item.id),
        ...savedResources.map((item) => item.id),
        ...sessionLogs.map((item) => item.id),
        ...ministryCards.map((item) => item.id),
        ...studyPaths.map((item) => item.id),
        ...bibleReadingPlans.map((item) => item.id),
      ]),
    ),
    aiMessages,
    activeTopicId: cur.activeTopicId || d.activeTopicId || null,
    activeDecisionId: cur.activeDecisionId || d.activeDecisionId || null,
    activeDiscourseId: cur.activeDiscourseId || d.activeDiscourseId || null,
    sessionDraft: cur.sessionDraft || d.sessionDraft || null,
  })
}

export async function readBackupFile(file: File): Promise<StudioBackup> {
  const text = await file.text()
  return parseBackup(text)
}
