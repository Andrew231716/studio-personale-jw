import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { filterCatalog, pageCatalog, CATALOG_PAGE_SIZE } from '../src/lib/bibleReading.ts'
import { mergeReadingIntoNotebook } from '../src/lib/bibleReadingGuide.ts'
import {
  keyVerseFromResources,
  mergeSessionIntoTopic,
} from '../src/lib/sessionComplete.ts'
import { listTodaySteps, pickNextStep, type NextStepInput } from '../src/lib/todayStep.ts'
import type { BibleReadingPlan, StudySessionDraft, StudyTopic } from '../src/types.ts'

/**
 * Pacchetto 7 «Continua da dove eri»: Oggi senza triplicazioni,
 * priorità con orari passati/futuri, dedup nel completamento,
 * celebrazione solo nella stessa apertura, catalogo Letture a
 * pagine, scheda Quaderno ricordata per argomento.
 */

// Lo store salva in IndexedDB/localStorage: in Node serve una finta
// localStorage prima di importarlo, altrimenti le scritture falliscono.
const memoryStorage = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, value: string) => memoryStorage.set(key, value),
  removeItem: (key: string) => memoryStorage.delete(key),
}
const { useAppStore } = await import('../src/store/useAppStore.ts')

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const NOW = new Date('2026-12-17T10:00:00')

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

const topic: StudyTopic = {
  id: 't1',
  title: 'La preghiera',
  interest: '',
  status: 'in_corso',
  createdAt: '',
  updatedAt: '',
  objectives: ['Capire come pregare'],
  objectivesDone: [true],
  reflections: [{ id: 'r1', prompt: 'Dalla sessione di oggi', response: 'Geova ascolta.' }],
  questions: [{ id: 'q1', question: 'Cosa imparo su Geova?', answer: '' }],
  practices: [{ id: 'p1', action: 'Pregare ogni mattina', tried: false, outcome: '' }],
  resources: [
    { id: 'v1', title: 'Filippesi 4:6, 7', url: 'https://www.jw.org/', kind: 'bible' },
  ],
}

function schedule(id: string, startsAt: string, topicId: string | null = 't1') {
  return {
    id,
    title: 'Studio: La preghiera',
    topicId,
    topicTitle: 'La preghiera',
    startsAt,
    durationMinutes: 30,
    reminderMinutes: 15,
    notes: '',
    createdAt: '',
  }
}

test('Oggi: studio già passato non blocca lettura e pratica, resta nelle altre cose', () => {
  const steps = listTodaySteps(
    base({
      schedules: [schedule('s-passato', '2026-12-17T08:00:00')],
      readingPlan: { id: 'r1', title: 'La vita di Rut', label: 'Leggi il brano 2' },
      topics: [topic],
      focusTopic: topic,
    }),
  )
  assert.equal(steps[0].kind, 'lettura', 'il passato non è il prossimo passo')
  const missed = steps.find((step) => step.scheduleId === 's-passato')
  assert.ok(missed, 'lo studio passato resta visibile')
  assert.match(missed.detail, /era oggi alle 08:00/)
  assert.equal(missed.actionLabel, 'Inizia ora')
})

test('Oggi: studio tra poco vince, studio di domani sta nelle altre cose con data italiana', () => {
  const soon = pickNextStep(
    base({
      schedules: [schedule('s-presto', '2026-12-17T11:00:00')],
      readingPlan: { id: 'r1', title: 'Piano', label: 'Salmo 1' },
    }),
  )
  assert.equal(soon.kind, 'studio-oggi')
  assert.match(soon.detail, /oggi alle 11:00/)

  const steps = listTodaySteps(
    base({
      schedules: [schedule('s-domani', '2026-12-18T17:00:00')],
      readingPlan: { id: 'r1', title: 'Piano', label: 'Salmo 1' },
      topics: [topic],
    }),
  )
  assert.equal(steps[0].kind, 'lettura', 'domani non scavalca la lettura di oggi')
  const tomorrow = steps.find((step) => step.scheduleId === 's-domani')
  assert.ok(tomorrow)
  assert.match(tomorrow.detail, /domani, venerdì 18 dicembre, alle 17:00/)
})

