import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createAppStorage,
  migrationMarkerKey,
  type KvBackend,
} from '../src/lib/appStorage.ts'

const NAME = 'studio-personale-jw-v1'
const DATA = JSON.stringify({ state: { topics: [{ id: 'a' }] }, version: 0 })

function fakeBackend(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  const backend: KvBackend = {
    async get(key) {
      return map.has(key) ? map.get(key)! : null
    },
    async set(key, value) {
      map.set(key, value)
    },
    async remove(key) {
      map.delete(key)
    },
  }
  return { backend, map }
}

function failingBackend(): KvBackend {
  const fail = async () => {
    throw new Error('IndexedDB non disponibile')
  }
  return { get: fail, set: fail, remove: fail }
}

test('migrazione: copia da localStorage a IndexedDB, verifica e tiene la copia di sicurezza', async () => {
  const idb = fakeBackend()
  const local = fakeBackend({ [NAME]: DATA })
  const storage = createAppStorage({ idb: idb.backend, local: local.backend })

  const value = await storage.getItem(NAME)
  assert.equal(value, DATA)
  assert.equal(idb.map.get(NAME), DATA, 'dati copiati in IndexedDB')
  assert.equal(local.map.get(NAME), DATA, 'copia in localStorage NON cancellata')
  assert.ok(local.map.has(migrationMarkerKey(NAME)), 'migrazione segnata come fatta')
})

test('se IndexedDB ha già i dati, vince IndexedDB (niente sovrascrittura dal vecchio localStorage)', async () => {
  const newer = JSON.stringify({ state: { topics: [{ id: 'b' }] }, version: 0 })
  const idb = fakeBackend({ [NAME]: newer })
  const local = fakeBackend({ [NAME]: DATA })
  const storage = createAppStorage({ idb: idb.backend, local: local.backend })

  assert.equal(await storage.getItem(NAME), newer)
  assert.equal(idb.map.get(NAME), newer)
})

test('primo avvio senza dati: nessun errore, restituisce null', async () => {
  const storage = createAppStorage({
    idb: fakeBackend().backend,
    local: fakeBackend().backend,
  })
  assert.equal(await storage.getItem(NAME), null)
})

test('fallback: IndexedDB non disponibile, legge e scrive in localStorage', async () => {
  const local = fakeBackend({ [NAME]: DATA })
  const storage = createAppStorage({ idb: failingBackend(), local: local.backend })

  assert.equal(await storage.getItem(NAME), DATA)
  await storage.setItem(NAME, 'nuovo')
  assert.equal(local.map.get(NAME), 'nuovo')
})

test('fallback: verifica migrazione fallita, i dati restano leggibili da localStorage', async () => {
  const idbMap = new Map<string, string>()
  const corrupting: KvBackend = {
    async get(key) {
      return idbMap.has(key) ? idbMap.get(key)! : null
    },
    async set(key) {
      idbMap.set(key, 'corrotto')
    },
    async remove(key) {
      idbMap.delete(key)
    },
  }
  const local = fakeBackend({ [NAME]: DATA })
  const storage = createAppStorage({ idb: corrupting, local: local.backend })

  assert.equal(await storage.getItem(NAME), DATA)
  assert.equal(local.map.get(NAME), DATA)
  assert.ok(!local.map.has(migrationMarkerKey(NAME)), 'migrazione non segnata')
  // Le scritture successive vanno in localStorage, non nel posto corrotto.
  await storage.setItem(NAME, 'nuovo')
  assert.equal(local.map.get(NAME), 'nuovo')
})

test('scrittura normale va in IndexedDB; se IndexedDB fallisce in scrittura, salva in localStorage', async () => {
  const idb = fakeBackend()
  const local = fakeBackend()
  const storage = createAppStorage({ idb: idb.backend, local: local.backend })
  await storage.setItem(NAME, DATA)
  assert.equal(idb.map.get(NAME), DATA)

  const local2 = fakeBackend()
  const storage2 = createAppStorage({ idb: failingBackend(), local: local2.backend })
  await storage2.setItem(NAME, DATA)
  assert.equal(local2.map.get(NAME), DATA)
})

test('removeItem cancella da entrambi i posti e il segnale di migrazione', async () => {
  const idb = fakeBackend({ [NAME]: DATA })
  const local = fakeBackend({ [NAME]: DATA, [migrationMarkerKey(NAME)]: '2026-12-13' })
  const storage = createAppStorage({ idb: idb.backend, local: local.backend })

  await storage.removeItem(NAME)
  assert.equal(idb.map.size, 0)
  assert.equal(local.map.size, 0)
})
