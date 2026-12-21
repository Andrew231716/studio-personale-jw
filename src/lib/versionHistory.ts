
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

export const VERSIONS_STORAGE_KEY = 'studio-personale-jw-versioni-v1'
const STORAGE_KEY = VERSIONS_STORAGE_KEY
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
  } catch {
    return false
  }
  // Verifica rileggendo: «salvata» si dice solo se la copia è davvero lì.
  // A spazio pieno la scrittura può fallire senza dirlo: prima la UI
  // diceva «Copia salvata» e in memoria non c'era niente.
  const readBack = listVersions(storage)
  return versions
    .slice(0, MAX_SAVED_VERSIONS)
    .every((version) => readBack.some((saved) => saved.id === version.id))
}

export interface SaveVersionResult {
  ok: boolean
  versions: SavedVersion[]
  message: string
}

export const VERSION_SAVE_FAILED_MESSAGE =
  'Non sono riuscito a salvare la copia su questo dispositivo: probabilmente lo spazio è pieno. La copia NON è stata salvata. Elimina una copia vecchia qui sotto, oppure salva una copia di sicurezza in un file da «Copia di sicurezza (backup)», poi riprova.'

/** Salva una copia della versione attuale, verificando la scrittura. */
export async function saveVersion(
  label = 'Copia salvata da te',
  storage: StorageLike | null = defaultStorage(),
): Promise<SaveVersionResult> {
  const { buildBackup } = await import('./backup')
  const version: SavedVersion = {
    id: `versione-${Date.now()}`,
    savedAt: new Date().toISOString(),
    label,
    payload: JSON.stringify(buildBackup()),
  }
  const next = [version, ...listVersions(storage)].slice(0, MAX_SAVED_VERSIONS)
  if (!writeVersions(next, storage)) {
    return { ok: false, versions: listVersions(storage), message: VERSION_SAVE_FAILED_MESSAGE }
  }
  return {
    ok: true,
    versions: listVersions(storage),
    message: 'Copia salvata. La trovi in questa lista.',
  }
}

/**
 * Ripristina una versione salvata. Prima salva una copia di quella attuale
 * («Prima del ripristino»), così il ripristino non è mai definitivo.
 * Se quella copia di sicurezza non si riesce a salvare, il ripristino
 * si ferma e i dati attuali restano come sono.
 */
export async function restoreVersion(
  id: string,
  storage: StorageLike | null = defaultStorage(),
): Promise<{ ok: boolean; message: string }> {
  const { applyBackup, backupItemCount, parseBackup } = await import('./backup')
  const version = listVersions(storage).find((v) => v.id === id)
  if (!version) return { ok: false, message: 'Questa versione non c’è più.' }
  let backup
  try {
    backup = parseBackup(version.payload)
  } catch {
    return { ok: false, message: 'Questa copia non si riesce a leggere. I tuoi dati non sono stati toccati.' }
  }
  if (backupItemCount(backup) === 0) {
    return {
      ok: false,
      message:
        'Questa copia è vuota (0 elementi): non l’ho ripristinata, così i tuoi dati restano come sono.',
    }
  }
  const safety = await saveVersion('Prima del ripristino', storage)
  if (!safety.ok) {
    return {
      ok: false,
      message: `Ripristino fermato per sicurezza: non sono riuscito a salvare prima una copia dei dati attuali (probabilmente lo spazio è pieno). I tuoi dati non sono stati toccati. Elimina una copia vecchia o salva una copia di sicurezza in un file, poi riprova.`,
    }
  }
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
  // Restituisce ciò che c'è davvero in memoria: se la scrittura è
  // fallita, la copia resta in lista e si vede.
  return listVersions(storage)
}
