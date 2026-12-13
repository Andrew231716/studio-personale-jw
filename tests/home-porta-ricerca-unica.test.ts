import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { findStudies, indexStudies } from '../src/lib/studySearch.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('la ricerca unica trova decisioni, discorsi, ministero, percorsi, video e programmi', () => {
  const index = indexStudies({
    topics: [],
    sessions: [],
    resources: [],
    searches: [],
    decisions: [{
      id: 'd1', title: 'Scelta lavoro', context: 'Valutare la preghiera prima di decidere',
      scale: 'grande', priorities: [], pros: [], cons: [], relatedResources: [],
      conclusion: '', prayerNotes: '', status: 'aperta',
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z',
    }],
    discourses: [{
      id: 's1', title: 'Discorso sulla preghiera', body: 'Testo del discorso',
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-03T10:00:00.000Z',
    }],
    ministryCards: [{
      id: 'm1', title: 'Conversazione preghiera', questions: 'Dio ascolta?',
      verses: 'Salmo 65:2', visitNotes: '',
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-04T10:00:00.000Z',
    }],
    ministryNotes: [{
      id: 'm2', title: 'Appunto ministero', kind: 'spunto', topic: 'Preghiera',
      content: 'Spunto semplice', resources: [],
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z',
    }],
    studyPaths: [{
      id: 'p1', title: 'Percorso preghiera', theme: 'Preghiera', topicId: null,
      weeks: 2, steps: [], finalReflection: '',
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
    }],
    videos: [{
      id: 'v1', title: 'Video preghiera', lank: 'x', sourceUrl: 'https://www.jw.org/',
      language: 'it', cues: [], transcript: 'Trascrizione sulla preghiera',
      rangeStartSec: 0, rangeEndSec: 60,
      createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-07T10:00:00.000Z',
    }],
    schedules: [{
      id: 'g1', title: 'Studio preghiera', topicId: null, topicTitle: 'Preghiera',
      startsAt: '2026-12-20T10:00:00.000Z', durationMinutes: 30, reminderMinutes: 15,
      notes: '', createdAt: '2026-12-01T10:00:00.000Z',
    }],
  })
  const results = findStudies(index, { query: 'preghiera', kind: '', from: '', to: '' })
  assert.deepEqual(
    results.map((item) => item.kind).sort(),
    ['decisione', 'discorso', 'ministero', 'ministero', 'percorso', 'programma', 'video'],
  )
  const onlyDiscourse = findStudies(index, { query: 'preghiera', kind: 'discorso', from: '', to: '' })
  assert.equal(onlyDiscourse.length, 1)
  assert.equal(onlyDiscourse[0].id, 's1')
})

test('Oggi è la porta unica e da ogni sezione si torna a Oggi', () => {
  const home = read('src/views/HomeView.tsx')
  assert.match(home, /Da dove vuoi partire\?/)
  assert.match(home, /Tutto parte da Oggi/)
  for (const label of ['Studia', 'Quaderno', 'Prepara', 'Altro']) {
    assert.ok(home.includes(`label: '${label}'`), `porta ${label}`)
  }
  // Le porte non stanno in «Altro» chiuso: visibili anche in Semplice.
  assert.ok(home.indexOf('home-doors') < home.indexOf('home-more'), 'porte prima di Altro chiuso')
  const app = read('src/App.tsx')
  assert.match(app, /Torna a Oggi/)
  assert.match(app, /Sei in: \{VIEW_LABELS\[view\]\}/)
  // Ogni tipo di risultato si apre nella sua sezione.
  for (const view of ['decisioni', 'discorso', 'ministero', 'videoStudio', 'diario', 'salvati']) {
    assert.ok(app.includes(`'${view}'`), `apertura in ${view}`)
  }
  const search = read('src/components/StudySearch.tsx')
  assert.match(search, /Cerca in tutta l/)
  for (const label of ['Decisione', 'Discorso', 'Ministero', 'Percorso di studio', 'Video salvato', 'Studio programmato']) {
    assert.ok(search.includes(label), `etichetta ${label}`)
  }
})