test('Oggi: nessuna azione proposta due volte (dedup sessione sullo stesso argomento)', () => {
  const steps = listTodaySteps(
    base({
      schedules: [schedule('s1', '2026-12-17T11:00:00')],
      readingPlan: { id: 'r1', title: 'Piano', label: 'Salmo 1' },
      topics: [topic],
      focusTopic: topic,
      pathStep: {
        pathId: 'path1',
        pathTitle: 'Percorso preghiera',
        stepTitle: 'Settimana 2: Versetti chiave',
        stepGoal: 'Medita su Filippesi 4:6',
        topicId: 't1',
      },
    }),
  )
  const keys = steps.map((step) => step.key)
  assert.equal(new Set(keys).size, keys.length, 'chiavi uniche')
  const sessionStarts = steps.filter((step) =>
    ['studio-oggi', 'argomento', 'tappa-percorso'].includes(step.kind),
  )
  assert.equal(sessionStarts.length, 1, 'una sola azione che avvia la sessione su t1')
  assert.equal(sessionStarts[0].kind, 'studio-oggi', 'vince la più urgente')
})

test('Oggi: pratica nella bozza non viene riproposta, ripasso e programma evitano il falso vuoto', () => {
  const withDraft = listTodaySteps(
    base({
      sessionDraft: {
        topicId: 't1',
        goal: 'Capire come pregare',
        practice: 'Pregare ogni mattina',
        step: 1,
        stepsTotal: 8,
      },
      topics: [topic],
    }),
  )
  assert.equal(withDraft[0].kind, 'riprendi-sessione')
  assert.ok(!withDraft.some((step) => step.kind === 'pratica'), 'pratica già nella bozza')

  const reviewOnly = pickNextStep(base({ reviewDue: 3 }))
  assert.equal(reviewOnly.kind, 'ripasso')
  assert.match(reviewOnly.detail, /3 schede/)

  const archivedOnly = pickNextStep(
    base({ topics: [{ ...topic, status: 'completato', practices: [] }] }),
  )
  assert.equal(archivedOnly.kind, 'nuovo-argomento')
  assert.doesNotMatch(archivedOnly.detail, /niente da fare/i)
})

test('Oggi: decisione da rivedere con data in italiano', () => {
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
  assert.match(step.detail, /da rivedere dal 10 dicembre/)
})

const draft: StudySessionDraft = {
  mode: 'completa',
  topicId: 't1',
  step: 7,
  prayer: '',
  goal: 'Capire come pregare',
  resourceTitle: '',
  resourceUrl: '',
  highlight: '',
  keyVerse: 'Filippesi 4:6, 7',
  reflection: 'Geova ascolta.',
  question: 'Cosa imparo su Geova?',
  answer: 'Che ascolta con amore.',
  practice: 'Pregare ogni mattina',
  gratitude: '',
  startedAt: '2026-12-17T09:00:00.000Z',
  minutesSpent: 20,
}

test('Sessione: completamento senza doppioni e idempotente', () => {
  let counter = 0
  const makeId = (prefix: string) => `${prefix}-${++counter}`
  const first = mergeSessionIntoTopic(topic, draft, makeId)
  // Solo la risposta alla domanda è nuova: obiettivo, pratica,
  // riflessione e Scrittura c'erano già nel Quaderno.
  assert.equal(first.added, 1)
  assert.equal(first.patch.practices?.length, 1)
  assert.equal(first.patch.objectives?.length, 1)
  assert.deepEqual(first.patch.objectivesDone, [true], 'raggiunto preservato')
  assert.equal(first.patch.reflections?.length, 1)
  assert.equal(first.patch.resources?.length, 1)
  assert.equal(first.patch.questions?.[0].answer, 'Che ascolta con amore.')

  const mergedTopic = { ...topic, ...first.patch }
  const second = mergeSessionIntoTopic(mergedTopic, draft, makeId)
  assert.equal(second.added, 0, 'stesso completamento ripetuto: zero novità')
  assert.equal(second.patch.practices?.length, 1)
  assert.equal(second.patch.questions?.length, 1)
})

test('Sessione rapida: Scrittura chiave dal materiale, se la offre', () => {
  assert.equal(keyVerseFromResources(topic.resources), 'Filippesi 4:6, 7')
  assert.equal(
    keyVerseFromResources([
      { id: 'a1', title: 'Articolo', url: 'https://www.jw.org/', kind: 'article' },
    ]),
    '',
  )
  const sessione = read('src/views/SessioneView.tsx')
  assert.match(sessione, /draft\.mode === 'rapida'/)
  assert.match(sessione, /Scrittura chiave \(se ce n’è una\)/)
  assert.doesNotMatch(sessione, /<strong>Highlight<\/strong>/)
})

test('Celebrazione: solo nella stessa apertura, mai salvata', () => {
  const store = read('src/store/useAppStore.ts')
  const partialize = store.slice(store.indexOf('partialize:'))
  assert.ok(
    !partialize.includes('lastCompletedSessionId'),
    'la celebrazione non viene salvata: riaprendo non riappare',
  )
  assert.match(store, /lastCompletedSessionId: null,\n\s+readingResume:/)
})

