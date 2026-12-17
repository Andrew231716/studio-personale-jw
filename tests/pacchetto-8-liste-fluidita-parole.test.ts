import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { JSDOM } from 'jsdom'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { LIST_PAGE_SIZE, groupByMonth, pageOf } from '../src/lib/listPage.ts'
import {
  addDaysToKey,
  formatItalianDate,
  isDueSoon,
  localDateKey,
} from '../src/lib/goalDates.ts'

/**
 * Pacchetto 8 «Liste, fluidità e parole semplici»: niente tetti
 * silenziosi sui dati, liste lunghe a pagine con «Mostra altri»,
 * mesi del Diario richiudibili, Da leggere con salvati prima e
 * ricerca chiusa, obiettivi con date italiane e finestra di 7
 * giorni, nomi del menu uguali ai titoli, parole semplici.
 */

const memoryStorage = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, value: string) => memoryStorage.set(key, value),
  removeItem: (key: string) => memoryStorage.delete(key),
}
const { useAppStore, VIEW_LABELS } = await import('../src/store/useAppStore.ts')
const { buildBackup, mergeBackup } = await import('../src/lib/backup.ts')
const { normalizeMinistryCards } = await import('../src/lib/ministryCards.ts')
const { normalizeStudyPaths } = await import('../src/lib/studyPaths.ts')
const { normalizeDiscourseTrials } = await import('../src/lib/discourseTrials.ts')
const { normalizeReviewProgress } = await import('../src/lib/review.ts')

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const iso = (day: number) =>
  new Date(Date.UTC(2026, 0, 1 + day)).toISOString()

function resetStore() {
  useAppStore.setState({
    topics: [],
    decisions: [],
    sessionLogs: [],
    schedules: [],
    savedResources: [],
    savedSearches: [],
    bibleReadingPlans: [],
    ministryNotes: [],
    ministryCards: [],
    studyPaths: [],
    discourseTrials: [],
    reviewProgress: [],
    savedVideoTranscripts: [],
    aiMessages: [],
    trash: [],
  } as never)
}

