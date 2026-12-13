import assert from 'node:assert/strict'
import test from 'node:test'
import { createSyncSnapshot } from '../src/lib/syncSnapshot.ts'
import { pickNextStep, syncSentence } from '../src/lib/todayStep.ts'

// Regressione 13/12/2026: la Home mostrava «Qualcosa è andato storto»
// perché getCloudSyncState/getICloudSyncState restituivano un oggetto
// nuovo a ogni chiamata e useSyncExternalStore richiede uno snapshot
// stabile. Questi test bloccano il contratto: stessa identità finché
// i dati non cambiano, oggetto nuovo solo quando cambiano davvero.
test('snapshot sync: stessa identità finché nulla cambia', () => {
  let status = 'idle'
  let lastSyncedAt: string | null = null
  const snapshot = createSyncSnapshot(() => ({ status, lastSyncedAt, lastError: null }))
  const first = snapshot.get()
  assert.equal(snapshot.get(), first)
  snapshot.refresh()
  assert.equal(snapshot.get(), first)
  status = 'syncing'
  snapshot.refresh()
  assert.notEqual(snapshot.get(), first)
  assert.equal(snapshot.get().status, 'syncing')
  const second = snapshot.get()
  lastSyncedAt = '2026-12-13T16:00:00.000Z'
  snapshot.refresh()
  assert.notEqual(snapshot.get(), second)
  assert.equal(snapshot.get().lastSyncedAt, '2026-12-13T16:00:00.000Z')
})

const NOW = new Date('2026-12-13T16:28:00')

test('Home Oggi: dati vecchi o parziali non fanno cadere la Home', () => {
  const malformed = {
    now: NOW,
    sessionDraft: null,
    schedules: [null, { id: 'a', startsAt: 12345, title: null }, { id: 'b' }],
    decisions: [null, { id: 'd1', status: 'in-corso', reviewDate: 20261201, title: null }],
    readingPlan: { id: 'r1', title: null, label: undefined },
    topics: [null, { id: 't1', title: 42, practices: [null, { action: null, tried: false }] }],
    focusTopic: null,
    features: undefined,
  } as never
  const step = pickNextStep(malformed)
  assert.ok(step.title)
  assert.ok(step.actionLabel)
})

test('Home Oggi: sessione parziale e liste mancanti', () => {
  const step = pickNextStep({
    now: NOW,
    sessionDraft: { topicId: null, goal: null, step: undefined, stepsTotal: undefined } as never,
    schedules: undefined as never,
    decisions: undefined as never,
    readingPlan: null,
    topics: undefined as never,
    focusTopic: null,
    features: { sessione: true },
  })
  assert.equal(step.kind, 'riprendi-sessione')
  assert.match(step.detail, /passo 1 di 1/)
})

test('frase sincronizzazione: stati mancanti o strani', () => {
  assert.match(
    syncSentence({ now: NOW, cloud: undefined as never, icloud: null as never }),
    /Sincronizzazione non attiva/,
  )
  assert.equal(
    syncSentence({
      now: NOW,
      cloud: { enabled: true, status: 'ready', lastSyncedAt: 123 as never },
      icloud: { enabled: false, status: 'idle', lastSyncedAt: null },
    }),
    'Sincronizzazione attiva.',
  )
})
