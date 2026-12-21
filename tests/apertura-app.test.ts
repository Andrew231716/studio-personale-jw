import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { before, after } from 'node:test'
import { JSDOM } from 'jsdom'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Test di apertura veri (proposta 19): l'app viene compilata e aperta
 * in una pagina con schermo da iPhone (390×844), con dati campione,
 * e guidata toccando i pulsanti veri. Gira dentro `npm test`, quindi
 * anche nella CI esistente, senza scaricare browser.
 */

const root = join(import.meta.dirname, '..')
let bundle = ''
let outDir = ''

before(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'jw-studio-e2e-'))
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

const topic = {
  id: 'topic-e2e',
  title: 'La preghiera',
  interest: 'Pregare con fiducia',
  status: 'in_corso',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
  objectives: ['Capire come pregare con fiducia'],
  reflections: [],
  questions: [{ id: 'q1', question: 'Cosa imparo su Geova?', answer: '' }],
  practices: [{ id: 'p1', action: 'Pregare ogni mattina', tried: false, outcome: '' }],
  resources: [],
  schedule: { days: ['lun'], minutesPerSession: 25, notes: '' },
}

const decision = {
  id: 'decision-e2e',
  title: 'Accettare un nuovo impegno',
  context: 'Mi è stato chiesto un impegno in più.',
  scale: 'piccola',
  status: 'in_valutazione',
  priorities: [{ id: 'pri1', label: 'Famiglia', weight: 8, note: '' }],
  pros: ['Aiuta altri'],
  cons: ['Meno tempo libero'],
  linkedTopicIds: [topic.id],
  relatedResources: [],
  conclusion: '',
  prayerNotes: '',
  chosenDecision: '',
  honestMotivations: '',
  conclusionsSummary: '',
  nextStepsPlan: '',
  goals: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
}

const readingPlan = {
  id: 'plan-e2e',
  title: 'La vita di Rut',
  kind: 'personaggio',
  query: 'Rut',
  plan: 'Introduzione\nLa storia di Rut.\nPassi di lettura\n- Rut 1\n- Rut 2\n- Rut 3\nDomande\n- Cosa imparo sulla lealtà?',
  resources: [],
  scriptures: [],
  reflections: [],
  blurb: 'Lealtà e amore',
  createdAt: '2026-12-01T10:00:00.000Z',
}