test('tetti silenziosi rimossi: creare oltre il vecchio limite non cancella il più vecchio', () => {
  resetStore()
  const store = useAppStore.getState()

  for (let i = 0; i < 55; i += 1) {
    store.pushMinistryNote({
      id: `nota-${i}`,
      kind: 'presentazione',
      topic: `Tema ${i}`,
      title: `Nota visita ${i}`,
      content: 'Appunti',
      resources: [],
      createdAt: iso(i),
      updatedAt: iso(i),
    } as never)
  }
  assert.equal(useAppStore.getState().ministryNotes.length, 55, 'note Ministero oltre 50')
  assert.ok(
    useAppStore.getState().ministryNotes.some((n) => n.id === 'nota-0'),
    'la nota più vecchia resta',
  )

  for (let i = 0; i < 205; i += 1) {
    store.saveResource(
      {
        id: `mat-${i}`,
        title: `Materiale ${i}`,
        url: `https://www.jw.org/it/materiale-${i}/`,
        kind: 'article',
        notes: '',
      } as never,
      undefined,
    )
  }
  assert.equal(useAppStore.getState().savedResources.length, 205, 'materiali oltre 200')
  assert.ok(useAppStore.getState().savedResources.some((r) => r.id === 'mat-0'))

  for (let i = 0; i < 55; i += 1) {
    store.pushBibleReadingPlan({
      id: `piano-${i}`,
      title: `Piano ${i}`,
      kind: 'tema',
      query: 'Tema',
      plan: '',
      resources: [],
      scriptures: [],
      createdAt: iso(i),
      updatedAt: iso(i),
    } as never)
  }
  assert.equal(useAppStore.getState().bibleReadingPlans.length, 55, 'piani oltre 50')

  for (let i = 0; i < 105; i += 1) {
    store.addMinistryCard({
      id: `scheda-${i}`,
      title: `Scheda ${i}`,
      questions: '',
      verses: '',
      visitNotes: '',
      createdAt: iso(i),
      updatedAt: iso(i),
    } as never)
  }
  assert.equal(useAppStore.getState().ministryCards.length, 105, 'schede oltre 100')

  for (let i = 0; i < 45; i += 1) {
    store.saveVideoTranscript({
      id: `video-${i}`,
      title: `Video ${i}`,
      lank: `lank-${i}`,
      sourceUrl: 'https://www.jw.org/',
      language: 'I',
      rangeStartSec: 0,
      rangeEndSec: 60,
      transcript: 'Testo',
    } as never)
  }
  assert.equal(useAppStore.getState().savedVideoTranscripts.length, 45, 'trascrizioni oltre 40')

  for (let i = 0; i < 105; i += 1) store.saveSearch(`ricerca ${i}`)
  assert.equal(useAppStore.getState().savedSearches.length, 105, 'ricerche oltre 100')

  for (let i = 0; i < 55; i += 1) {
    store.addSchedule({
      id: `prog-${i}`,
      title: `Studio ${i}`,
      topicId: null,
      topicTitle: '',
      startsAt: iso(i),
      durationMinutes: 30,
      reminderMinutes: 15,
      notes: '',
      createdAt: iso(i),
    } as never)
  }
  assert.equal(useAppStore.getState().schedules.length, 55, 'programma oltre 50')

  // Sessioni Diario oltre 100: completarne una nuova non butta la più vecchia.
  useAppStore.setState({
    sessionLogs: Array.from({ length: 100 }, (_, i) => ({
      id: `sess-${i}`,
      topicId: null,
      topicTitle: `Sessione ${i}`,
      completedAt: iso(i),
      goal: '',
      highlight: '',
      keyVerse: '',
      practice: '',
      gratitude: '',
      minutesSpent: 10,
    })),
    sessionDraft: {
      topicId: null,
      step: 0,
      prayer: '',
      goal: 'Nuova',
      resourceTitle: '',
      resourceUrl: '',
      highlight: '',
      keyVerse: '',
      reflection: '',
      question: '',
      answer: '',
      practice: '',
      gratitude: '',
      startedAt: new Date().toISOString(),
      minutesSpent: 5,
    },
  } as never)
  useAppStore.getState().completeSession()
  assert.equal(useAppStore.getState().sessionLogs.length, 101, 'sessioni oltre 100')
  assert.ok(useAppStore.getState().sessionLogs.some((s) => s.id === 'sess-0'))
})

