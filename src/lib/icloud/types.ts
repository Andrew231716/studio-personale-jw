import type { TrashItem } from '../trash'
import type {
  AiMessage,
  AppSettings,
  BibleReadingPlan,
  DecisionItem,
  DiscourseNote,
  MinistryAssistNote,
  DiscourseTrial,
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
} from '../../types'

export interface SyncMetadata {
  deleted?: Record<string, string>
  draftChangedAt?: string
}

/** Snapshot sincronizzato nel database privato iCloud (CloudKit). */
export interface ICloudSnapshot {
  version: 1
  syncMetadata?: SyncMetadata
  updatedAt: string
  settings: AppSettings
  topics: StudyTopic[]
  decisions: DecisionItem[]
  activeTopicId: string | null
  activeDecisionId: string | null
  aiMessages: AiMessage[]
  sessionDraft: StudySessionDraft | null
  sessionLogs: StudySessionLog[]
  schedules: ScheduledStudy[]
  savedResources?: SavedResource[]
  savedSearches?: SavedSearch[]
  bibleReadingPlans?: BibleReadingPlan[]
  ministryNotes?: MinistryAssistNote[]
  /** Schede conversazione. Assenti nei vecchi snapshot: si parte vuoti. */
  ministryCards?: MinistryConversationCard[]
  studyPaths?: StudyPath[]
  discourseTrials?: DiscourseTrial[]
  /** Progressi del ripasso gentile. Assenti nei vecchi snapshot. */
  reviewProgress?: ReviewProgress[]
  discourseNotes?: DiscourseNote[]
  activeDiscourseId?: string | null
  savedVideoTranscripts?: SavedVideoTranscript[]
  /** Cestino (30 giorni). Assente nei vecchi snapshot: si parte vuoti. */
  trash?: TrashItem[]
}

export interface ICloudConfig {
  enabled: boolean
  containerId: string
  apiToken: string
  environment: 'development' | 'production'
}

export type ICloudSyncStatus =
  | 'unconfigured'
  | 'signed_out'
  | 'ready'
  | 'syncing'
  | 'error'

export const ICLOUD_RECORD_TYPE = 'StudioData'
export const ICLOUD_RECORD_NAME = 'jw-studio-snapshot'

/** Record type CloudKit per audio Discorso (campo ASSET `audio`). */
export const ICLOUD_AUDIO_RECORD_TYPE = 'DiscourseAudio'

declare global {
  interface Window {
    CloudKit?: CloudKitGlobal
  }
}

export interface CloudKitGlobal {
  configure: (config: unknown) => void
  getDefaultContainer: () => CloudKitContainer
}

export interface CloudKitContainer {
  setUpAuth: () => Promise<CloudKitUserIdentity | null>
  whenUserSignsIn: () => Promise<CloudKitUserIdentity>
  whenUserSignsOut: () => Promise<void>
  privateCloudDatabase: CloudKitDatabase
}

export interface CloudKitUserIdentity {
  userRecordName?: string
  nameComponents?: {
    givenName?: string
    familyName?: string
  }
  emailAddress?: string
}

export interface CloudKitDatabase {
  fetchRecords: (names: string | string[]) => Promise<CloudKitRecordsResponse>
  saveRecords: (records: CloudKitRecord | CloudKitRecord[]) => Promise<CloudKitRecordsResponse>
  deleteRecords?: (
    names: string | string[],
    options?: { force?: boolean },
  ) => Promise<CloudKitRecordsResponse>
  performQuery?: (
    query: CloudKitQuery,
    options?: { resultsLimit?: number },
  ) => Promise<CloudKitRecordsResponse>
}

export interface CloudKitQuery {
  recordType: string
  filterBy?: Array<{
    fieldName: string
    comparator: string
    fieldValue: { value: unknown }
  }>
  sortBy?: Array<{ fieldName: string; ascending?: boolean }>
}

export interface CloudKitAssetValue {
  downloadURL?: string
  fileChecksum?: string
  size?: number
  receipt?: string
}

export interface CloudKitRecord {
  recordName?: string
  recordType?: string
  recordChangeTag?: string
  fields?: Record<string, { value: unknown }>
  deleted?: boolean
}

export interface CloudKitRecordsResponse {
  records: Array<CloudKitRecord & { serverErrorCode?: string; reason?: string }>
}
