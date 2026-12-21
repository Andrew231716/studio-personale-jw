import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { decideSessionStart, pendingSessionStart } from '../src/lib/sessionStart.ts'
import { describeJwSearchState, JW_SEARCH_MODES } from '../src/lib/jwSearchState.ts'
import { landingForResult, landingMessage, searchTargetId } from '../src/lib/searchLanding.ts'
import { toSimpleError } from '../src/lib/simpleError.ts'
import { indexStudies, type StudySearchKind } from '../src/lib/studySearch.ts'

/**
 * Pacchetto 5 «Niente tocchi a vuoto»: ogni tocco fa qualcosa di visibile
 * o spiega perché. Qui: scelta sessione, stati ricerca jw.org, errori
 * semplici, atterraggio ricerca globale, id target nelle viste,
 * conferme/annulla delle eliminazioni incluse.
 */
// Lo store salva in localStorage: nel test Node va simulato prima dell'import.
const memoryStorage = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => void memoryStorage.set(key, value),
    removeItem: (key: string) => void memoryStorage.delete(key),
  },
  configurable: true,
})
const { useAppStore } = await import('../src/store/useAppStore.ts')

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

test('sessione: nessuna bozza crea, stessa bozza riprende, altro argomento chiede', () => {
  assert.equal(
    decideSessionStart({ hasDraft: false, draftTopicId: null, requestedTopicId: 'b' }),
    'nuova',
  )
  assert.equal(
    decideSessionStart({ hasDraft: true, draftTopicId: 'a', requestedTopicId: 'a' }),
    'riprendi',
  )
  assert.equal(
    decideSessionStart({ hasDraft: true, draftTopicId: 'a', requestedTopicId: 'b' }),
    'chiedi',
  )
  // Sessione libera in corso + argomento richiesto: chiede.
  assert.equal(
    decideSessionStart({ hasDraft: true, draftTopicId: null, requestedTopicId: 'b' }),
    'chiedi',
  )
  // Argomento in corso + sessione libera richiesta: chiede.
  assert.equal(
    decideSessionStart({ hasDraft: true, draftTopicId: 'a', requestedTopicId: null }),
    'chiedi',
  )
  // Richiesta generica senza argomento preciso: riprende diretto.
  assert.equal(
    decideSessionStart({ hasDraft: true, draftTopicId: 'a', requestedTopicId: undefined }),
    'riprendi',
  )
  const pending = pendingSessionStart({
    draftTopicId: 'a',
    requestedTopicId: null,
    topics: [{ id: 'a', title: 'La preghiera' }],
  })
  assert.equal(pending.draftTitle, 'La preghiera')
  assert.equal(pending.requestedTitle, 'Sessione libera')
})

test('store: altro argomento chiede senza toccare bozza; annulla/riprendi/ricomincia', () => {
  const topicA = {
    id: 'a', title: 'La preghiera', objectives: [], questions: [], practices: [], resources: [],
  }
  const topicB = {
    id: 'b', title: 'La fede', objectives: ['Fidarsi di Geova'], questions: [], practices: [], resources: [],
  }
  const draft = {
    topicId: 'a',
    step: 2,
    prayer: '',
    goal: 'Obiettivo in corso',
    resourceTitle: '',
    resourceUrl: '',
    highlight: 'Appunto non ancora nel Quaderno',
    keyVerse: '',
    reflection: '',
    question: '',
    answer: '',
    practice: '',
    gratitude: '',
    startedAt: '2026-12-17T09:00:00.000Z',
    minutesSpent: 5,
  }
  const seed = () =>
    useAppStore.setState({
      // Solo i campi che servono alla scelta: il resto dello store resta.
      topics: [topicA, topicB] as never,
      sessionDraft: { ...draft },
      pendingSessionStart: null,
      view: 'argomenti',
    })

  seed()
  useAppStore.getState().startSession('b')
  let state = useAppStore.getState()
  assert.equal(state.pendingSessionStart?.draftTitle, 'La preghiera')
  assert.equal(state.pendingSessionStart?.requestedTitle, 'La fede')
  assert.equal(state.sessionDraft?.highlight, 'Appunto non ancora nel Quaderno', 'bozza intatta')
  assert.equal(state.view, 'argomenti', 'niente apertura silenziosa della bozza vecchia')

  // Annulla: niente si tocca.
  state.resolvePendingSessionStart('annulla')
  state = useAppStore.getState()
  assert.equal(state.pendingSessionStart, null)
  assert.equal(state.sessionDraft?.topicId, 'a')
  assert.equal(state.view, 'argomenti')

  // Riprendi: apre la bozza in corso, senza modificarla.
  state.startSession('b')
  useAppStore.getState().resolvePendingSessionStart('riprendi')
  state = useAppStore.getState()
  assert.equal(state.view, 'sessione')
  assert.equal(state.sessionDraft?.highlight, 'Appunto non ancora nel Quaderno')

  // Ricomincia: la bozza si sostituisce solo dopo la scelta.
  seed()
  useAppStore.getState().startSession('b')
  assert.equal(useAppStore.getState().sessionDraft?.topicId, 'a', 'prima della scelta resta la vecchia')
  useAppStore.getState().resolvePendingSessionStart('ricomincia')
  state = useAppStore.getState()
  assert.equal(state.sessionDraft?.topicId, 'b')
  assert.equal(state.sessionDraft?.highlight, '')
  assert.equal(state.view, 'sessione')
  assert.equal(state.topics.length, 2, 'gli argomenti salvati restano')

  // Stesso argomento: riprende diretto, nessuna domanda.
  seed()
  useAppStore.getState().startSession('a')
  state = useAppStore.getState()
  assert.equal(state.pendingSessionStart, null)
  assert.equal(state.view, 'sessione')
  assert.equal(state.sessionDraft?.highlight, 'Appunto non ancora nel Quaderno')
})