test('normalizzatori e unione copia di sicurezza senza tetti', () => {
  const cards = normalizeMinistryCards(
    Array.from({ length: 130 }, (_, i) => ({
      id: `c-${i}`,
      title: `Scheda ${i}`,
      questions: '',
      verses: '',
      visitNotes: '',
      createdAt: iso(i),
      updatedAt: iso(i),
    })),
  )
  assert.equal(cards.length, 130)
  const paths = normalizeStudyPaths(
    Array.from({ length: 60 }, (_, i) => ({
      id: `p-${i}`,
      title: `Percorso ${i}`,
      theme: '',
      topicId: null,
      weeks: 4,
      steps: [],
      finalReflection: '',
      createdAt: iso(i),
      updatedAt: iso(i),
    })),
  )
  assert.equal(paths.length, 60)
  const trials = normalizeDiscourseTrials(
    Array.from({ length: 110 }, (_, i) => ({
      id: `t-${i}`,
      discourseId: 'd1',
      discourseTitle: 'Discorso',
      sections: [],
      totalSeconds: 60,
      targetSeconds: 0,
      words: 10,
      wordsPerMinute: 100,
      pauses: 0,
      feedback: [],
      createdAt: iso(i),
      updatedAt: iso(i),
    })),
  )
  assert.equal(trials.length, 110)
  const review = normalizeReviewProgress(
    Array.from({ length: 450 }, (_, i) => ({
      sessionLogId: `s-${i}`,
      kind: i % 2 === 0 ? 'punto' : 'versetto',
      stage: 0,
      dueAt: iso(i),
      createdAt: iso(i),
      updatedAt: iso(i),
    })),
  )
  assert.equal(review.length, 450)

  resetStore()
  const backup = buildBackup()
  backup.data.ministryNotes = Array.from({ length: 70 }, (_, i) => ({
    id: `bn-${i}`,
    kind: 'presentazione',
    topic: 'Tema',
    title: `Nota ${i}`,
    content: '',
    resources: [],
    createdAt: iso(i),
    updatedAt: iso(i),
  })) as never
  backup.data.sessionLogs = Array.from({ length: 130 }, (_, i) => ({
    id: `bs-${i}`,
    topicId: null,
    topicTitle: `Sessione ${i}`,
    completedAt: iso(i),
    goal: '',
    highlight: '',
    keyVerse: '',
    practice: '',
    gratitude: '',
    minutesSpent: 5,
  })) as never
  backup.data.savedResources = Array.from({ length: 230 }, (_, i) => ({
    id: `bm-${i}`,
    title: `Materiale ${i}`,
    url: `https://www.jw.org/it/m-${i}/`,
    kind: 'article',
    notes: '',
    savedAt: iso(i),
  })) as never
  backup.data.aiMessages = Array.from({ length: 250 }, (_, i) => ({
    id: `ai-${i}`,
    role: 'user',
    content: `Messaggio ${i}`,
    createdAt: iso(i),
  })) as never
  mergeBackup(backup)
  const state = useAppStore.getState()
  assert.equal(state.ministryNotes.length, 70, 'unione note senza tetto 50')
  assert.equal(state.sessionLogs.length, 130, 'unione sessioni senza tetto 100')
  assert.equal(state.savedResources.length, 230, 'unione materiali senza tetto 200')
  assert.equal(state.aiMessages.length, 250, 'unione messaggi senza tetto 200')
})

test('liste a pagine e mesi del Diario in ora locale', () => {
  const items = Array.from({ length: 55 }, (_, i) => i)
  assert.deepEqual(pageOf(items, LIST_PAGE_SIZE).visible.length, 20)
  assert.equal(pageOf(items, LIST_PAGE_SIZE).remaining, 35)
  assert.equal(pageOf(items, 60).remaining, 0)

  const groups = groupByMonth(
    [
      { id: 'a', at: '2026-12-01T00:30:00' },
      { id: 'b', at: '2026-11-30T23:30:00' },
      { id: 'c', at: '2026-12-17T10:00:00' },
    ],
    (item) => item.at,
  )
  assert.deepEqual(groups.map((g) => g.key), ['2026-12', '2026-11'])
  assert.equal(groups[0].label, 'dicembre 2026')
  assert.deepEqual(groups[0].items.map((i) => i.id), ['a', 'c'])
})

test('obiettivi: finestra vera di 7 giorni, giorno locale, data italiana', () => {
  const today = '2026-12-17'
  assert.equal(isDueSoon('2026-12-10', today), true, 'scaduto resta in scadenza')
  assert.equal(isDueSoon('2026-12-17', today), true, 'oggi')
  assert.equal(isDueSoon('2026-12-24', today), true, 'tra 7 giorni')
  assert.equal(isDueSoon('2026-12-25', today), false, 'tra 8 giorni no')
  assert.equal(isDueSoon(undefined, today), false)
  assert.equal(addDaysToKey('2026-12-31', 7), '2027-01-07')
  assert.equal(formatItalianDate('2027-01-05'), '5 gennaio 2027')
  // Mezzanotte e mezza locale: il giorno è già quello nuovo, non UTC.
  assert.equal(localDateKey(new Date(2026, 11, 18, 0, 30)), '2026-12-18')

  const view = read('src/views/ObiettiviDecisioniView.tsx')
  assert.ok(view.includes('localDateKey()'), 'giorno locale in Obiettivi')
  assert.ok(!view.includes('toISOString().slice(0, 10)'), 'niente giorno UTC')
  assert.ok(view.includes('inlineDraftTitle'), 'bozze dei moduli separate')
  assert.ok(view.includes('Nessun obiettivo in questo filtro'), 'filtro vuoto spiegato')
})

