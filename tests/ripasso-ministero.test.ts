import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MINISTRY_CARD_TEMPLATES,
  cardLines,
  emptyMinistryCard,
  jwSearchUrl,
  ministryCardFromTemplate,
  normalizeMinistryCards,
} from '../src/lib/ministryCards.ts'
import {
  buildReviewCards,
  countDueReviewCards,
  dueReviewCards,
  normalizeReviewProgress,
  rememberReviewCard,
  reviewAgainCard,
  studiedAgoLabel,
} from '../src/lib/review.ts'
import { mergeSnapshots, trackSyncChanges } from '../src/lib/icloud/merge.ts'
import type { ICloudSnapshot } from '../src/lib/icloud/types.ts'
import { normalizeTrash, trashMinistryCard } from '../src/lib/trash.ts'
import type { MinistryConversationCard, StudySessionLog } from '../src/types.ts'

/**
 * Proposte 17 e 18: ripasso gentile (1/7/30 giorni) e schede
 * conversazione per il ministero. Logica pura, dati difensivi,
 * compatibilità con sync e cestino.
 */

const DAY = 86400000
const studied = new Date('2026-12-01T10:00:00.000Z')

function log(overrides: Partial<StudySessionLog> = {}): StudySessionLog {
  return {
    id: 'sess-1',
    topicId: 'topic-1',
    topicTitle: 'La preghiera',
    completedAt: studied.toISOString(),
    goal: '',
    highlight: 'Geova ascolta con amore',
    keyVerse: 'Salmo 65:2',
    practice: '',
    gratitude: '',
    minutesSpent: 20,
    ...overrides,
  }
}

test('ripasso: punto chiave e versetto tornano dopo 1 giorno', () => {
  const sameDay = dueReviewCards([log()], [], studied)
  assert.equal(sameDay.length, 0, 'lo stesso giorno niente ripasso')
  const nextDay = dueReviewCards([log()], [], new Date(studied.getTime() + DAY))
  assert.equal(nextDay.length, 2)
  assert.deepEqual(
    nextDay.map((c) => c.kind).sort(),
    ['punto', 'versetto'],
  )
  assert.equal(nextDay[0].topicTitle, 'La preghiera')
})

test('ripasso: «Lo ricordo» porta a una settimana, un mese, poi finito', () => {
  const day1 = new Date(studied.getTime() + DAY)
  const [card] = dueReviewCards([log({ keyVerse: '' })], [], day1)
  const afterFirst = rememberReviewCard(card, day1)
  assert.equal(afterFirst.stage, 1)
  assert.equal(
    Date.parse(afterFirst.dueAt) - studied.getTime(),
    7 * DAY,
    'secondo ripasso a 7 giorni dallo studio',
  )
  assert.equal(dueReviewCards([log({ keyVerse: '' })], [afterFirst], day1).length, 0)

  const day7 = new Date(studied.getTime() + 7 * DAY)
  const [card7] = dueReviewCards([log({ keyVerse: '' })], [afterFirst], day7)
  const afterSecond = rememberReviewCard(card7, day7)
  assert.equal(afterSecond.stage, 2)
  assert.equal(
    Date.parse(afterSecond.dueAt) - studied.getTime(),
    30 * DAY,
    'terzo ripasso a 30 giorni dallo studio',
  )

  const day30 = new Date(studied.getTime() + 30 * DAY)
  const [card30] = dueReviewCards([log({ keyVerse: '' })], [afterSecond], day30)
  const done = rememberReviewCard(card30, day30)
  assert.equal(done.stage, 3)
  assert.equal(done.dueAt, '')
  assert.equal(
    dueReviewCards([log({ keyVerse: '' })], [done], new Date(day30.getTime() + 365 * DAY))
      .length,
    0,
    'finito: non torna più',
  )
})

test('ripasso: «Da rivedere» torna domani e ricomincia senza punteggi', () => {
  const day7 = new Date(studied.getTime() + 7 * DAY)
  const [card] = dueReviewCards([log({ keyVerse: '' })], [], day7)
  const again = reviewAgainCard({ ...card, stage: 1 }, day7)
  assert.equal(again.stage, 0)
  assert.equal(Date.parse(again.dueAt) - day7.getTime(), DAY)
  assert.equal(dueReviewCards([log({ keyVerse: '' })], [again], day7).length, 0)
  assert.equal(
    dueReviewCards([log({ keyVerse: '' })], [again], new Date(day7.getTime() + DAY)).length,
    1,
  )
})

test('ripasso: poche schede per volta, le più vecchie prima', () => {
  const logs = [1, 2, 3, 4, 5].map((n) =>
    log({
      id: `sess-${n}`,
      completedAt: new Date(studied.getTime() - n * DAY).toISOString(),
      keyVerse: '',
    }),
  )
  const now = new Date(studied.getTime() + DAY)
  assert.equal(countDueReviewCards(logs, [], now), 5)
  const shown = dueReviewCards(logs, [], now, 3)
  assert.equal(shown.length, 3)
  assert.equal(shown[0].sessionLogId, 'sess-5', 'prima lo studio più vecchio')
})

test('ripasso: studi senza punto o versetto e dati strani non rompono nulla', () => {
  const empty = log({ highlight: '  ', keyVerse: '' })
  assert.equal(buildReviewCards([empty], []).length, 0)
  assert.deepEqual(normalizeReviewProgress(undefined), [])
  assert.deepEqual(normalizeReviewProgress('spazzatura'), [])
  assert.deepEqual(
    normalizeReviewProgress([null, 42, {}, { sessionLogId: 'x', kind: 'boh', stage: 0 }]),
    [],
  )
  const mixed = normalizeReviewProgress([
    {
      id: 'sess-1:punto',
      sessionLogId: 'sess-1',
      kind: 'punto',
      stage: 1,
      dueAt: '2026-12-08T10:00:00.000Z',
      createdAt: studied.toISOString(),
      updatedAt: '2026-12-02T10:00:00.000Z',
    },
    { sessionLogId: 'sess-1', kind: 'punto', stage: 9, dueAt: 'ieri' },
  ])
  assert.equal(mixed.length, 1)
  assert.equal(mixed[0].stage, 1)
  assert.equal(studiedAgoLabel(studied.toISOString(), new Date(studied.getTime() + DAY)), 'studiato ieri')
})