test('ricerca jw.org: prima/cercando/offline/errore/vuoto/risultati sono distinti', () => {
  const base = {
    hasSearched: false,
    loading: false,
    error: '',
    totalCount: 0,
    query: 'preghiera',
    lastQuery: '',
    mode: 'deep',
    searchedMode: 'deep',
  }
  const prima = describeJwSearchState(base)
  assert.equal(prima.kind, 'prima')
  assert.match(prima.message, /Non hai ancora cercato/)
  assert.doesNotMatch(prima.message, /Nessun risultato/)

  assert.equal(describeJwSearchState({ ...base, loading: true }).kind, 'cercando')
  assert.match(
    describeJwSearchState({ ...base, loading: true }).message,
    /Sto cercando su jw\.org/,
  )

  const offline = describeJwSearchState({
    ...base,
    hasSearched: true,
    error: 'Sei offline.',
    errorCode: 'offline',
    lastQuery: 'preghiera',
  })
  assert.equal(offline.kind, 'offline')

  const errore = describeJwSearchState({
    ...base,
    hasSearched: true,
    error: 'Qualcosa non ha funzionato.',
    errorCode: 'server',
    lastQuery: 'preghiera',
  })
  assert.equal(errore.kind, 'errore')

  const vuoto = describeJwSearchState({ ...base, hasSearched: true, lastQuery: 'preghiera' })
  assert.equal(vuoto.kind, 'vuoto')
  assert.match(vuoto.message, /Nessun risultato su jw\.org per «preghiera»/)

  const risultati = describeJwSearchState({
    ...base,
    hasSearched: true,
    totalCount: 3,
    lastQuery: 'preghiera',
  })
  assert.equal(risultati.kind, 'risultati')
  assert.match(risultati.message, /3 risultati/)

  const cambiata = describeJwSearchState({
    ...base,
    hasSearched: true,
    totalCount: 3,
    query: 'fede',
    lastQuery: 'preghiera',
  })
  assert.equal(cambiata.kind, 'da-rilanciare')

  // Ogni modalità si spiega in italiano semplice.
  for (const mode of JW_SEARCH_MODES) {
    assert.ok(mode.label.length > 2, mode.id)
    assert.ok(mode.help.length > 20, mode.id)
  }
})