test('Letture: catalogo 66 libri a pagine e ricerca libro', () => {
  const books = filterCatalog('libro', '')
  assert.equal(books.length, 66)
  const firstPage = pageCatalog(books, CATALOG_PAGE_SIZE)
  assert.equal(firstPage.visible.length, CATALOG_PAGE_SIZE)
  assert.equal(firstPage.remaining, 66 - CATALOG_PAGE_SIZE)
  const all = pageCatalog(books, CATALOG_PAGE_SIZE * 10)
  assert.equal(all.visible.length, 66)
  assert.equal(all.remaining, 0)
  const found = filterCatalog('libro', 'rut')
  assert.ok(found.some((entry) => entry.label === 'Rut'))
  const view = read('src/views/LettureBibbiaView.tsx')
  assert.match(view, /Mostra altri/)
  assert.match(view, /catalogPage\.visible\.map/)
  assert.equal(
    (view.match(/Capitolo dopo/g) || []).length,
    1,
    'un solo pulsante avanti in Leggi',
  )
  assert.match(view, /id="reading-plan-select"/, 'selettore percorso in Leggi')
})

test('Letture: «Aggiorna copia» aggiunge le novità senza duplicare', () => {
  const plan: BibleReadingPlan = {
    id: 'plan1',
    title: 'La vita di Rut',
    kind: 'personaggio',
    query: 'Rut',
    plan: 'Passi di lettura\n- Rut 1',
    studyProgress: {
      answers: { 'Cosa imparo sulla lealtà?': 'Rut restò con Naomi.' },
      action: 'Essere leale con un amico',
      actionDone: false,
    },
    notebookTopicId: 't1',
    resources: [],
    scriptures: [{ id: 's1', label: 'Rut 1:16', bible: '08001016' }],
    reflections: [{ id: 'b1', text: 'La lealtà di Rut mi colpisce.', createdAt: '' }],
    createdAt: '',
  }
  let counter = 0
  const makeId = (prefix: string) => `${prefix}-${++counter}`
  const first = mergeReadingIntoNotebook(plan, topic, makeId)
  assert.equal(first.added, 4, 'risposta, diario libero, azione, Scrittura')
  const updated = { ...topic, ...first.patch }
  const second = mergeReadingIntoNotebook(plan, updated, makeId)
  assert.equal(second.added, 0, 'secondo aggiornamento: già aggiornata')
  const view = read('src/views/LettureBibbiaView.tsx')
  assert.match(view, /Aggiorna copia nel Quaderno/)
  assert.match(view, /Diario libero del percorso/)
})

test('Quaderno: scheda ricordata per argomento e atterraggio Pratiche', () => {
  const store = useAppStore.getState()
  store.setNotebookTab('t1', 'pratiche')
  store.setNotebookTab('t2', 'domande')
  assert.equal(useAppStore.getState().notebookTabsByTopic.t1, 'pratiche')
  assert.equal(useAppStore.getState().notebookTabsByTopic.t2, 'domande')
  const source = read('src/store/useAppStore.ts')
  const partialize = source.slice(source.indexOf('partialize:'))
  assert.ok(partialize.includes('notebookTabsByTopic'), 'scheda salvata')
  assert.ok(partialize.includes('readingResume'), 'percorso Letture salvato')
  const home = read('src/views/HomeView.tsx')
  assert.match(home, /openNotebookTopic\(step\.topicId, 'pratiche'\)/)
  assert.match(home, /Altre cose di oggi/)
})

test('Obiettivi: casella raggiunto allineata quando gli obiettivi cambiano', () => {
  const store = useAppStore.getState()
  useAppStore.setState({ topics: [{ ...topic }] })
  store.updateTopic('t1', { objectives: ['Capire come pregare', 'Nuovo obiettivo'] })
  const after = useAppStore.getState().topics.find((t) => t.id === 't1')
  assert.deepEqual(after?.objectivesDone, [true, false])
  const studio = read('src/views/StudioView.tsx')
  assert.match(studio, /Raggiunto/)
  assert.match(studio, /raggiunto ✓/)
})

test('Percorsi settimanali: chiusi e collegati a Sessione e Oggi', () => {
  const panel = read('src/components/StudyPathsPanel.tsx')
  assert.match(panel, /<details/)
  assert.match(panel, /Percorsi settimanali/)
  assert.match(panel, /Sessione su questa tappa/)
  assert.doesNotMatch(panel, /open=\{true\}/)
  const home = read('src/views/HomeView.tsx')
  assert.match(home, /pathStep/)
  const argomenti = read('src/views/ArgomentiView.tsx')
  assert.ok(
    argomenti.indexOf('<StudyPathsPanel />') < argomenti.indexOf('Cosa vuoi studiare'),
    'pannello presente ma chiuso sopra la lista',
  )
})
