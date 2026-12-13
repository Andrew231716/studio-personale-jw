/**
 * Salvataggio principale dell'app in IndexedDB, con migrazione sicura
 * dai vecchi dati in localStorage.
 *
 * Regole di sicurezza (nessuna perdita dati):
 * - Al primo avvio, se IndexedDB è vuoto e localStorage ha i dati,
 *   li copia in IndexedDB e verifica rileggendoli. Solo dopo la verifica
 *   segna la migrazione come fatta. La copia in localStorage NON viene
 *   cancellata: resta come copia di sicurezza.
 * - Se IndexedDB non è disponibile o fallisce, si usa localStorage
 *   come prima (fallback), senza bloccare l'app.
 * - Le operazioni sono in coda una dopo l'altra, così una scrittura
 *   non può scavalcare la migrazione iniziale.
 */

export interface KvBackend {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export type AppStorageMode = 'indexeddb' | 'localstorage'

export interface AppStorageStatus {
  mode: AppStorageMode
  migrated: boolean
}


export function migrationMarkerKey(name: string): string {
  return `${name}:migrato-indexeddb`
}

export function createAppStorage(backends: {
  idb: KvBackend
  local: KvBackend
}) {
  const { idb, local } = backends
  let status: AppStorageStatus = { mode: 'indexeddb', migrated: false }
  let queue: Promise<unknown> = Promise.resolve()

  function enqueue<T>(op: () => Promise<T>): Promise<T> {
    const run = queue.then(op, op)
    queue = run.catch(() => undefined)
    return run
  }

  async function getItem(name: string): Promise<string | null> {
    return enqueue(async () => {
      let fromIdb: string | null = null
      try {
        fromIdb = await idb.get(name)
      } catch {
        status = { mode: 'localstorage', migrated: false }
        return local.get(name)
      }
      if (fromIdb != null) {
        status = { mode: 'indexeddb', migrated: status.migrated }
        return fromIdb
      }
      // IndexedDB vuoto: cerca i vecchi dati in localStorage.
      const fromLocal = await local.get(name).catch(() => null)
      if (fromLocal == null) return null
      try {
        await idb.set(name, fromLocal)
        const verified = await idb.get(name)
        if (verified !== fromLocal) {
          throw new Error('Verifica migrazione fallita')
        }
        // Migrazione verificata: segna il fatto, ma NON cancellare
        // la copia in localStorage (resta come copia di sicurezza).
        await local
          .set(migrationMarkerKey(name), new Date().toISOString())
          .catch(() => undefined)
        status = { mode: 'indexeddb', migrated: true }
        return fromLocal
      } catch {
        status = { mode: 'localstorage', migrated: false }
        return fromLocal
      }
    })
  }

  async function setItem(name: string, value: string): Promise<void> {
    return enqueue(async () => {
      if (status.mode === 'localstorage') {
        await local.set(name, value)
        return
      }
      try {
        await idb.set(name, value)
      } catch {
        // IndexedDB ha fallito: salva in localStorage per non perdere nulla.
        status = { mode: 'localstorage', migrated: status.migrated }
        await local.set(name, value)
      }
    })
  }

  async function removeItem(name: string): Promise<void> {
    return enqueue(async () => {
      await idb.remove(name).catch(() => undefined)
      await local.remove(name).catch(() => undefined)
      await local.remove(migrationMarkerKey(name)).catch(() => undefined)
    })
  }

  return { getItem, setItem, removeItem, getStatus: () => status }
}

/* Backend IndexedDB reale (database dedicato allo stato principale). */

const DB_NAME = 'jw-studio-app-state'
const DB_VERSION = 1
const STORE = 'kv'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponibile'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('Apertura IndexedDB fallita'))
    req.onblocked = () => reject(new Error('IndexedDB bloccato'))
  })
}

function idbRequest<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = run(tx.objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
        tx.oncomplete = () => db.close()
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }),
  )
}

export const indexedDbBackend: KvBackend = {
  async get(key) {
    const value = await idbRequest<unknown>('readonly', (store) => store.get(key))
    return typeof value === 'string' ? value : null
  },
  async set(key, value) {
    await idbRequest('readwrite', (store) => store.put(value, key))
  },
  async remove(key) {
    await idbRequest('readwrite', (store) => store.delete(key))
  },
}

export const localStorageBackend: KvBackend = {
  async get(key) {
    return localStorage.getItem(key)
  },
  async set(key, value) {
    localStorage.setItem(key, value)
  },
  async remove(key) {
    localStorage.removeItem(key)
  },
}

/** Storage usato dallo store principale (zustand persist). */
export const appStorage = createAppStorage({
  idb: indexedDbBackend,
  local: localStorageBackend,
})

export function getAppStorageStatus(): AppStorageStatus {
  return appStorage.getStatus()
}

/** Cancella lo stato principale da entrambi i posti (reset dati locali). */
export async function clearAppState(name: string): Promise<void> {
  await appStorage.removeItem(name)
}