test('nomi del menu uguali ai titoli delle schermate', () => {
  const titles: Record<string, string> = {
    home: 'src/views/HomeView.tsx',
    argomenti: 'src/views/ArgomentiView.tsx',
    sessione: 'src/views/SessioneView.tsx',
    studio: 'src/views/StudioView.tsx',
    diario: 'src/views/DiarioView.tsx',
    pdfJwpub: 'src/views/PdfJwpubView.tsx',
    videoStudio: 'src/views/VideoStudioView.tsx',
    salvati: 'src/views/SalvatiView.tsx',
    lettureBibbia: 'src/views/LettureBibbiaView.tsx',
    ministero: 'src/views/MinisteroView.tsx',
    discorso: 'src/views/DiscorsoView.tsx',
    decisioni: 'src/views/DecisioniView.tsx',
    obiettiviDecisioni: 'src/views/ObiettiviDecisioniView.tsx',
    assistente: 'src/views/AssistenteView.tsx',
    impostazioni: 'src/views/ImpostazioniView.tsx',
  }
  for (const [view, path] of Object.entries(titles)) {
    const label = VIEW_LABELS[view as keyof typeof VIEW_LABELS]
    const source = read(path)
    assert.ok(
      source.includes(`>${label}<`) || source.includes(`>${label}</`),
      `${path}: titolo «${label}» uguale alla voce di menu`,
    )
  }
  // Le 5 voci principali restano quelle concordate.
  const nav = read('src/lib/navGroups.ts')
  for (const label of ['Oggi', 'Studia', 'Quaderno', 'Prepara', 'Altro']) {
    assert.ok(nav.includes(`label: '${label}'`), `voce menu ${label}`)
  }
  // Intestazione non fissa su telefono, barra selezione sopra il menu.
  const css = read('src/index.css')
  assert.match(css, /Pacchetto 8[\s\S]*\.sidebar \{\s*position: static;/)
  assert.match(css, /\.selection-bar \{[\s\S]*?position: fixed;[\s\S]*?bottom: calc\(74px/)
})

test('parole semplici: niente gergo visibile, eccezioni spiegate', () => {
  const files = [
    ...readdirSync(join(root, 'src/views')).map((f) => `src/views/${f}`),
    ...readdirSync(join(root, 'src/components')).map((f) => `src/components/${f}`),
  ].filter((f) => f.endsWith('.tsx'))
  const banned = [
    'Highlight',
    'Provider preferito',
    'Whisper',
    'Tagline',
    'Nome brand',
    'Outline predica',
    'checklist',
    'Trascina qui',
    'singola query',
    'JWPUB',
    'a sinistra',
    'Il testo lo leggi su jw.org',
    'Testo discorso',
    'Salva / condividi backup',
    '(JSON)',
    'file .ics',
    'codice lank',
    'in cache',
    'cache rapida',
    'Sync cloud',
    'Oggi (Home)',
  ]
  for (const path of files) {
    const source = read(path)
    for (const word of banned) {
      assert.ok(!source.includes(word), `${path}: niente «${word}» visibile`)
    }
    // Errori grezzi mai in pagina in Impostazioni/TranscriptKaraoke.
    if (path.includes('Impostazioni') || path.includes('TranscriptKaraoke')) {
      assert.ok(!source.includes('e instanceof Error ? e.message'), `${path}: errori semplici`)
      assert.ok(!source.includes('${e.message}'), `${path}: errori semplici`)
    }
  }
  // Eccezioni motivate: backup spiegato una volta, pulsante iPhone
  // con il suo nome vero, PDF/EPUB spiegati in italiano.
  assert.ok(read('src/views/ImpostazioniView.tsx').includes('Copia di sicurezza (backup)'))
  assert.ok(read('src/components/PwaInstallHint.tsx').includes('Aggiungi a Home'))
  assert.ok(read('src/components/PwaInstallHint.tsx').includes('nome del pulsante di iPhone'))
  const pdf = read('src/views/PdfJwpubView.tsx')
  assert.ok(pdf.includes('libro elettronico'), 'EPUB spiegato')
  assert.ok(pdf.includes('da stampare o condividere'), 'PDF spiegato')
  assert.ok(
    read('src/components/MinistryCardsPanel.tsx').includes('La scrittura la leggi su jw.org'),
    'Scrittura con la parola giusta',
  )
})

// --- Render vero a 390px con liste popolate ---
let bundle = ''
let outDir = ''
before(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'jw-studio-p8-'))
  await build({
    configFile: false,
    root,
    logLevel: 'error',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      lib: {
        entry: join(root, 'tests/e2e-entry.tsx'),
        formats: ['iife'],
        name: 'JwStudioTest',
        fileName: () => 'app.js',
      },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  bundle = readFileSync(join(outDir, 'app.js'), 'utf8')
})
after(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true })
})