test('errori tecnici diventano italiano semplice, quelli chiari restano', () => {
  // «Failed to fetch» con rete presente non è mancanza di connessione:
  // può essere un blocco del browser o il servizio che non risponde.
  assert.match(
    toSimpleError(new Error('TypeError: Failed to fetch'), 'Non riuscito.'),
    /non risponde/,
  )
  assert.match(toSimpleError(new Error('HTTP 503'), 'Non riuscito.'), /non risponde/)
  assert.match(toSimpleError(new Error('429 quota exceeded'), 'Non riuscito.'), /al limite/)
  assert.equal(
    toSimpleError(new Error('Something went wrong in the pipeline'), 'Esportazione non riuscita.'),
    'Esportazione non riuscita.',
  )
  assert.equal(
    toSimpleError(new Error('Controlla la connessione e riprova tra poco.'), 'Altro.'),
    'Controlla la connessione e riprova tra poco.',
  )
  assert.equal(toSimpleError(null, 'Non riuscito. Riprova.'), 'Non riuscito. Riprova.')
})

test('ricerca globale: obiettivo separato, ministero scheda/nota distinti', () => {
  const index = indexStudies({
    topics: [],
    sessions: [],
    resources: [],
    searches: [],
    decisions: [
      {
        id: 'dec-1',
        title: 'Nuovo impegno',
        context: '',
        priorities: [],
        pros: [],
        cons: [],
        conclusion: '',
        prayerNotes: '',
        relatedResources: [],
        goals: [{ id: 'goal-1', title: 'Pregare ogni mattina', done: false }],
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      } as never,
    ],
    ministryCards: [
      { id: 'card-1', title: 'Scheda preghiera', questions: '', verses: '', visitNotes: '', createdAt: '2026-12-01T10:00:00.000Z' } as never,
    ],
    ministryNotes: [
      { id: 'note-1', title: 'Visita a casa', topic: '', content: '', resources: [], createdAt: '2026-12-01T10:00:00.000Z' } as never,
    ],
  })
  const obiettivo = index.find((item) => item.kind === 'obiettivo')
  assert.ok(obiettivo, 'obiettivo indicizzato a parte')
  assert.equal(obiettivo.id, 'goal-1')
  assert.equal(obiettivo.decisionId, 'dec-1')
  const decisione = index.find((item) => item.kind === 'decisione')
  assert.ok(
    !decisione?.texts.join(' ').includes('Pregare ogni mattina'),
    'obiettivo non duplicato nei testi della decisione',
  )
  assert.equal(index.find((item) => item.id === 'card-1')?.ministryKind, 'scheda')
  assert.equal(index.find((item) => item.id === 'note-1')?.ministryKind, 'nota')
})

test('ricerca globale: ogni tipo ha vista, etichetta e id target', () => {
  const kinds: StudySearchKind[] = [
    'quaderno',
    'percorso',
    'sessione',
    'materiale',
    'ricerca',
    'lettura',
    'decisione',
    'obiettivo',
    'discorso',
    'ministero',
    'video',
    'programma',
  ]
  for (const kind of kinds) {
    const landing = landingForResult(
      { id: 'x1', kind, title: 'Prova', date: '', texts: [] },
      'req-1',
    )
    assert.equal(landing.targetId, `studio-search-${kind}-x1`)
    assert.equal(landing.targetId, searchTargetId(kind, 'x1'))
    assert.ok(landing.viewLabel.length > 2, kind)
    assert.match(landingMessage(landing, true), /^Aperto in /)
    assert.match(landingMessage(landing, false), /Non ho trovato/)
  }
  // Il percorso sta in Argomenti, non più in Studio.
  assert.equal(
    landingForResult({ id: 'p', kind: 'percorso', title: 'P', date: '', texts: [] }, 'r').view,
    'argomenti',
  )
})

test('ricerca globale: id target presenti nelle viste di destinazione', () => {
  const expectations: Array<[string, string]> = [
    ['src/views/StudioView.tsx', 'studio-search-quaderno-'],
    ['src/components/StudyPathsPanel.tsx', 'studio-search-percorso-'],
    ['src/views/DiarioView.tsx', 'studio-search-sessione-'],
    ['src/views/SalvatiView.tsx', 'studio-search-materiale-'],
    ['src/views/SalvatiView.tsx', 'studio-search-ricerca-'],
    ['src/views/LettureBibbiaView.tsx', 'studio-search-lettura-'],
    ['src/views/DecisioniView.tsx', 'studio-search-decisione-'],
    ['src/views/ObiettiviDecisioniView.tsx', 'studio-search-obiettivo-'],
    ['src/views/DiscorsoView.tsx', 'studio-search-discorso-'],
    ['src/views/MinisteroView.tsx', 'studio-search-ministero-'],
    ['src/components/MinistryCardsPanel.tsx', 'studio-search-ministero-'],
    ['src/views/VideoStudioView.tsx', 'studio-search-video-'],
    ['src/components/ScheduleNextStudy.tsx', 'studio-search-programma-'],
  ]
  for (const [file, marker] of expectations) {
    assert.ok(read(file).includes(marker), `${file} contiene ${marker}`)
  }
  const app = read('src/App.tsx')
  assert.ok(app.includes('search-landing-highlight'), 'evidenziazione atterraggio')
  assert.ok(app.includes('landingMessage'), 'messaggio «Aperto in …»')
})