function openApp(seedData = true, seedSettings?: Record<string, unknown>) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://jw-studio.example/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
  })
  const { window } = dom
  // Schermo iPhone
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true })
  window.matchMedia =
    window.matchMedia ||
    ((query: string) => ({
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
  ;(window as unknown as Record<string, unknown>).__printed = false
  window.print = () => {
    ;(window as unknown as Record<string, unknown>).__printed = true
  }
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

  // Dati campione salvati, come sul telefono di Andrea. Uno studio di
  // due giorni fa fa comparire il ripasso gentile in Home.
  const oldLog = {
    id: 'sess-vecchia',
    topicId: topic.id,
    topicTitle: 'La preghiera',
    completedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    goal: '',
    highlight: 'Geova ascolta con amore',
    keyVerse: 'Salmo 65:2',
    practice: '',
    gratitude: '',
    minutesSpent: 20,
  }
  if (seedData) window.localStorage.setItem(
    'studio-personale-jw-v1',
    JSON.stringify({
      state: {
        view: 'home',
        topics: [topic],
        activeTopicId: topic.id,
        decisions: [decision],
        activeDecisionId: decision.id,
        bibleReadingPlans: [readingPlan],
        trash: [],
        sessionLogs: [oldLog],
        ...(seedSettings ? { settings: seedSettings } : {}),
      },
      version: 0,
    }),
  )
  window.eval(bundle)
  return dom
}

async function waitFor(window: Window, check: () => boolean, what: string) {
  for (let i = 0; i < 100; i++) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(
    `Non trovato: ${what}. Pagina: ${window.document.body.textContent?.slice(0, 600)}`,
  )
}

function text(window: Window) {
  return window.document.body.textContent || ''
}

async function clickButton(window: Window, label: string) {
  let button: HTMLButtonElement | undefined
  await waitFor(
    window,
    () => {
      button = [...window.document.querySelectorAll('button')].find((b) =>
        (b.textContent || '').trim().includes(label),
      ) as HTMLButtonElement | undefined
      return Boolean(button && !button.disabled)
    },
    `pulsante «${label}»`,
  )
  button!.click()
}


// Navigazione a 5 voci: tocca il gruppo, poi la sezione nel pannello.
async function clickNav(window: Window, group: string, section?: string) {
  const nav = window.document.querySelector('nav[aria-label="Sezioni principali"]')
  assert.ok(nav, 'menu principale presente')
  const groupButton = [...nav.querySelectorAll('button')].find(
    (b) => (b.textContent || '').trim() === group,
  ) as HTMLButtonElement | undefined
  assert.ok(groupButton, `voce di menu «${group}»`)
  groupButton.click()
  if (!section) return
  await waitFor(
    window,
    () => Boolean(window.document.getElementById('nav-more-panel')),
    `pannello «${group}» aperto`,
  )
  const panel = window.document.getElementById('nav-more-panel')!
  const sectionButton = [...panel.querySelectorAll('button')].find((b) =>
    (b.textContent || '').trim().includes(section),
  ) as HTMLButtonElement | undefined
  assert.ok(sectionButton, `sezione «${section}» nel gruppo «${group}»`)
  sectionButton.click()
}

type JwTest = {
  store: {
    getState: () => Record<string, unknown> & {
      topics: Array<{ id: string; title: string }>
      sessionLogs: unknown[]
      trash: unknown[]
      ministryCards: Array<{ id: string; title: string }>
      decisions: Array<{ id: string; title: string }>
      bibleReadingPlans: Array<{
        id: string
        studyProgress?: { completedReadings?: string[] }
      }>
      reviewProgress: Array<{ stage: number }>
      studyPaths: Array<{ id: string; steps: unknown[] }>
      discourseTrials: unknown[]
      discourseNotes: Array<{
        id: string
        title: string
        durationSeconds?: number
        durationSource?: string
        estimatedMinutes?: number
      }>
      addDiscourseNote: (title?: string) => string
      removeTopic: (id: string) => void
    }
    setState: (patch: Record<string, unknown>) => void
  }
  buildBackup: () => unknown
  parseBackup: (raw: string) => unknown
  applyBackup: (backup: unknown) => void
}

test('apertura su iPhone: Home Oggi, ripasso, sessione, Diario, ministero, cestino, backup', async () => {
  const dom = openApp()
  const { window } = dom
  try {
    // 1. Apertura: Home con scheda «Oggi», niente schermata d'errore.
    await waitFor(window, () => text(window).includes('Oggi'), 'scheda Oggi in Home')
    assert.ok(!text(window).includes('Qualcosa è andato storto'), 'niente ErrorBoundary')
    // Home alleggerita: titolo grande, una scheda Oggi, niente scorciatoie,
    // promemoria backup solo come riga discreta (mai scheda).
    assert.equal(
      window.document.querySelector('h1.page-title')?.textContent?.trim(),
      'Oggi',
      'titolo grande Oggi',
    )
    assert.ok(window.document.querySelector('.today-step'), 'scheda Oggi presente')
    assert.ok(!text(window).includes('Strumenti di studio'), 'scorciatoie via dalla Home')
    assert.ok(!window.document.querySelector('.backup-reminder'), 'backup mai come scheda')
    assert.equal(window.innerWidth, 390)
    // Menu semplice: 5 voci uguali ovunque.
    const navLabels = [
      ...window.document.querySelectorAll('nav[aria-label="Sezioni principali"] > button, nav[aria-label="Sezioni principali"] .nav-group > button'),
    ].map((b) => (b.textContent || '').trim())
    assert.deepEqual(navLabels, ['Oggi', 'Studia', 'Quaderno', 'Prepara', 'Altro'])
    // Proposta 20: Oggi è la porta unica, con ricerca in tutta l'app.
    await waitFor(window, () => text(window).includes('Da dove vuoi partire?'), 'porte in Oggi')
    const doorLabels = [...window.document.querySelectorAll('.home-door strong')].map(
      (b) => (b.textContent || '').trim(),
    )
    assert.deepEqual(doorLabels, ['Studia', 'Quaderno', 'Prepara', 'Altro'], 'quattro porte in Oggi')
    assert.ok(text(window).includes("Cerca in tutta l'app"), 'ricerca unica visibile')
    // Pacchetto 7: le porte sono scorciatoie alle singole sezioni.
    const preparaDoor = [...window.document.querySelectorAll('.home-door')].find((b) =>
      (b.textContent || '').includes('Prepara'),
    ) as HTMLElement
    const ministeroLink = [...preparaDoor.querySelectorAll('button')].find((b) =>
      (b.textContent || '').trim() === 'Ministero',
    ) as HTMLButtonElement
    assert.ok(ministeroLink, 'porta Prepara con scorciatoia Ministero')
    ministeroLink.click()
    await waitFor(window, () => text(window).includes('Torna a Oggi'), 'ritorno a Oggi dalla sezione')
    assert.ok(text(window).includes('Sei in: Ministero'), 'sezione corrente detta in chiaro')
    await clickButton(window, 'Torna a Oggi')
    await waitFor(window, () => text(window).includes('Da dove vuoi partire?'), 'di nuovo in Oggi')

    const jw = (window as unknown as { __jwTest: JwTest }).__jwTest
    assert.ok(jw, 'app montata')
    await waitFor(
      window,
      () => jw.store.getState().topics.some((t) => t.id === topic.id),
      'dati campione caricati',
    )

    // 1b. Ripasso gentile: punto chiave e versetto di due giorni fa.
    await waitFor(window, () => text(window).includes('Ripasso gentile'), 'ripasso in Home')
    await waitFor(
      window,
      () => text(window).includes('Geova ascolta con amore'),
      'punto chiave da ripassare',
    )
    await clickButton(window, 'Lo ricordo')
    await waitFor(
      window,
      () => jw.store.getState().reviewProgress.length === 1,
      'ripasso ricordato salvato',
    )
    assert.equal(jw.store.getState().reviewProgress[0].stage, 1)
    await clickButton(window, 'Da rivedere')
    await waitFor(
      window,
      () => jw.store.getState().reviewProgress.length === 2,
      'ripasso da rivedere salvato',
    )
    assert.ok(
      jw.store.getState().reviewProgress.some((entry) => entry.stage === 0),
      '«Da rivedere» ricomincia da capo e torna domani',
    )

    // 2. Sessione guidata: dal menu Studia, avvio rapido e completamento.
    await clickNav(window, 'Studia', 'Sessione')
    await clickButton(window, 'Sessione rapida')
    for (let i = 0; i < 6; i++) {
      if (text(window).includes('Completa sessione')) break
      await clickButton(window, 'Avanti')
    }
    await clickButton(window, 'Completa sessione')
    await waitFor(
      window,
      () => jw.store.getState().sessionLogs.length === 2,
      'sessione salvata nel Diario (con quella di due giorni fa)',
    )

    // 3. Diario (in Altro): lo studio completato si vede.
    await clickNav(window, 'Altro', 'Diario')
    await waitFor(window, () => text(window).includes('La preghiera'), 'studio nel Diario')
    assert.ok(!text(window).includes('Qualcosa è andato storto'))
    // Diario = solo elenco per data: statistiche e condivisione stanno in Altro.
    assert.ok(!text(window).includes('La tua costanza'), 'costanza fuori dalla pagina Diario')
    assert.ok(!text(window).includes('Condividi una scheda'), 'condivisione fuori dalla pagina Diario')

    // 3b. Ministero a schede: Conversazioni · Visite, una alla volta.
    jw.store.setState({ view: 'ministero' })
    await waitFor(window, () => text(window).includes('Schede conversazione'), 'scheda Conversazioni')
    const ministryTabs = [
      ...window.document.querySelectorAll('.simple-tabs [role="tab"]'),
    ].map((b) => (b.textContent || '').trim())
    assert.deepEqual(ministryTabs, ['Conversazioni', 'Visite'], 'due schede nel Ministero')
    await clickButton(window, 'Visite')
    await waitFor(window, () => text(window).includes('Prepara una visita'), 'scheda Visite')
    await waitFor(window, () => !text(window).includes('Schede conversazione'), 'una scheda alla volta')
    await clickButton(window, 'Conversazioni')
    await waitFor(
      window,
      () => text(window).includes('Schede conversazione'),
      'schede conversazione in Ministero',
    )
    await clickButton(window, 'Perché c’è tanta sofferenza?')
    await waitFor(
      window,
      () => jw.store.getState().ministryCards.length === 1,
      'scheda creata dall’esempio',
    )
    await waitFor(window, () => text(window).includes('Domande frequenti'), 'domande frequenti')
    await waitFor(window, () => text(window).includes('Salmo 34:18'), 'versetto collegato')
    // Pacchetto 3: in Conversazioni i due pulsanti jw.org sono visibili
    // (non nascosti in Altro) e da un link nasce la scheda con sorgente.
    for (const label of ['Da un link jw.org', 'Cerca su jw.org']) {
      const visible = [...window.document.querySelectorAll('button')].some((b) =>
        (b.textContent || '').trim().includes(label),
      )
      assert.ok(visible, `pulsante visibile in Conversazioni: ${label}`)
    }
    ;(window as unknown as Record<string, unknown>).fetch = async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes('/api/jw-resolve')
          ? {
              title: 'Il Regno di Dio',
              snippet: 'Una speranza sicura per il futuro.',
              url: 'https://www.jw.org/it/biblioteca/regno/',
              docid: '1102016000',
              language: 'it',
              kind: 'article',
            }
          : {},
      text: async () => '',
    })
    await clickButton(window, 'Da un link jw.org')
    await waitFor(
      window,
      () => Boolean(window.document.getElementById('mincard-link')),
      'campo link jw.org',
    )
    const linkInput = window.document.getElementById('mincard-link') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set
    setValue?.call(linkInput, 'https://www.jw.org/it/biblioteca/regno/')
    linkInput.dispatchEvent(new window.Event('input', { bubbles: true }))
    await clickButton(window, 'Crea scheda da questo link')
    await waitFor(
      window,
      () => jw.store.getState().ministryCards.length === 2,
      'scheda creata dal link',
    )
    await waitFor(
      window,
      () => text(window).includes('Anteprima da jw.org: Una speranza sicura'),
      'anteprima attribuita nella scheda',
    )
    assert.ok(text(window).includes('Apri su jw.org'), 'link sorgente apribile')
    assert.ok(text(window).includes('Punti principali'), 'punti nella scheda')
    assert.ok(text(window).includes('Scritture collegate'), 'Scritture nella scheda')
    await clickButton(window, 'Modifica')
    await clickButton(window, 'Salva scheda')
    await waitFor(window, () => text(window).includes('Scheda salvata'), 'scheda salvata')
    // Stampa sta in «Altro» (semplificazione priorità 4): prima si apre il menu.
    const altroButton = [...window.document.querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') || '').includes('scheda conversazione'),
    ) as HTMLButtonElement | undefined
    assert.ok(altroButton, 'pulsante Altro della scheda conversazione')
    assert.equal(altroButton.getAttribute('aria-expanded'), 'false', 'Altro chiuso di default')
    altroButton.click()
    await waitFor(
      window,
      () => altroButton.getAttribute('aria-expanded') === 'true',
      'menu Altro aperto',
    )
    await clickButton(window, 'Stampa scheda')
    assert.equal(
      (window as unknown as Record<string, unknown>).__printed,
      true,
      'stampa scheda avviata',
    )
    assert.ok(!text(window).includes('Qualcosa è andato storto'))

    // 3c. Percorso di studio da Argomenti e prova discorso con timer.
    jw.store.setState({ view: 'argomenti' })
    await waitFor(window, () => text(window).includes('Percorsi settimanali'), 'pannello percorso chiuso')
    // Percorsi chiusi e pigri (Pacchetto 8): il corpo nasce solo aprendoli.
    assert.equal(window.document.querySelector('#path-title'), null, 'corpo percorso non disegnato da chiuso')
    const pathsSummary = [...window.document.querySelectorAll('summary')].find(
      (el) => (el.textContent || '').includes('Percorsi settimanali'),
    ) as HTMLElement
    pathsSummary.click()
    await waitFor(window, () => Boolean(window.document.querySelector('#path-title')), 'percorso aperto')
    const pathInput = window.document.querySelector('#path-title') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
    setter?.call(pathInput, 'La preghiera')
    pathInput.dispatchEvent(new window.Event('input', { bubbles: true }))
    await clickButton(window, 'Crea percorso')
    await waitFor(window, () => jw.store.getState().studyPaths.length === 1, 'percorso creato')
    assert.equal(jw.store.getState().studyPaths[0].steps.length, 4)
    await clickButton(window, 'Segna fatta')
    await waitFor(window, () => text(window).includes('1 tappe fatte su 4'), 'prima tappa fatta')
    jw.store.getState().addDiscourseNote('Discorso di prova')
    jw.store.setState({ view: 'discorso' })
    // Discorso in 3 modi: si apre in Scrivi, senza timer né registrazioni.
    await waitFor(window, () => text(window).includes('Scrivi il discorso'), 'modo Scrivi')
    assert.ok(!text(window).includes('Prova con timer'), 'timer fuori dal modo Scrivi')
    assert.ok(!text(window).includes('Detta e registra'), 'registrazione fuori dal modo Scrivi')
    const modeButtons = [
      ...window.document.querySelectorAll('.discourse-mode-switch button'),
    ] as HTMLButtonElement[]
    assert.deepEqual(
      modeButtons.map((b) => (b.textContent || '').trim()),
      ['Scrivi', 'Prova', 'Registra'],
      'tre modi in alto',
    )
    assert.equal(modeButtons[0].getAttribute('aria-pressed'), 'true', 'Scrivi attivo')
    // Durata vera (Pacchetto 2): nuovo discorso senza durata, niente
    // 8:00 inventato; si scrive a mano in minuti/secondi e si svuota.
    assert.ok(text(window).includes('Durata non impostata'), 'durata non impostata')
    assert.ok(!text(window).includes('8:00'), 'niente 8 minuti preimpostati')
    assert.ok(!text(window).includes('Obiettivo totale'), 'niente obiettivo inventato')
    const setInput = (selector: string, value: string) => {
      const input = window.document.querySelector(selector) as HTMLInputElement
      assert.ok(input, `campo ${selector}`)
      const inputSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set
      inputSetter?.call(input, value)
      input.dispatchEvent(new window.Event('input', { bubbles: true }))
    }
    setInput('input[aria-label="Minuti della durata"]', '12')
    setInput('input[aria-label="Secondi della durata"]', '30')
    await waitFor(
      window,
      () =>
        jw.store.getState().discourseNotes.some(
          (item) => item.durationSeconds === 750 && item.durationSource === 'manuale',
        ),
      'durata manuale salvata da sola',
    )
    setInput('input[aria-label="Minuti della durata"]', '')
    setInput('input[aria-label="Secondi della durata"]', '')
    await waitFor(
      window,
      () =>
        jw.store.getState().discourseNotes.every(
          (item) => item.durationSeconds === undefined,
        ),
      'durata svuotata',
    )
    // Copia testo del discorso: senza clipboard (jsdom) apre il
    // fallback col testo selezionato, niente errore tecnico.
    const bodyArea = window.document.querySelector(
      'textarea[aria-label="Testo originale"]',
    ) as HTMLTextAreaElement
    assert.ok(bodyArea, 'editor blocco presente')
    const areaSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )?.set
    areaSetter?.call(bodyArea, 'Geova ci sostiene sempre.')
    bodyArea.dispatchEvent(new window.Event('input', { bubbles: true }))
    await clickButton(window, 'Copia testo del discorso')
    await waitFor(
      window,
      () => text(window).includes('Tieni premuto e tocca Copia'),
      'fallback copia con testo selezionato',
    )
    const fallbackArea = window.document.querySelector(
      'textarea.copy-text-area',
    ) as HTMLTextAreaElement
    assert.ok(fallbackArea, 'pannello fallback presente')
    assert.ok(fallbackArea.value.includes('Discorso di prova'))
    assert.ok(fallbackArea.value.includes('Geova ci sostiene sempre.'))
    // Registra: solo registrazioni e trascrizione.
    modeButtons[2].click()
    await waitFor(window, () => text(window).includes('Detta e registra'), 'modo Registra')
    assert.ok(!text(window).includes('Prova con timer'), 'timer fuori dal modo Registra')
    assert.equal(
      window.localStorage.getItem('jw-discourse-mode'),
      'registra',
      'modo ricordato sul dispositivo',
    )
    // Prova: timer e valutazione, senza editor.
    modeButtons[1].click()
    await waitFor(window, () => text(window).includes('Prova con timer'), 'pannello prova discorso')
    assert.ok(
      text(window).includes('Senza obiettivo'),
      'prova senza obiettivo dichiarata',
    )
    assert.ok(!text(window).includes('Detta e registra'), 'registrazione fuori dal modo Prova')
    await clickButton(window, 'Inizia la prova')
    await clickButton(window, 'Finisci e salva')
    await waitFor(window, () => jw.store.getState().discourseTrials.length === 1, 'prova discorso salvata')
    await waitFor(window, () => text(window).includes('Prove salvate (1)'), 'storico prove')
    assert.ok(!text(window).includes('Qualcosa è andato storto'))

    // 3d. Semplificazioni medie 12–16, toccando i pulsanti veri su iPhone.
    // 12 · Decisioni a passi: uno alla volta, Avanti/Indietro chiari.
    jw.store.setState({ view: 'decisioni' })
    await waitFor(window, () => text(window).includes('Passo 1 di 4'), 'Decisioni passo 1')
    assert.ok(text(window).includes('La scelta'), 'passo Scelta')
    assert.ok(!text(window).includes('Materiali che ti aiutano'), 'materiale non ancora visibile')
    await clickButton(window, 'Avanti: Pro e contro')
    await waitFor(window, () => text(window).includes('Passo 2 di 4'), 'Decisioni passo 2')
    assert.ok(text(window).includes('Priorità'), 'priorità nel passo Pro e contro')
    await clickButton(window, 'Avanti: Materiale')
    await waitFor(
      window,
      () => text(window).includes('Materiali che ti aiutano a scegliere'),
      'Decisioni passo Materiale',
    )
    await clickButton(window, 'Avanti: Conclusione')
    await waitFor(window, () => text(window).includes('Passo 4 di 4'), 'Decisioni passo 4')
    assert.ok(text(window).includes('La decisione che ho preso'), 'conclusione raggiungibile')
    const decisionSteps = [
      ...window.document.querySelectorAll('.simple-steps button'),
    ] as HTMLButtonElement[]
    assert.equal(decisionSteps.length, 4, 'quattro passi toccabili')
    decisionSteps[0].click()
    await waitFor(window, () => text(window).includes('Passo 1 di 4'), 'ritorno alla Scelta')

    // 13 · Quaderno a schede: Obiettivi · Domande · Pratiche (+ Appunti, Materiali).
    jw.store.setState({ view: 'studio' })
    await waitFor(window, () => text(window).includes('Obiettivi'), 'Quaderno aperto')
    const notebookTabButtons = [
      ...window.document.querySelectorAll('.simple-tabs [role="tab"]'),
    ] as HTMLButtonElement[]
    const notebookTabs = notebookTabButtons.map((b) => (b.textContent || '').trim())
    assert.deepEqual(
      notebookTabs,
      ['Obiettivi', 'Domande', 'Pratiche', 'Appunti', 'Materiali'],
      'schede del Quaderno',
    )
    assert.ok(!text(window).includes('Punti di riflessione'), 'una scheda alla volta nel Quaderno')
    notebookTabButtons[1].click()
    await waitFor(window, () => text(window).includes('Punti di riflessione'), 'scheda Domande')
    notebookTabButtons[2].click()
    await waitFor(
      window,
      () => text(window).includes('Cose pratiche da provare'),
      'scheda Pratiche',
    )
    notebookTabButtons[3].click()
    await waitFor(window, () => text(window).includes('Perché mi interessa'), 'scheda Appunti')
    notebookTabButtons[4].click()
    await waitFor(window, () => text(window).includes('Materiale jw.org'), 'scheda Materiali')

    // 15 · Letture pulite: capitolo grande, «Capitolo finito» in basso, piano in Altro.
    jw.store.setState({ view: 'lettureBibbia' })
    await waitFor(window, () => text(window).includes('Capitolo finito'), 'lettura pulita')
    assert.ok(text(window).includes('Capitolo 1 di 3'), 'progresso in una riga')
    assert.ok(text(window).includes('Rut 1'), 'capitolo corrente grande')
    assert.ok(
      !text(window).includes('Piano di lettura (modificabile)'),
      'piano completo fuori dalla lettura pulita',
    )
    await clickButton(window, 'Capitolo finito')
    await waitFor(
      window,
      () =>
        (jw.store.getState().bibleReadingPlans[0].studyProgress?.completedReadings || [])
          .length === 1,
      'capitolo segnato finito e salvato',
    )
    await waitFor(window, () => text(window).includes('Capitolo 2 di 3'), 'capitolo dopo')
    const lettureAltro = [...window.document.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') || '').includes('altre azioni nelle Letture'),
    ) as HTMLButtonElement | undefined
    assert.ok(lettureAltro, 'pulsante Altro nelle Letture')
    lettureAltro.click()
    await clickButton(window, 'Piano di lettura completo')
    await waitFor(
      window,
      () => text(window).includes('Torna alla lettura pulita'),
      'piano completo da Altro',
    )
    assert.ok(text(window).includes('Fonti jw.org'), 'fonti raggiungibili nel piano')

    // 16 · Video e PDF a 3 passi numerati.
    jw.store.setState({ view: 'videoStudio' })
    await waitFor(window, () => text(window).includes('Passo 1 di 3'), 'Video passo 1')
    assert.ok(text(window).includes('Incolla il link'), 'Video: passo 1 numerato')
    assert.ok(text(window).includes('Salva gli appunti'), 'Video: passo 3 numerato')
    jw.store.setState({ view: 'pdfJwpub' })
    await waitFor(window, () => text(window).includes('Tocca per scegliere un PDF'), 'PDF: scelta file')
    assert.ok(text(window).includes('Passo 1 di 3'), 'PDF passo 1')
    assert.ok(text(window).includes('Scegli il file'), 'PDF: passo 1 numerato')
    assert.ok(!text(window).includes('Qualcosa è andato storto'))

    // 4. Cestino: elimino l'argomento, lo ritrovo in Impostazioni e lo ripristino.
    jw.store.getState().removeTopic(topic.id)
    assert.equal(jw.store.getState().topics.length, 0)
    assert.equal(jw.store.getState().trash.length, 1)
    await clickNav(window, 'Altro', 'Impostazioni')
    // Elenco corto: Aspetto / I tuoi dati / Sincronizzazione / Altre impostazioni.
    await waitFor(window, () => text(window).includes('I tuoi dati'), 'elenco corto Impostazioni')
    const settingsEntries = [
      ...window.document.querySelectorAll('.settings-entry strong'),
    ].map((b) => (b.textContent || '').trim())
    assert.deepEqual(
      settingsEntries,
      ['Aspetto', 'I tuoi dati', 'Sincronizzazione', 'Altre impostazioni'],
      'quattro voci in Impostazioni',
    )
    await clickButton(window, 'I tuoi dati')
    await waitFor(window, () => text(window).includes('Cestino'), 'sezione Cestino')
    const cestinoSummary = [...window.document.querySelectorAll('summary')].find(
      (el) => (el.textContent || '').trim() === 'Cestino',
    ) as HTMLElement | undefined
    assert.ok(cestinoSummary, 'riga Cestino apribile')
    cestinoSummary.click()
    await waitFor(window, () => text(window).includes('La preghiera'), 'argomento nel cestino')
    await clickButton(window, 'Ripristina')
    await waitFor(
      window,
      () => jw.store.getState().topics.some((t) => t.id === topic.id),
      'argomento ripristinato',
    )
    assert.equal(jw.store.getState().trash.length, 0)

    // 5. Backup e ripristino: esporto, svuoto, reimporto.
    const backupJson = JSON.stringify(jw.buildBackup())
    assert.ok(backupJson.includes('ministryCards'), 'schede conversazione nel backup')
    assert.ok(backupJson.includes('reviewProgress'), 'ripasso nel backup')
    assert.ok(backupJson.includes('studyPaths'), 'percorsi nel backup')
    assert.ok(backupJson.includes('discourseTrials'), 'prove discorso nel backup')
    assert.ok(backupJson.includes('decisions'), 'decisioni nel backup')
    assert.ok(backupJson.includes('bibleReadingPlans'), 'percorsi di lettura nel backup')
    jw.store.setState({ topics: [], sessionLogs: [], ministryCards: [], reviewProgress: [], studyPaths: [], discourseTrials: [], decisions: [], bibleReadingPlans: [] })
    assert.equal(jw.store.getState().topics.length, 0)
    jw.applyBackup(jw.parseBackup(backupJson))
    assert.ok(
      jw.store.getState().topics.some((t) => t.id === topic.id),
      'argomento tornato dal backup',
    )
    assert.equal(jw.store.getState().sessionLogs.length, 2, 'Diario tornato dal backup')
    assert.equal(jw.store.getState().ministryCards.length, 2, 'schede tornate dal backup')
    assert.ok(
      backupJson.includes('https://www.jw.org/it/biblioteca/regno/'),
      'link sorgente della scheda nel backup',
    )
    assert.equal(jw.store.getState().reviewProgress.length, 2, 'ripasso tornato dal backup')
    assert.equal(jw.store.getState().studyPaths.length, 1, 'percorso tornato dal backup')
    assert.equal(jw.store.getState().discourseTrials.length, 1, 'prova tornata dal backup')
    assert.equal(jw.store.getState().decisions.length, 1, 'decisione tornata dal backup')
    assert.equal(jw.store.getState().bibleReadingPlans.length, 1, 'lettura tornata dal backup')
    assert.equal(
      (jw.store.getState().bibleReadingPlans[0].studyProgress?.completedReadings || []).length,
      1,
      'capitolo finito tornato dal backup',
    )

    // 6. Tutte le sezioni toccate dal cestino si aprono senza errori.
    // Nomi chiari: «Da leggere», mai più «Da studiare».
    jw.store.setState({ view: 'salvati' })
    await waitFor(window, () => text(window).includes('Da leggere'), 'sezione Da leggere')
    assert.ok(!text(window).includes('Da studiare'), 'vecchio nome sparito')
    // Assistente solo chat: esempi a chat vuota, campo grande, niente motore/chiavi.
    jw.store.setState({ view: 'assistente' })
    await waitFor(
      window,
      () => Boolean(window.document.querySelector('textarea.assistant-input')),
      'campo grande Assistente',
    )
    assert.ok(
      text(window).includes('rafforzare la mia fede'),
      'domande esempio a chat vuota',
    )
    assert.ok(!text(window).includes('Motore AI'), 'motore solo in Impostazioni → Altre impostazioni')
    assert.ok(text(window).includes('Contesto:'), 'riga contesto sempre visibile in Assistente')
    assert.ok(text(window).includes('Cambia'), 'contesto cambiabile prima di inviare')
    for (const view of ['argomenti', 'decisioni', 'discorso', 'salvati', 'studio', 'ministero', 'lettureBibbia', 'videoStudio', 'pdfJwpub', 'diario', 'home']) {
      jw.store.setState({ view })
      await new Promise((resolve) => setTimeout(resolve, 250))
      assert.ok(
        !text(window).includes('Qualcosa è andato storto'),
        `sezione ${view} senza schermata d'errore`,
      )
      assert.ok(text(window).trim().length > 50, `sezione ${view} con contenuto`)
    }
  } finally {
    window.close()
  }
})

