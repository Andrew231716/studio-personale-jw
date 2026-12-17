import assert from 'node:assert/strict'
import test from 'node:test'
import { pickNextStep, syncSentence, type NextStepInput } from '../src/lib/todayStep.ts'

const NOW = new Date('2026-12-13T10:00:00')

function base(overrides: Partial<NextStepInput> = {}): NextStepInput {
  return {
    now: NOW,
    sessionDraft: null,
    schedules: [],
    decisions: [],
    readingPlan: null,
    topics: [],
    focusTopic: null,
    features: { sessione: true, lettureBibbia: true, decisioni: true, argomenti: true },
    ...overrides,
  }
}

const topic = {
  id: 't1',
  title: 'La preghiera',
  interest: '',
  status: 'in_corso' as const,
  createdAt: '',
  updatedAt: '',
  objectives: [],
  reflections: [],
  questions: [],
  practices: [{ id: 'p1', action: 'Pregare prima di iniziare', tried: false, outcome: '' }],
  resources: [],
}

test('sessione in corso vince su tutto', () => {
  const step = pickNextStep(
    base({
      sessionDraft: { topicId: 't1', step: 2, stepsTotal: 8, stepTitle: 'Meditazione' },
      topics: [topic],
      readingPlan: { id: 'r1', title: 'Bibbia in un anno', label: 'Genesi 1' },
    }),
  )
  assert.equal(step.kind, 'riprendi-sessione')
  assert.match(step.detail, /passo 3 di 8/)
})

test('studio programmato oggi', () => {
  const step = pickNextStep(
    base({
      schedules: [
        {
          id: 's1',
          title: 'Studio: **La preghiera**',
          topicId: 't1',
          topicTitle: 'La preghiera',
          startsAt: '2026-12-13T17:00:00',
          durationMinutes: 30,
          reminderMinutes: 15,
          notes: '',
          createdAt: '',
        },
      ],
    }),
  )
  assert.equal(step.kind, 'studio-oggi')
  assert.match(step.detail, /oggi alle 17:00/)
  assert.doesNotMatch(step.detail, /\*/)
})

test('decisione da rivedere con data passata', () => {
  const step = pickNextStep(
    base({
      decisions: [
        {
          id: 'd1',
          title: 'Cambiare lavoro',
          context: '',
          scale: 'grande',
          priorities: [],
          pros: [],
          cons: [],
          relatedResources: [],
          conclusion: '',
          prayerNotes: '',
          status: 'in_valutazione',
          reviewDate: '2026-12-10',
          createdAt: '',
          updatedAt: '',
        },
      ],
    }),
  )
  assert.equal(step.kind, 'decisione-da-rivedere')
  assert.equal(step.decisionId, 'd1')
})

test('lettura, poi pratica, poi primo passo', () => {
  assert.equal(
    pickNextStep(base({ readingPlan: { id: 'r1', title: 'Piano', label: 'Salmo 1' } })).kind,
    'lettura',
  )
  assert.equal(pickNextStep(base({ topics: [topic] })).kind, 'pratica')
  const empty = pickNextStep(base())
  assert.equal(empty.kind, 'primo-passo')
  assert.equal(empty.actionLabel, 'Crea il primo argomento')
})

test('frase sincronizzazione chiara', () => {
  const off = { enabled: false, status: 'idle', lastSyncedAt: null }
  assert.match(syncSentence({ now: NOW, cloud: off, icloud: off }), /questo telefono/)
  assert.equal(
    syncSentence({
      now: NOW,
      cloud: { enabled: true, status: 'ready', lastSyncedAt: '2026-12-13T09:30:00' },
      icloud: off,
    }),
    'Sincronizzato alle 09:30.',
  )
  assert.match(
    syncSentence({
      now: NOW,
      cloud: { enabled: true, status: 'syncing', lastSyncedAt: null },
      icloud: off,
    }),
    /in corso/,
  )
  assert.match(
    syncSentence({
      now: NOW,
      cloud: { enabled: true, status: 'error', lastSyncedAt: null },
      icloud: off,
    }),
    /non riuscita/,
  )
})
