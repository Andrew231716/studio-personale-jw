/**
 * «Cancella tutti i dati locali»: cancella davvero tutto ciò che l'app
 * tiene su questo dispositivo, versioni salvate comprese.
 *
 * Prima restavano le versioni salvate (con dentro una copia completa
 * dei dati) e le registrazioni audio dei discorsi, anche se la schermata
 * diceva che venivano cancellate.
 */

/** Prefissi delle chiavi locali dell'app (localStorage e sessionStorage). */
export const APP_LOCAL_KEY_PREFIXES = [
  'studio-personale-jw',
  'jw-studio',
  'jw-discourse',
  'jw-video-position',
  'jw-last-local-backup',
  'jw-backup-reminder',
  'jw-pwa-hint',
] as const

/** Chiavi note dell'app, anche se un domani cambiasse il prefisso. */
export const APP_LOCAL_KEYS = [
  'studio-personale-jw-v1',
  'studio-personale-jw-v1:migrato-indexeddb',
  'studio-personale-jw-versioni-v1',
  'jw-last-local-backup',
  'jw-studio-bible-verse-cache-v2',
  'jw-studio-bible-chapter-cache-v1',
  'jw-discourse-transcribe-queue',
  'jw-discourse-block-views',
  'jw-discourse-live-polish',
  'jw-discourse-mode',
  'jw-discourse-mode-ascoltato',
  'jw-discourse-duration-notice-seen',
  'jw-discourse-sections-intro-seen',
  'jw-backup-reminder-snooze',
  'jw-studio-dismissed-reminders',
  'jw-studio-notified-reminders',
  'jw-pwa-hint-dismissed',
] as const

/** Database IndexedDB dell'app: stato, Bibbia senza rete, registrazioni. */
export const APP_INDEXEDDB_NAMES = [
  'jw-studio-app-state',
  'jw-studio-bible-offline',
  'jw-studio-discourse-recordings',
] as const

export function isAppLocalKey(key: string): boolean {
  return (
    (APP_LOCAL_KEYS as readonly string[]).includes(key) ||
    APP_LOCAL_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
  )
}

export interface StorageLike {
  length: number
  key(index: number): string | null
  removeItem(key: string): void
}

function clearStorageKeys(storage: StorageLike | null | undefined): string[] {
  if (!storage) return []
  const keys: string[] = []
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i)
    if (key && isAppLocalKey(key)) keys.push(key)
  }
  for (const key of APP_LOCAL_KEYS) {
    if (!keys.includes(key)) keys.push(key)
  }
  for (const key of keys) {
    try {
      storage.removeItem(key)
    } catch {
      /* Si continua con le altre chiavi. */
    }
  }
  return keys
}

function deleteIndexedDb(name: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve()
        return
      }
      const req = indexedDB.deleteDatabase(name)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      // Se un'altra scheda tiene aperto il database, non restare bloccati:
      // al riavvio dell'app i dati principali sono già stati tolti dalle
      // chiavi locali e dallo stato.
      req.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })
}

export interface ClearAllDeps {
  local?: StorageLike | null
  session?: StorageLike | null
  deleteDatabase?: (name: string) => Promise<void>
  /** Cancella lo stato principale (IndexedDB + localStorage) via appStorage. */
  clearMainState?: () => Promise<void>
}

/**
 * Cancella chiavi locali, versioni salvate, Bibbia scaricata,
 * registrazioni audio e stato principale. Le copie già sincronizzate
 * su altri dispositivi o iCloud non vengono toccate (vanno cancellate
 * da lì): la schermata lo dice prima, nella conferma.
 */
export async function clearAllLocalData(deps: ClearAllDeps = {}): Promise<{
  removedKeys: string[]
  deletedDatabases: string[]
}> {
  const local =
    deps.local !== undefined
      ? deps.local
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null
  const session =
    deps.session !== undefined
      ? deps.session
      : typeof sessionStorage !== 'undefined'
        ? sessionStorage
        : null
  const deleteDatabase = deps.deleteDatabase || deleteIndexedDb

  if (deps.clearMainState) {
    await deps.clearMainState().catch(() => undefined)
  }
  const removedKeys = [
    ...clearStorageKeys(local),
    ...clearStorageKeys(session),
  ]
  const deletedDatabases: string[] = []
  for (const name of APP_INDEXEDDB_NAMES) {
    await deleteDatabase(name).catch(() => undefined)
    deletedDatabases.push(name)
  }
  // Secondo passaggio sulle chiavi: se qualcosa ha riscritto una chiave
  // mentre cancellavamo i database, viene tolta anche quella.
  removedKeys.push(...clearStorageKeys(local), ...clearStorageKeys(session))
  return { removedKeys: [...new Set(removedKeys)], deletedDatabases }
}
