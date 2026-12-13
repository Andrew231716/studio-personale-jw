import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanSources, withSourceWarning, NO_SOURCE_WARNING } from '../src/lib/assistantSources'
import { computeGentleStats } from '../src/lib/gentleStats'
import { buildShareCard } from '../src/lib/shareCard'

test('fonti: solo jw.org, niente doppioni, massimo 8', () => {
  const items = [
    { title: 'A', url: 'https://www.jw.org/it/biblioteca/articoli/a/' },
    { title: 'A bis', url: 'https://www.jw.org/it/biblioteca/articoli/a/' },
    { title: 'Finto', url: 'https://example.com/jw.org' },
    { title: 'Http', url: 'http://www.jw.org/it/' },
    { title: '', url: 'https://wol.jw.org/it/wol/d/r6/lp-i/1' },
    ...Array.from({ length: 10 }, (_, i) => ({ title: `T${i}`, url: `https://www.jw.org/it/${i}/` })),
  ]
  const sources = cleanSources(items)
  assert.equal(sources.length, 8)
  assert.equal(sources[0].title, 'A')
  assert.ok(sources.every((s) => s.url.startsWith('https://')))
  assert.deepEqual(cleanSources(null), [])
})

test('senza fonti: avviso chiaro davanti alla risposta', () => {
  assert.ok(withSourceWarning('Prova così.', []).startsWith(NO_SOURCE_WARNING))
  const withSrc = withSourceWarning('Prova così.', [{ title: 'A', url: 'https://www.jw.org/it/' }])
  assert.equal(withSrc, 'Prova così.')
  assert.equal(withSourceWarning(NO_SOURCE_WARNING + '\n\nTesto', []).split('Attenzione').length, 2)
})

test('statistiche gentili: mesi, argomenti, decisioni, letture', () => {
  const now = new Date(2026, 11, 13)
  const stats = computeGentleStats({
    now,
    sessions: [
      { topicTitle: 'Pazienza', completedAt: '2026-12-10T10:00:00' },
      { topicTitle: 'Pazienza', completedAt: '2026-11-02T10:00:00' },
      { topicTitle: 'Preghiera', completedAt: '2026-12-01T10:00:00' },
      { topicTitle: '', completedAt: 'data-strana' },
    ] as never,
    decisions: [{ status: 'decisa' }, { status: 'aperta', chosenDecision: 'Scelgo A' }, { status: 'aperta' }] as never,
    biblePlans: [{ studyProgress: { completedReadings: ['a', 'b'] } }, {}] as never,
  })
  assert.equal(stats.months.length, 6)
  assert.equal(stats.months[5].count, 2)
  assert.deepEqual(stats.topTopics[0], { title: 'Pazienza', count: 2 })
  assert.equal(stats.decisionsReviewed, 2)
  assert.equal(stats.readingsCompleted, 2)
  assert.ok(stats.encouragement.length > 10)
  assert.equal(computeGentleStats({}).totalSessions, 0)
})

test('condivisione: niente appunti privati nelle schede', () => {
  const decision = buildShareCard('decisione', {
    title: 'Lavoro nuovo', context: 'Offerta ricevuta', pros: ['Vicino'], cons: ['Orari'],
    chosenDecision: 'Accetto', nextStepsPlan: 'Chiamare lunedì',
    prayerNotes: 'SEGRETOPREGHIERA', honestMotivations: 'SEGRETOMOTIVI', lucidityAnalysis: 'SEGRETOANALISI',
    relatedResources: [{ title: 'Articolo', url: 'https://www.jw.org/it/x/' }],
  } as never)
  const text = JSON.stringify(decision)
  assert.ok(!text.includes('SEGRETO'))
  assert.ok(text.includes('Accetto') && text.includes('jw.org'))
  assert.ok(decision.filename.endsWith('.pdf'))

  const ministry = buildShareCard('ministero', {
    title: 'Sofferenza', questions: 'Perché soffriamo?', verses: 'Salmo 34:18', visitNotes: 'SEGRETOVISITA',
  } as never)
  assert.ok(!JSON.stringify(ministry).includes('SEGRETO'))
  assert.ok(JSON.stringify(ministry).includes('Salmo 34:18'))

  const topic = buildShareCard('studio', {
    title: 'Pazienza', interest: 'Voglio crescere', objectives: ['Aspettare'], questions: [], practices: [],
    reflections: [{ prompt: 'x', response: 'SEGRETORIFLESSIONE' }], resources: [],
  } as never)
  assert.ok(!JSON.stringify(topic).includes('SEGRETO'))
})
