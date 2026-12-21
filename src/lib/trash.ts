import { uid } from './id'
import type {
  BibleReadingPlan,
  DecisionItem,
  DiscourseNote,
  MinistryConversationCard,
  SavedResource,
  ScheduledStudy,
  StudySessionLog,
  StudyPath,
  StudyTopic,
} from '../types'

/**
 * Cestino: ciò che elimini resta qui 30 giorni, poi viene cancellato
 * da solo. Finché è nel cestino puoi ripristinarlo con un tocco.
 */

export const TRASH_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export type TrashItem =
  | {
      id: string
      kind: 'argomento'
      title: string
      deletedAt: string
      item: StudyTopic
      /** Appuntamenti tolti insieme all'argomento: tornano col ripristino. */
      schedules?: ScheduledStudy[]
      /** Decisioni collegate: il collegamento torna col ripristino. */
      linkedDecisionIds?: string[]
    }
  | { id: string; kind: 'decisione'; title: string; deletedAt: string; item: DecisionItem }
  | { id: string; kind: 'discorso'; title: string; deletedAt: string; item: DiscourseNote }
  | { id: string; kind: 'materiale'; title: string; deletedAt: string; item: SavedResource }
  | { id: string; kind: 'sessione'; title: string; deletedAt: string; item: StudySessionLog }
  | { id: string; kind: 'percorso'; title: string; deletedAt: string; item: StudyPath }
  | {
      id: string
      kind: 'lettura'
      title: string
      deletedAt: string
      /** Percorso di lettura Bibbia intero: riflessioni e progressi inclusi. */
      item: BibleReadingPlan
    }
  | {
      id: string
      kind: 'scheda-ministero'
      title: string
      deletedAt: string
      item: MinistryConversationCard
    }

export const TRASH_KIND_LABELS: Record<TrashItem['kind'], string> = {
  argomento: 'Argomento di studio',
  decisione: 'Decisione',
  discorso: 'Discorso',
  materiale: 'Materiale da leggere',
  sessione: 'Studio nel Diario',
  'scheda-ministero': 'Scheda conversazione',
  percorso: 'Percorso di studio',
  lettura: 'Percorso di lettura Bibbia',
}

function titleOf(value: unknown, fallback: string): string {
  const t = typeof value === 'string' ? value.trim() : ''
  return t || fallback
}

export function trashTopic(
  item: StudyTopic,
  schedules: ScheduledStudy[] = [],
  linkedDecisionIds: string[] = [],
  now = new Date(),
): TrashItem {
  return {
    id: uid('trash'),
    kind: 'argomento',
    title: titleOf(item.title, 'Argomento senza titolo'),
    deletedAt: now.toISOString(),
    item,
    schedules,
    linkedDecisionIds,
  }
}

export function trashDecision(item: DecisionItem, now = new Date()): TrashItem {
  return {
    id: uid('trash'),
    kind: 'decisione',
    title: titleOf(item.title, 'Decisione senza titolo'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashDiscourse(item: DiscourseNote, now = new Date()): TrashItem {
  return {
    id: uid('trash'),
    kind: 'discorso',
    title: titleOf(item.title, 'Discorso senza titolo'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashSavedResource(item: SavedResource, now = new Date()): TrashItem {
  return {
    id: uid('trash'),
    kind: 'materiale',
    title: titleOf(item.title, 'Materiale senza titolo'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashSessionLog(item: StudySessionLog, now = new Date()): TrashItem {
  return {
    id: uid('trash'),
    kind: 'sessione',
    title: titleOf(item.topicTitle, 'Studio personale'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashMinistryCard(
  item: MinistryConversationCard,
  now = new Date(),
): TrashItem {
  return {
    id: uid('trash'),
    kind: 'scheda-ministero',
    title: titleOf(item.title, 'Scheda conversazione'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashBibleReadingPlan(item: BibleReadingPlan, now = new Date()): TrashItem {
  return {
    id: uid('trash'),
    kind: 'lettura',
    title: titleOf(item.title, 'Percorso di lettura Bibbia'),
    deletedAt: now.toISOString(),
    item,
  }
}

export function trashStudyPath(item: StudyPath, now = new Date()): TrashItem {
  return { id: uid('trash'), kind: 'percorso', title: titleOf(item.title, 'Percorso di studio'), deletedAt: now.toISOString(), item }
}

/** Giorni che mancano prima della cancellazione definitiva (0 = oggi). */
export function trashDaysLeft(deletedAt: string, now = new Date()): number {
  const deleted = Date.parse(deletedAt)
  if (!Number.isFinite(deleted)) return 0
  const left = TRASH_DAYS - Math.floor((now.getTime() - deleted) / DAY_MS)
  return Math.max(0, left)
}

export function isTrashExpired(deletedAt: string, now = new Date()): boolean {
  const deleted = Date.parse(deletedAt)
  if (!Number.isFinite(deleted)) return true
  return now.getTime() - deleted >= TRASH_DAYS * DAY_MS
}

/** Toglie dal cestino ciò che è più vecchio di 30 giorni. */
export function pruneTrash(items: TrashItem[], now = new Date()): TrashItem[] {
  return items.filter((entry) => !isTrashExpired(entry.deletedAt, now))
}

const KINDS = new Set([
  'argomento',
  'decisione',
  'discorso',
  'materiale',
  'sessione',
  'scheda-ministero',
  'percorso',
  'lettura',
])

/**
 * Legge il cestino salvato in modo difensivo: dati vecchi, mancanti o
 * strani non devono mai far cadere l'app. Ciò che non si capisce si scarta.
 */
export function normalizeTrash(raw: unknown, now = new Date()): TrashItem[] {
  if (!Array.isArray(raw)) return []
  const out: TrashItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    if (typeof e.id !== 'string' || !e.id) continue
    if (typeof e.kind !== 'string' || !KINDS.has(e.kind)) continue
    if (typeof e.deletedAt !== 'string' || !Number.isFinite(Date.parse(e.deletedAt))) continue
    const item = e.item as { id?: unknown } | null
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) continue
    out.push({
      ...(e as unknown as TrashItem),
      title: titleOf(e.title, 'Elemento eliminato'),
    })
  }
  return pruneTrash(out, now)
}

/**
 * Unisce i cestini di due dispositivi: resta tutto, senza doppioni.
 * Se un elemento è di nuovo presente nelle liste (ripristinato altrove),
 * la sua copia nel cestino sparisce.
 */
export function mergeTrash(
  local: TrashItem[],
  remote: TrashItem[],
  presentIds: Set<string>,
  now = new Date(),
): TrashItem[] {
  const map = new Map<string, TrashItem>()
  for (const entry of [...remote, ...local]) {
    if (presentIds.has(entry.item.id)) continue
    const prev = map.get(entry.id)
    if (!prev || entry.deletedAt >= prev.deletedAt) map.set(entry.id, entry)
  }
  return pruneTrash(
    [...map.values()].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)),
    now,
  )
}