test('schede conversazione: esempi originali, solo riferimenti e link di ricerca', () => {
  assert.ok(MINISTRY_CARD_TEMPLATES.length >= 5)
  for (const template of MINISTRY_CARD_TEMPLATES) {
    assert.ok(cardLines(template.questions).length >= 2, template.title)
    assert.ok(cardLines(template.verses).length >= 2, template.title)
    for (const verse of cardLines(template.verses)) {
      assert.ok(verse.length < 40, `solo riferimento, niente testo copiato: ${verse}`)
    }
  }
  const card = ministryCardFromTemplate(MINISTRY_CARD_TEMPLATES[0], studied)
  assert.equal(card.title, MINISTRY_CARD_TEMPLATES[0].title)
  assert.notEqual(card.id, MINISTRY_CARD_TEMPLATES[0].id)
  assert.equal(
    jwSearchUrl('Salmo 34:18'),
    'https://www.jw.org/finder?prefer=lang&wtlocale=I&q=Salmo%2034%3A18',
  )
  const blank = emptyMinistryCard(studied)
  assert.equal(blank.questions, '')
  assert.ok(blank.id)
})

test('schede conversazione: lettura difensiva di dati vecchi o strani', () => {
  assert.deepEqual(normalizeMinistryCards(undefined), [])
  assert.deepEqual(normalizeMinistryCards('spazzatura'), [])
  assert.deepEqual(normalizeMinistryCards([null, 42, {}, { id: '' }]), [])
  const cards = normalizeMinistryCards([
    { id: 'a', title: '  ', questions: 42, verses: 'Salmo 65:2', visitNotes: null },
    {
      id: 'b',
      title: 'Preghiera',
      questions: 'Dio ascolta?',
      verses: 'Salmo 65:2',
      visitNotes: 'Ascoltare prima',
      createdAt: studied.toISOString(),
      updatedAt: studied.toISOString(),
    },
  ])
  assert.equal(cards.length, 2)
  assert.equal(cards.find((c) => c.id === 'a')?.title, 'Scheda senza titolo')
  assert.equal(cards.find((c) => c.id === 'a')?.questions, '')
})

test('schede conversazione: eliminazione nel cestino per 30 giorni', () => {
  const card = ministryCardFromTemplate(MINISTRY_CARD_TEMPLATES[0], studied)
  const entry = trashMinistryCard(card, studied)
  assert.equal(entry.kind, 'scheda-ministero')
  assert.equal(entry.title, card.title)
  const kept = normalizeTrash([entry], new Date(studied.getTime() + 29 * DAY))
  assert.equal(kept.length, 1)
  const expired = normalizeTrash([entry], new Date(studied.getTime() + 30 * DAY))
  assert.equal(expired.length, 0)
})

function snapshot(overrides: Partial<ICloudSnapshot> = {}): ICloudSnapshot {
  return {
    version: 1,
    updatedAt: studied.toISOString(),
    settings: {} as ICloudSnapshot['settings'],
    topics: [],
    decisions: [],
    activeTopicId: null,
    activeDecisionId: null,
    aiMessages: [],
    sessionDraft: null,
    sessionLogs: [],
    schedules: [],
    ...overrides,
  }
}

test('sync: schede e ripasso si uniscono tra dispositivi, eliminazioni rispettate', () => {
  const cardA = ministryCardFromTemplate(MINISTRY_CARD_TEMPLATES[0], studied)
  const cardB: MinistryConversationCard = {
    ...ministryCardFromTemplate(MINISTRY_CARD_TEMPLATES[1], studied),
    updatedAt: new Date(studied.getTime() + DAY).toISOString(),
  }
  const progress = rememberReviewCard(
    dueReviewCards([log({ keyVerse: '' })], [], new Date(studied.getTime() + DAY))[0],
    new Date(studied.getTime() + DAY),
  )
  const local = snapshot({ ministryCards: [cardA], reviewProgress: [progress] })
  const remote = snapshot({ ministryCards: [cardB], reviewProgress: [] })
  const merged = mergeSnapshots(local, remote)
  assert.deepEqual(
    (merged.ministryCards || []).map((c) => c.id).sort(),
    [cardA.id, cardB.id].sort(),
  )
  assert.equal(merged.reviewProgress?.length, 1)
  assert.equal(merged.reviewProgress?.[0].stage, 1)

  // Eliminare una scheda su un dispositivo la toglie anche dall'altro.
  const before = snapshot({ ministryCards: [cardA, cardB] })
  const metadata = trackSyncChanges(before, { ministryCards: [cardB] })
  assert.ok(metadata?.deleted?.[`ministryCards:${cardA.id}`])
  const afterDelete = mergeSnapshots(
    snapshot({ ministryCards: [cardB], syncMetadata: metadata }),
    snapshot({ ministryCards: [cardA, cardB] }),
  )
  assert.deepEqual(
    (afterDelete.ministryCards || []).map((c) => c.id),
    [cardB.id],
  )

  // Vecchi snapshot senza i nuovi campi: nessun errore, liste vuote.
  const old = mergeSnapshots(snapshot(), snapshot())
  assert.deepEqual(old.ministryCards, [])
  assert.deepEqual(old.reviewProgress, [])
})
