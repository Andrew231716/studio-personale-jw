
/**
 * Cronologia versioni locale: copie complete dei dati salvate su questo
 * dispositivo (massimo 5), ripristinabili con un tocco. Prima di ogni
 * ripristino viene salvata una copia della versione attuale, così si può
 * sempre tornare indietro. Non tocca sincronizzazione né backup esterni.
 */

export interface SavedVersion {
  id: string
  savedAt: string
  label: string
  /** Backup completo in JSON (stesso formato dell'export). */
  payload: string
}

const STORAGE_KEY = 'studio-personale-jw-versioni-v1'
export const MAX_SAVED_VERSIONS = 5

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function normalizeVersions(raw: unknown): SavedVersion[] {
  if (!Array.isArray(raw)) return []
  const out: SavedVersion[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const v = item as Partial<SavedVersion>
    if (typeof v.payload !== 'string' || !v.payload) continue
    out.push({
      id: typeof v.id === 'string' && v.id ? v.id : `versione-${out.length}`,
      savedAt: typeof v.savedAt === 'string' ? v.savedAt : '',
      label: typeof v.label === 'string' && v.label ? v.label : 'Copia salvata',
      payload: v.payload,
    })
    if (out.length >= MAX_SAVED_VERSIONS) break
  }
  return out
}

export function listVersions(storage: StorageLike | null = defaultStorage()): SavedVersion[] {
  if (!storage) return []
  try {
    return normalizeVersions(JSON.parse(storage.getItem(STORAGE_KEY) || '[]'))
  } catch {
    return []
  }
}

function writeVersions(versions: SavedVersion[], storage: StorageLike | null): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(versions.slice(0, MAX_SAVED_VERSIONS)))
    return true
  } catch {
    return false
  }
}

/** Salva una copia della versione attuale. Restituisce la lista aggiornata. */
export async function saveVersion(
  label = 'Copia salvata da te',
  storage: StorageLike | null = defaultStorage(),
): Promise<SavedVersion[]> {
  const { buildBackup } = await import('./backup')
  const version: SavedVersion = {
    id: `versione-${Date.now()}`,
    savedAt: new Date().toISOString(),
    label,
    payload: JSON.stringify(buildBackup()),
  }
  const next = [version, ...listVersions(storage)].slice(0, MAX_SAVED_VERSIONS)
  writeVersions(next, storage)
  return next
}

/**
 * Ripristina una versione salvata. Prima salva una copia di quella attuale
 * («Prima del ripristino»), così il ripristino non è mai definitivo.
 */
export async function restoreVersion(
  id: string,
  storage: StorageLike | null = defaultStorage(),
): Promise<{ ok: boolean; message: string }> {
  const { applyBackup, parseBackup } = await import('./backup')
  const version = listVersions(storage).find((v) => v.id === id)
  if (!version) return { ok: false, message: 'Questa versione non c’è più.' }
  let backup
  try {
    backup = parseBackup(version.payload)
  } catch {
    return { ok: false, message: 'Questa copia non si riesce a leggere. I tuoi dati non sono stati toccati.' }
  }
  await saveVersion('Prima del ripristino', storage)
  applyBackup(backup)
  return {
    ok: true,
    message: 'Versione ripristinata. Se cambi idea, trovi «Prima del ripristino» in questa lista.',
  }
}

export function deleteVersion(
  id: string,
  storage: StorageLike | null = defaultStorage(),
): SavedVersion[] {
  const next = listVersions(storage).filter((v) => v.id !== id)
  writeVersions(next, storage)
  return next
}