test('19 · una sola modalità: vecchia preferenza ignorata, niente nascosto', async () => {
  // Seed con la vecchia preferenza «semplice» salvata: deve essere
  // ignorata, senza interruttore e senza funzioni nascoste (390px).
  const dom = openApp(true, { displayMode: 'semplice', welcomeGuideDone: true })
  const { window } = dom
  try {
    const style = window.document.createElement('style')
    style.textContent = readFileSync(join(root, 'src/index.css'), 'utf8')
    window.document.head.appendChild(style)
    await waitFor(
      window,
      () => Boolean(window.document.querySelector('nav[aria-label="Sezioni principali"]')),
      'menu principale',
    )
    await waitFor(window, () => text(window).includes('Lettura del giorno'), 'Home pronta')
    assert.equal(window.innerWidth, 390)
    // Oggi: ultima sessione visibile in «Altre cose di oggi»,
    // programma raggiungibile da Altro chiuso.
    assert.ok(text(window).includes('Altre cose di oggi'), 'altre cose di oggi visibili')
    assert.ok(text(window).includes('Ultima sessione'), 'ultima sessione visibile senza doppioni')
    const homeAltro = [...window.document.querySelectorAll('summary')].find((el) =>
      (el.textContent || '').includes('programma e video recenti'),
    ) as HTMLElement | undefined
    assert.ok(homeAltro, 'Altro di Oggi con programma e video recenti')
    assert.notEqual(window.getComputedStyle(homeAltro!).display, 'none', 'Altro di Oggi visibile')
    await new Promise((resolve) => setTimeout(resolve, 300))
    await clickNav(window, 'Altro', 'Impostazioni')
    await waitFor(window, () => text(window).includes('Altre impostazioni'), 'Impostazioni')
    assert.ok(!text(window).includes('Come vuoi vedere l’app?'), 'nessun interruttore modalità')
    assert.ok(!window.document.querySelector('.display-mode-switch'), 'nessun interruttore nel DOM')
    assert.ok(!window.document.body.classList.contains('mode-semplice'), 'nessuna classe modalità')
    assert.ok(!window.document.body.classList.contains('mode-completa'), 'nessuna classe modalità')
    assert.equal(window.document.body.dataset.displayMode, undefined, 'nessun dataset modalità')
    const altre = [...window.document.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Di solito non serve toccarle'),
    ) as HTMLButtonElement
    assert.ok(altre, 'voce Altre impostazioni presente')
    assert.notEqual(window.getComputedStyle(altre).display, 'none', 'Altre impostazioni visibile')
    // Il tocco cambia davvero schermata: chiavi, funzioni e lingua dentro.
    altre.click()
    await waitFor(window, () => text(window).includes('Funzioni attive'), 'Altre impostazioni aperta')
    assert.ok(text(window).includes('Motore AI, chiavi e voce'), 'chiavi AI raggiungibili')
    assert.ok(text(window).includes('Personalizzazione'), 'lingua raggiungibile')
    await clickButton(window, 'Tutte le impostazioni')
    await waitFor(window, () => text(window).includes('Guida di benvenuto'), 'ritorno elenco')
    assert.ok(!text(window).includes('Guarda il prototipo'), 'prototipo non prominente in elenco')

    // Diario: statistiche/condivisione/export raggiungibili da Altro.
    await clickNav(window, 'Altro', 'Diario')
    await waitFor(window, () => text(window).includes('Sessioni già fatte'), 'Diario aperto')
    const diarioAltro = [...window.document.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') || '').includes('altre azioni nel Diario'),
    ) as HTMLButtonElement
    assert.ok(diarioAltro, 'menu Altro del Diario presente')
    assert.notEqual(window.getComputedStyle(diarioAltro).display, 'none', 'Altro Diario visibile')
    diarioAltro.click()
    await clickButton(window, 'La tua costanza')
    await waitFor(window, () => text(window).includes('Sessioni totali'), 'statistiche Diario visibili')

    const jw = (window as unknown as { __jwTest: JwTest }).__jwTest
    // Video: trascrizioni salvate raggiungibili dal pannello Altro.
    jw.store.setState({
      savedVideoTranscripts: [
        {
          id: 'video-salvato',
          title: 'Video salvato di prova',
          lank: 'pub-test',
          sourceUrl: 'https://www.jw.org/it/biblioteca/video/',
          language: 'I',
          cues: [{ start: '00:00', end: '00:05', text: 'Testo' }],
          transcript: 'Testo della trascrizione salvata',
          timedText: '',
          rangeStartSec: 0,
          rangeEndSec: 5,
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
      view: 'videoStudio',
    })
    await waitFor(
      window,
      () => text(window).includes('trascrizioni salvate e video da scegliere'),
      'pannello trascrizioni salvate',
    )
    const videoSummary = [...window.document.querySelectorAll('summary')].find((el) =>
      (el.textContent || '').includes('trascrizioni salvate'),
    ) as HTMLElement
    assert.notEqual(window.getComputedStyle(videoSummary).display, 'none', 'trascrizioni salvate visibili')
    videoSummary.click()
    await waitFor(window, () => text(window).includes('Video salvato di prova'), 'trascrizione salvata aperta')

    // Discorso: elimina raggiungibile dal pannello Altro.
    const discourseId = jw.store.getState().addDiscourseNote('Discorso di prova')
    assert.ok(discourseId, 'discorso creato')
    jw.store.setState({ view: 'discorso' })
    await waitFor(
      window,
      () => text(window).includes('aiuto intelligente, salva come file ed elimina'),
      'pannello Altro del Discorso',
    )
    const discorsoSummary = [...window.document.querySelectorAll('summary')].find((el) =>
      (el.textContent || '').includes('salva come file ed elimina'),
    ) as HTMLElement
    assert.notEqual(window.getComputedStyle(discorsoSummary).display, 'none', 'Altro Discorso visibile')
    discorsoSummary.click()
    await waitFor(window, () => text(window).includes('Elimina discorso'), 'elimina discorso raggiungibile')
    const elimina = [...window.document.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Elimina discorso'),
    ) as HTMLButtonElement
    assert.notEqual(window.getComputedStyle(elimina).display, 'none', 'elimina discorso visibile')
    assert.ok(!text(window).includes('Qualcosa è andato storto'), 'nessuna schermata d’errore')
  } finally {
    window.close()
  }
})

test('21 · primo avvio: guida gentile saltabile, scelta sezioni, richiamo da Impostazioni', async () => {
  const dom = openApp(false)
  const { window } = dom
  try {
    // App vuota, prima apertura: la guida compare con «Studia».
    await waitFor(window, () => text(window).includes('Salta la guida'), 'guida di benvenuto')
    assert.ok(text(window).includes('Passo 1 di 3'), 'prima schermata della guida')
    assert.ok(!text(window).includes('Qualcosa è andato storto'), 'niente ErrorBoundary')
    await clickButton(window, 'Avanti')
    await waitFor(window, () => text(window).includes('Passo 2 di 3'), 'seconda schermata')
    assert.ok(text(window).includes('Prepara'), 'schermata Prepara')
    await clickButton(window, 'Avanti')
    await waitFor(
      window,
      () => text(window).includes('Quali sezioni vuoi tenere?'),
      'scelta delle sezioni',
    )
    // Spegne Video e inizia: la scelta si salva, la guida sparisce.
    const videoChoice = [...window.document.querySelectorAll('.welcome-section-choice')].find(
      (label) => (label.textContent || '').includes('Video'),
    ) as HTMLLabelElement
    assert.ok(videoChoice, 'scelta Video presente')
    ;(videoChoice.querySelector('input') as HTMLInputElement).click()
    await clickButton(window, 'Inizia')
    await waitFor(
      window,
      () => !window.document.querySelector('.welcome-card'),
      'guida chiusa dopo Inizia',
    )
    const jw = (window as unknown as { __jwTest: JwTest }).__jwTest
    const state = jw.store.getState() as unknown as {
      settings: { welcomeGuideDone?: boolean; features: Record<string, boolean> }
    }
    assert.equal(state.settings.welcomeGuideDone, true, 'guida segnata come vista')
    assert.equal(state.settings.features.videoStudio, false, 'Video spento dalla guida')
    assert.equal(state.settings.features.ministero, true, 'Ministero resta acceso')

    // Richiamabile da Impostazioni, e saltabile senza cambiare nulla.
    await clickNav(window, 'Altro', 'Impostazioni')
    await waitFor(window, () => text(window).includes('Rivedi la guida'), 'richiamo in Impostazioni')
    await clickButton(window, 'Rivedi la guida')
    await waitFor(window, () => text(window).includes('Salta la guida'), 'guida richiamata')
    await clickButton(window, 'Salta la guida')
    await waitFor(
      window,
      () => !window.document.querySelector('.welcome-card'),
      'guida saltata e chiusa',
    )
    const after = jw.store.getState() as unknown as {
      settings: { features: Record<string, boolean> }
    }
    assert.equal(after.settings.features.videoStudio, false, 'saltare non cambia le sezioni')
  } finally {
    window.close()
  }
})

test('22 · prototipo nuovo aspetto: si apre da Impostazioni, cinque schermate, si esce senza cambiare nulla', async () => {
  const dom = openApp(true)
  const { window } = dom
  try {
    const style = window.document.createElement('style')
    style.textContent = readFileSync(join(root, 'src/index.css'), 'utf8')
    window.document.head.appendChild(style)
    await waitFor(
      window,
      () => Boolean(window.document.querySelector('nav[aria-label="Sezioni principali"]')),
      'menu principale',
    )
    await clickNav(window, 'Altro', 'Impostazioni')
    await waitFor(window, () => text(window).includes('Altre impostazioni'), 'Impostazioni')
    assert.ok(!text(window).includes('Guarda il prototipo'), 'prototipo non prominente')
    await clickButton(window, 'Altre impostazioni')
    await waitFor(
      window,
      () => text(window).includes('Prototipo del nuovo aspetto'),
      'prototipo in Altre impostazioni',
    )
    const protoSummary = [...window.document.querySelectorAll('summary')].find(
      (el) => (el.textContent || '').trim() === 'Prototipo del nuovo aspetto',
    ) as HTMLElement
    assert.ok(protoSummary, 'pannello prototipo chiuso')
    protoSummary.click()
    await waitFor(window, () => text(window).includes('Guarda il prototipo'), 'prototipo apribile')
    const jw = (window as unknown as { __jwTest: JwTest }).__jwTest
    const before = JSON.stringify(
      (jw.store.getState() as unknown as { settings: unknown }).settings,
    )
    await clickButton(window, 'Guarda il prototipo')
    await waitFor(
      window,
      () => Boolean(window.document.querySelector('.proto-frame')),
      'prototipo aperto',
    )
    assert.ok(text(window).includes('Prototipo · solo da guardare'), 'etichetta prototipo')
    assert.ok(text(window).includes('Il tuo prossimo passo'), 'schermata Oggi del prototipo')
    // Tocca «Prepara» nella barra del prototipo (non nel menu dell'app).
    const protoNav = window.document.querySelector('nav[aria-label="Schermate del prototipo"]')
    assert.ok(protoNav, 'barra del prototipo presente')
    const prepara = [...protoNav!.querySelectorAll('button')].find(
      (b) => (b.textContent || '').trim() === 'Prepara',
    ) as HTMLButtonElement
    assert.ok(prepara, 'voce Prepara nel prototipo')
    prepara.click()
    await waitFor(
      window,
      () => text(window).includes('Scrivi · Prova · Registra'),
      'schermata Prepara del prototipo',
    )
    await clickButton(window, 'Mi piace')
    await waitFor(window, () => text(window).includes('Dillo a Cusco in chat'), 'opinione registrata a schermo')
    await clickButton(window, 'Esci dal prototipo')
    await waitFor(
      window,
      () => !window.document.querySelector('.proto-frame'),
      'prototipo chiuso',
    )
    const after = JSON.stringify(
      (jw.store.getState() as unknown as { settings: unknown }).settings,
    )
    assert.equal(after, before, 'il prototipo non cambia le impostazioni')
    assert.ok(!text(window).includes('Qualcosa è andato storto'), 'nessuna schermata d’errore')
  } finally {
    window.close()
  }
})

test('aspetto in Impostazioni: tema cambia subito a schermo, anche con lettura serale attiva', async () => {
  // Lettura serale attiva (come di notte): prima il tocco sul tema
  // salvava la scelta ma i colori restavano quelli serali, senza
  // nessun cambiamento visibile («non cambia nulla»).
  const dom = openApp(true, {
    displayMode: 'semplice',
    welcomeGuideDone: true,
    theme: { preset: 'chiaro', eveningMode: 'sempre' },
  })
  const { window } = dom
  try {
    const style = window.document.createElement('style')
    style.textContent = readFileSync(join(root, 'src/index.css'), 'utf8')
    window.document.head.appendChild(style)
    await waitFor(
      window,
      () => Boolean(window.document.querySelector('nav[aria-label="Sezioni principali"]')),
      'menu principale',
    )
    await clickNav(window, 'Altro', 'Impostazioni')
    await waitFor(window, () => text(window).includes('Altre impostazioni'), 'Impostazioni')
    // Vecchia preferenza «semplice» nel seed: ignorata, niente nascosto.
    assert.ok(!text(window).includes('Come vuoi vedere l’app?'), 'nessun interruttore modalità')
    const altre = [...window.document.querySelectorAll('button')].find((b) =>
      (b.textContent || '').includes('Di solito non serve toccarle'),
    ) as HTMLButtonElement
    assert.notEqual(window.getComputedStyle(altre).display, 'none', 'Altre impostazioni visibile')
    // Aspetto → Tema, con lettura serale attiva: avviso chiaro prima del tocco.
    await clickButton(window, 'Aspetto')
    await waitFor(window, () => text(window).includes('Temi curati'), 'schede tema')
    assert.ok(text(window).includes('lettura serale'), 'avviso lettura serale attiva')
    const bg = () => window.document.documentElement.style.getPropertyValue('--bg')
    const bodyBg = () => window.getComputedStyle(window.document.body).backgroundColor
    assert.equal(bg(), '#171512', 'colori serali prima del tocco')
    // Tocco Scuro: i colori cambiano davvero a schermo. (La carta
    // Automatico cita Chiaro/Scuro nella descrizione: si tocca la
    // carta il cui nome è esattamente il tema.)
    const clickTheme = (name: string) => {
      const card = [...window.document.querySelectorAll('.theme-card')].find((b) =>
        (b.querySelector('.theme-card-name')?.textContent || '').trim().startsWith(name),
      ) as HTMLButtonElement
      assert.ok(card, `carta tema ${name}`)
      card.click()
    }
    clickTheme('Scuro')
    await waitFor(window, () => bg() === '#101613', 'sfondo Scuro applicato')
    assert.equal(bodyBg(), 'rgb(16, 22, 19)', 'sfondo pagina Scuro a schermo')
    assert.ok(!window.document.body.classList.contains('evening-mode'), 'lettura serale spenta dal tocco sul tema')
    // Tocco Chiaro: torna chiaro, sempre a schermo.
    clickTheme('Chiaro')
    await waitFor(window, () => bg() === '#F7F4ED', 'sfondo Chiaro applicato')
    assert.equal(bodyBg(), 'rgb(247, 244, 237)', 'sfondo pagina Chiaro a schermo')
    // Scelta salvata (persiste alla riapertura).
    const saved = JSON.parse(window.localStorage.getItem('studio-personale-jw-v1') || '{}')
    assert.equal(saved.state.settings.theme.preset, 'chiaro', 'tema salvato')
    assert.equal(saved.state.settings.theme.eveningMode, 'mai', 'lettura serale spenta salvata')
    assert.equal(saved.state.settings.displayMode, 'semplice', 'vecchia preferenza conservata e ignorata')
    assert.ok(!text(window).includes('Qualcosa è andato storto'), 'nessuna schermata d’errore')
  } finally {
    window.close()
  }
})

test('Pacchetto 5 a 390px: bozza su altro argomento chiede prima di toccare', async () => {
  const dom = openApp()
  const { window } = dom
  try {
    await waitFor(window, () => text(window).includes('Oggi'), 'Home aperta')
    assert.equal(window.innerWidth, 390)
    const jw = (window as unknown as { __jwTest: JwTest }).__jwTest
    const topic2 = {
      ...topic,
      id: 'topic-fede',
      title: 'La fede',
      interest: 'Fidarsi di Geova',
      objectives: ['Fidarsi di Geova'],
    }
    jw.store.setState({
      topics: [topic, topic2],
      view: 'argomenti',
      sessionDraft: {
        topicId: topic.id,
        step: 2,
        prayer: '',
        goal: 'Pregare con fiducia',
        resourceTitle: '',
        resourceUrl: '',
        highlight: 'Appunto in bozza',
        keyVerse: '',
        reflection: '',
        question: '',
        answer: '',
        practice: '',
        gratitude: '',
        startedAt: '2026-12-17T09:00:00.000Z',
        minutesSpent: 5,
      },
    })
    await waitFor(window, () => text(window).includes('La fede'), 'elenco argomenti')
    // Tocca «Sessione» sull'altro argomento.
    const card = [...window.document.querySelectorAll('.list-item')].find((item) =>
      (item.textContent || '').includes('La fede'),
    )
    assert.ok(card, 'scheda La fede')
    const sessionButton = [...card.querySelectorAll('button')].find((b) =>
      (b.textContent || '').trim().includes('Sessione'),
    ) as HTMLButtonElement
    sessionButton.click()
    await waitFor(
      window,
      () => text(window).includes('Riprendi «La preghiera» o ricomincia con «La fede»?'),
      'domanda riprendi o ricomincia',
    )
    assert.ok(text(window).includes('Hai già una sessione in corso'))
    assert.ok(
      text(window).includes('viene sostituita'),
      'dichiara cosa succede se ricomincia',
    )
    // Prima della scelta la bozza è intatta e non si è aperta in silenzio.
    let state = jw.store.getState() as unknown as {
      view: string
      sessionDraft: { topicId: string; highlight: string } | null
    }
    assert.equal(state.sessionDraft?.highlight, 'Appunto in bozza')
    assert.equal(state.view, 'argomenti')
    // «Non ora»: resta dov'era, bozza intatta.
    await clickButton(window, 'Non ora, resta qui')
    await waitFor(
      window,
      () => !text(window).includes('Hai già una sessione in corso'),
      'dialogo chiuso',
    )
    state = jw.store.getState() as typeof state
    assert.equal(state.sessionDraft?.topicId, topic.id)
    assert.equal(state.view, 'argomenti')
    // Di nuovo, poi «Ricomincia»: solo ora la bozza cambia.
    sessionButton.click()
    await waitFor(
      window,
      () => text(window).includes('Ricomincia con «La fede»'),
      'domanda di nuovo',
    )
    await clickButton(window, 'Ricomincia con «La fede»')
    await waitFor(
      window,
      () =>
        (jw.store.getState() as unknown as { sessionDraft: { topicId: string } | null })
          .sessionDraft?.topicId === 'topic-fede',
      'nuova bozza dopo la scelta',
    )
    assert.ok(!text(window).includes('Qualcosa è andato storto'))
  } finally {
    window.close()
  }
})

test('Pacchetto 5 a 390px: ricerca globale atterra evidenziata con avviso', async () => {
  const dom = openApp()
  const { window } = dom
  try {
    await waitFor(window, () => text(window).includes("Cerca in tutta l'app"), 'ricerca in Home')
    assert.equal(window.innerWidth, 390)
    await clickButton(window, "Cerca in tutta l'app")
    await waitFor(
      window,
      () => Boolean(window.document.getElementById('study-search-query')),
      'campo ricerca aperto',
    )
    // Prima di cercare non dice «non ho trovato».
    assert.ok(text(window).includes('Scrivi una parola per cercare'))
    assert.ok(!text(window).includes('Non ho trovato niente'))
    const input = window.document.getElementById('study-search-query') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )?.set
    setter?.call(input, 'Accettare un nuovo impegno')
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
    await waitFor(
      window,
      () =>
        [...window.document.querySelectorAll('.study-search-result')].some((b) =>
          (b.textContent || '').includes('Accettare un nuovo impegno'),
        ),
      'risultato decisione',
    )
    const result = [...window.document.querySelectorAll('.study-search-result')].find((b) =>
      (b.textContent || '').includes('Accettare un nuovo impegno'),
    ) as HTMLButtonElement
    result.click()
    // Atterra in Decisioni, con avviso e elemento evidenziato.
    await waitFor(
      window,
      () => text(window).includes('Aperto in Decisioni · La scelta: «Accettare un nuovo impegno»'),
      'avviso Aperto in Decisioni',
    )
    await waitFor(
      window,
      () => {
        const target = window.document.getElementById(
          'studio-search-decisione-decision-e2e',
        )
        return Boolean(target?.classList.contains('search-landing-highlight'))
      },
      'decisione evidenziata',
    )
    assert.ok(!text(window).includes('Qualcosa è andato storto'))
  } finally {
    window.close()
  }
})