async function waitFor(window: Window, check: () => boolean, label: string) {
  for (let i = 0; i < 120; i += 1) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.fail(
    `attesa scaduta: ${label}. Pagina: ${(window.document.body.textContent || '').slice(0, 800)}`,
  )
}

test('render 390px liste popolate: Ministero, Diario, Da leggere a pagine', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://jw-studio.example/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  })
  const { window } = dom
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true })
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        onchange: null,
        dispatchEvent: () => false,
      }) as MediaQueryList)
  window.scrollTo = () => {}
  window.fetch = () =>
    Promise.resolve(
      new window.Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:test'
  if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {}
  class ObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  ;(window as unknown as Record<string, unknown>).ResizeObserver = ObserverStub
  ;(window as unknown as Record<string, unknown>).IntersectionObserver = ObserverStub
  const text = () => window.document.body.textContent || ''
  const nodes = () => window.document.querySelectorAll('*').length

  const cards = Array.from({ length: 60 }, (_, i) => ({
    id: `card-${i}`,
    title: `Scheda numero ${i}`,
    points: 'Punto',
    questions: 'Domanda?',
    verses: 'Salmo 34:18',
    visitNotes: '',
    createdAt: iso(i),
    updatedAt: iso(100 - i),
  }))
  const sessions = Array.from({ length: 120 }, (_, i) => {
    const month = i < 30 ? 11 : i < 70 ? 10 : 9
    return {
      id: `sess-${i}`,
      topicId: null,
      topicTitle: `Sessione numero ${i}`,
      completedAt: new Date(2026, month, 1 + (i % 27), 10).toISOString(),
      goal: 'Obiettivo',
      highlight: 'Colpito',
      keyVerse: 'Salmo 34:18',
      practice: 'Pregare',
      gratitude: '',
      minutesSpent: 15,
    }
  })
  const saved = Array.from({ length: 80 }, (_, i) => ({
    id: `saved-${i}`,
    title: `Materiale numero ${i}`,
    url: `https://www.jw.org/it/m-${i}/`,
    kind: 'article',
    notes: '',
    savedAt: iso(i),
    studied: i % 2 === 0,
  }))
  window.localStorage.setItem(
    'studio-personale-jw-v1',
    JSON.stringify({
      state: {
        view: 'ministero',
        settings: { welcomeGuideDone: true },
        ministryCards: cards,
        sessionLogs: sessions,
        savedResources: saved,
        savedSearches: [],
        topics: [],
        decisions: [],
        trash: [],
      },
      version: 0,
    }),
  )
  try {
  window.eval(bundle)
  const jw = (window as unknown as { __jwTest: { store: typeof useAppStore } }).__jwTest

  // Ministero: 60 schede, a schermo una pagina + ricerca schede.
  await waitFor(window, () => text().includes('Cerca tra le tue schede (60)'), 'Ministero popolato')
  const cardButtons = window.document.querySelectorAll('.ministry-card-list > button')
  assert.ok(cardButtons.length <= LIST_PAGE_SIZE + 1, `schede a schermo: ${cardButtons.length}`)
  assert.ok(text().includes('Mostra altre schede (40 ancora)'), 'Mostra altri schede')
  assert.ok(nodes() < 2600, `nodi Ministero contenuti: ${nodes()}`)
  const search = window.document.querySelector('#mincard-search') as HTMLInputElement
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(search, 'Scheda numero 59')
  search.dispatchEvent(new window.Event('input', { bubbles: true }))
  await waitFor(
    window,
    () => window.document.querySelectorAll('.ministry-card-list > button').length <= 2,
    'ricerca schede filtra',
  )

  // Diario: mesi richiudibili, solo il recente aperto e a pagine.
  jw.store.setState({ view: 'diario' } as never)
  await waitFor(window, () => text().includes('dicembre 2026'), 'Diario popolato')
  const articles = window.document.querySelectorAll('article.list-item')
  assert.ok(articles.length <= LIST_PAGE_SIZE, `sessioni a schermo: ${articles.length}`)
  assert.ok(text().includes('novembre 2026'), 'mese vecchio presente ma chiuso')
  assert.ok(!text().includes('Sessione numero 119'), 'sessione di ottobre non disegnata')
  assert.ok(nodes() < 2600, `nodi Diario contenuti: ${nodes()}`)
  const november = window.document.querySelector(
    'section[aria-label="Sessioni di novembre 2026"] > button',
  ) as HTMLButtonElement
  assert.ok(november, 'pulsante mese novembre')
  assert.equal(november.getAttribute('aria-expanded'), 'false', 'novembre chiuso di partenza')
  november.click()
  await waitFor(
    window,
    () => november.getAttribute('aria-expanded') === 'true',
    'novembre aperto dopo il tocco',
  )
  await waitFor(
    window,
    () =>
      (window.document.querySelector(
        'section[aria-label="Sessioni di novembre 2026"]',
      )?.textContent || '').includes('Sessione numero 53'),
    'mese aperto a richiesta',
  )

  // Da leggere: salvati prima, ricerca chiusa, barra selezione fissa.
  jw.store.setState({ view: 'salvati' } as never)
  await waitFor(window, () => text().includes('Materiale salvato (80)'), 'Da leggere popolato')
  const items = window.document.querySelectorAll('.list-item')
  assert.ok(items.length <= LIST_PAGE_SIZE, `materiali a schermo: ${items.length}`)
  assert.ok(text().includes('Mostra altri materiali (60 ancora)'))
  assert.ok(text().includes('Apri la ricerca su jw.org'), 'ricerca chiusa di partenza')
  assert.ok(!text().includes('Tema o versetto'), 'campo ricerca jw.org non disegnato')
  assert.ok(text().includes('Letto ✓'), 'badge letto visibile')
  assert.ok(nodes() < 2600, `nodi Da leggere contenuti: ${nodes()}`)
  const firstCheckbox = window.document.querySelector(
    '.list-item input[type="checkbox"]',
  ) as HTMLInputElement
  firstCheckbox.click()
  await waitFor(window, () => Boolean(window.document.querySelector('.selection-bar')), 'barra selezione')
  assert.ok(text().includes('1 selezionati'), 'conteggio selezione nella barra')
  } finally {
    window.close()
  }
})
