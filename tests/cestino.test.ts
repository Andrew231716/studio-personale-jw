import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TRASH_DAYS,
  isTrashExpired,
  mergeTrash,
  normalizeTrash,
  pruneTrash,
  trashDaysLeft,
  trashDecision,
  trashTopic,
} from '../src/lib/trash'
import type { DecisionItem, StudyTopic } from '../src/types'

const topic = { id: 'topic-1', title: 'La preghiera' } as StudyTopic
const decision = { id: 'dec-1', title: 'Una scelta' } as DecisionItem
const now = new Date('2026-12-13T12:00:00Z')

test('cestino: resta 30 giorni, poi scade da solo', () => {
  const entry = trashTopic(topic, [], [], now)
  assert.equal(entry.kind, 'argomento')
  assert.equal(trashDaysLeft(entry.deletedAt, now), TRASH_DAYS)
  const after29 = new Date(now.getTime() + 29 * 86400000)
  assert.equal(isTrashExpired(entry.deletedAt, after29), false)
  assert.equal(trashDaysLeft(entry.deletedAt, after29), 1)
  const after30 = new Date(now.getTime() + 30 * 86400000)
  assert.equal(isTrashExpired(entry.deletedAt, after30), true)
  assert.deepEqual(pruneTrash([entry], after30), [])
  assert.equal(pruneTrash([entry], after29).length, 1)
})

test('cestino: dati vecchi o strani non fanno cadere l’app', () => {
  assert.deepEqual(normalizeTrash(undefined, now), [])
  assert.deepEqual(normalizeTrash(null, now), [])
  assert.deepEqual(normalizeTrash('spazzatura', now), [])
  assert.deepEqual(normalizeTrash([null, 42, {}, { id: 'x' }], now), [])
  const good = trashDecision(decision, now)
  const mixed = normalizeTrash(
    [good, { ...good, id: 'vecchio', deletedAt: '2026-01-01T00:00:00Z' }, { ...good, kind: 'boh' }],
    now,
  )
  assert.equal(mixed.length, 1, 'solo la voce valida e non scaduta resta')
  assert.equal(mixed[0].id, good.id)
})

test('cestino: unione tra dispositivi senza doppioni, ripristino vince', () => {
  const a = trashTopic(topic, [], [], now)
  const b = trashDecision(decision, now)
  const merged = mergeTrash([a], [a, b], new Set(), now)
  assert.equal(merged.length, 2)
  // Se l'argomento è di nuovo presente (ripristinato altrove), esce dal cestino.
  const afterRestore = mergeTrash([a, b], [a], new Set(['topic-1']), now)
  assert.deepEqual(
    afterRestore.map((entry) => entry.id),
    [b.id],
  )
})