test('eliminazioni incluse: conferma o annulla, mai silenziose', () => {
  const checks: Array<[string, string[]]> = [
    // Obiettivi: conferma + annulla.
    ['src/views/ObiettiviDecisioniView.tsx', ['confirmInApp', 'showUndoToast']],
    // Letture: elimina percorso con conferma + annulla.
    ['src/views/LettureBibbiaView.tsx', ['confirmInApp', 'showUndoToast']],
    // Da leggere: rimozione singola con annulla.
    ['src/views/SalvatiView.tsx', ['showUndoToast']],
    // Argomenti: archivia con conferma + annulla.
    ['src/views/ArgomentiView.tsx', ['confirmInApp', 'showUndoToast']],
    // Ministero: elimina nota visita con conferma + annulla.
    ['src/views/MinisteroView.tsx', ['confirmInApp', 'showUndoToast']],
    // Programma studio: elimina con conferma + annulla e testo visibile.
    ['src/components/ScheduleNextStudy.tsx', ['confirmInApp', 'showUndoToast', 'Elimina']],
    // Quaderno: piccole eliminazioni con annulla.
    ['src/views/StudioView.tsx', ['showUndoToast']],
  ]
  for (const [file, markers] of checks) {
    const source = read(file)
    for (const marker of markers) {
      assert.ok(source.includes(marker), `${file} contiene ${marker}`)
    }
  }
})

test('stato elaborazione in pagina: busy, errore con Riprova, salvato dichiarato', () => {
  const views = [
    'src/views/StudioView.tsx',
    'src/views/ArgomentiView.tsx',
    'src/views/LettureBibbiaView.tsx',
    'src/views/DecisioniView.tsx',
    'src/views/DiscorsoView.tsx',
    'src/views/VideoStudioView.tsx',
    'src/views/PdfJwpubView.tsx',
    'src/views/AssistenteView.tsx',
    'src/views/DiarioView.tsx',
  ]
  for (const file of views) {
    const source = read(file)
    assert.ok(source.includes('BusyStatus'), `${file}: stato in pagina`)
    assert.ok(source.includes('ErrorRetry'), `${file}: errore con Riprova`)
    assert.ok(source.includes('Sto preparando'), `${file}: testo busy chiaro`)
  }
  // Salvataggio automatico dichiarato dove prima era ambiguo.
  for (const file of [
    'src/views/StudioView.tsx',
    'src/views/DecisioniView.tsx',
    'src/views/ObiettiviDecisioniView.tsx',
    'src/views/DiscorsoView.tsx',
  ]) {
    assert.ok(read(file).includes('SavedNote'), `${file}: «Salvato» dichiarato`)
  }
  // Assistente: errore fuori cronologia, non messaggio permanente.
  const assistente = read('src/views/AssistenteView.tsx')
  assert.ok(assistente.includes('sendError'), 'errore assistente transitorio')
  assert.ok(assistente.includes('Riprova l’ultima domanda'))
  // PDF: stesso file riselezionato riparte (input azzerato).
  assert.ok(read('src/views/PdfJwpubView.tsx').includes("value = ''"), 'input PDF azzerato')
  // Voce sessione: pulsanti con testo visibile, non nascosti.
  const voice = read('src/components/VoiceSessionPanel.tsx')
  assert.ok(voice.includes('Ascolta il passo'))
  assert.ok(voice.includes('Detta gli appunti'))
  assert.ok(voice.includes('Ferma la voce'))
  // Programma studio: «Modifica» porta al form con focus.
  const schedule = read('src/components/ScheduleNextStudy.tsx')
  assert.ok(schedule.includes('scrollIntoView'), 'modifica programma: scroll al form')
  assert.ok(schedule.includes('focus('), 'modifica programma: focus al form')
})
