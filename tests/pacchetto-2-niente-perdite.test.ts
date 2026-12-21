import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * Pacchetto 2 «Niente perdite silenziose»:
 * 1. Quaderno: obiettivo «Obiettivi…» resta; svuotare non elimina;
 *    «Aggiungi obiettivo» salva davvero la riga vuota.
 * 2. Merge/elaborazione guida: niente tetti, nessuna risposta persa.
 * 3. Import copia vuota (0 elementi) bloccato e dichiarato.
 * 4. Versioni salvate: a spazio pieno errore onesto, mai falso successo.
 * 5. «Cancella tutti i dati locali» cancella anche versioni e registrazioni.
 * 6. Letture: percorso eliminato nel Cestino, ripristinabile.
 */
const memoryStorage = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => void memoryStorage.set(key, value),
    removeItem: (key: string) => void memoryStorage.delete(key),
  },
  configurable: true,
})
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true,
})

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const { useAppStore, normalizeTopicTerms } = await import('../src/store/useAppStore.ts')
const { isSectionHeading } = await import('../src/lib/jwItalianTerms.ts')
const { mergeStudyStructureIntoTopic, parseStudyStructure } = await import(
  '../src/lib/studyStructureAi.ts'
)
const { backupItemCount, buildBackup, describeBackupContents, parseBackup } = await import(
  '../src/lib/backup.ts'
)
const { listVersions, restoreVersion, saveVersion, VERSIONS_STORAGE_KEY } = await import(
  '../src/lib/versionHistory.ts'
)
const { clearAllLocalData, isAppLocalKey, APP_INDEXEDDB_NAMES } = await import(
  '../src/lib/clearAllLocalData.ts'
)
const { normalizeTrash, trashBibleReadingPlan, TRASH_KIND_LABELS } = await import(
  '../src/lib/trash.ts'
)

function seedTopic() {
  const id = useAppStore.getState().createTopic('La preghiera', 'note mie')
  return id
}

test('1 · Quaderno: obiettivo che inizia con «Obiettivi…» resta al salvataggio e alla riapertura', () => {
  assert.equal(isSectionHeading('Obiettivi'), true)
  assert.equal(isSectionHeading('Obiettivi:'), true)
  assert.equal(isSectionHeading('Obiettivi per questa settimana: pregare con calma'), false)
  assert.equal(isSectionHeading('Domande che mi faccio ogni giorno'), false)

  const id = seedTopic()
  const scritto = 'Obiettivi per questa settimana: pregare con calma ogni mattina'
  useAppStore.getState().updateTopic(id, { objectives: [scritto] })
  let topic = useAppStore.getState().topics.find((t) => t.id === id)!
  assert.deepEqual(topic.objectives, [scritto], 'resta dopo il salvataggio')

  // Riapertura dell'app (normalizzazione delle guide già salvate).
  topic = normalizeTopicTerms(topic)
  assert.deepEqual(topic.objectives, [scritto], 'resta dopo la riapertura')

  // Il testo scritto a mano resta parola per parola, markdown compreso.
  useAppStore.getState().updateTopic(id, {
    objectives: ['**Mio** obiettivo scritto a mano'],
    interest: 'Note mie con **grassetto** voluto',
  })
  topic = useAppStore.getState().topics.find((t) => t.id === id)!
  assert.deepEqual(topic.objectives, ['**Mio** obiettivo scritto a mano'])
  assert.equal(topic.interest, 'Note mie con **grassetto** voluto')
})

test('1 · Quaderno: «Aggiungi obiettivo» salva la riga vuota; svuotare non elimina in silenzio', () => {
  const id = seedTopic()
  useAppStore.getState().updateTopic(id, {
    objectives: ['Primo obiettivo vero', ''],
    objectivesDone: [true, false],
  })
  let topic = useAppStore.getState().topics.find((t) => t.id === id)!
  assert.deepEqual(topic.objectives, ['Primo obiettivo vero', ''], 'riga vuota salvata')
  assert.deepEqual(topic.objectivesDone, [true, false])

  // Svuotare il primo obiettivo: la riga resta vuota, non sparisce.
  useAppStore.getState().updateTopic(id, {
    objectives: ['', ''],
    objectivesDone: [true, false],
  })
  topic = useAppStore.getState().topics.find((t) => t.id === id)!
  assert.deepEqual(topic.objectives, ['', ''], 'svuotare non elimina la riga')

  // Anche alla riapertura le righe vuote restano al loro posto.
  const reopened = normalizeTopicTerms({
    ...topic,
    objectives: ['Obiettivo vero.', '', 'Altro obiettivo vero.'],
    objectivesDone: [true, false, false],
  })
  assert.deepEqual(reopened.objectives, ['Obiettivo vero.', '', 'Altro obiettivo vero.'])
  assert.deepEqual(reopened.objectivesDone, [true, false, false])

  const studio = read('src/views/StudioView.tsx')
  assert.ok(studio.includes('Se svuoti un obiettivo, la riga resta vuota'))
  assert.ok(studio.includes('Elimina obiettivo'), 'eliminazione esplicita resta')
})

test('2 · Merge guida: 15 obiettivi e 15 riflessioni con risposte restano tutti', () => {
  const objectives = Array.from({ length: 15 }, (_, i) => `Obiettivo numero ${i + 1} sullo studio`)
  const reflections = Array.from({ length: 15 }, (_, i) => ({
    id: `r${i + 1}`,
    prompt: `Riflessione numero ${i + 1} sul materiale?`,
    response: `Risposta mia numero ${i + 1}, da non perdere mai.`,
  }))
  const questions = Array.from({ length: 15 }, (_, i) => ({
    id: `q${i + 1}`,
    question: `Domanda numero ${i + 1} sul materiale?`,
    answer: `Risposta alla domanda ${i + 1}.`,
  }))
  const practices = Array.from({ length: 15 }, (_, i) => ({
    id: `p${i + 1}`,
    action: `Pratica numero ${i + 1} questa settimana`,
    tried: true,
    outcome: `Esito ${i + 1}.`,
  }))
  const topic = {
    id: 't-merge',
    title: 'Argomento lungo',
    interest: 'Le mie note.',
    status: 'in_corso',
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    objectives,
    objectivesDone: objectives.map(() => false),
    reflections,
    questions,
    practices,
    resources: [],
  } as never

  const patch = mergeStudyStructureIntoTopic(topic, {
    objectives: ['Nuovo obiettivo AI da aggiungere in fondo'],
    reflections: [{ id: 'r-ai', prompt: 'Nuova riflessione AI?', response: '' }],
    questions: [{ id: 'q-ai', question: 'Nuova domanda AI?', answer: '' }],
    practices: [{ id: 'p-ai', action: 'Nuova pratica AI', tried: false, outcome: '' }],
  })

  assert.equal(patch.objectives?.length, 16, '15 + 1 nuovo, nessuno tagliato')
  assert.deepEqual(patch.objectives?.slice(0, 15), objectives)
  assert.equal(patch.reflections?.length, 16)
  assert.deepEqual(
    patch.reflections?.slice(0, 15).map((r) => r.response),
    reflections.map((r) => r.response),
    'nessuna risposta persa',
  )
  assert.equal(patch.questions?.length, 16)
  assert.deepEqual(
    patch.questions?.slice(0, 15).map((q) => q.answer),
    questions.map((q) => q.answer),
  )
  assert.equal(patch.practices?.length, 16)
  assert.deepEqual(
    patch.practices?.slice(0, 15).map((p) => p.outcome),
    practices.map((p) => p.outcome),
  )
})

test('2 · Lettura risposta AI: nessuna voce tagliata da un tetto', () => {
  const temi = [
    'la preghiera del mattino', 'la fiducia nelle prove', 'la pazienza con la famiglia',
    'il perdono verso chi sbaglia', 'la gratitudine per i doni', 'la calma nelle decisioni',
    'il coraggio nel ministero', 'la purezza dei pensieri', 'l’umiltà nel servire',
    'la gioia nelle adunanze', 'la costanza nello studio', 'la gentilezza con i vicini',
    'la speranza del Regno', 'la lealtà a Geova', 'la pace di coscienza',
  ]
  const lines = (label: string) =>
    temi.map((tema) => `- ${label} su ${tema} nel materiale`).join('\n')
  const parsed = parseStudyStructure(
    [
      'TITOLO:',
      'Argomento lungo',
      'OBIETTIVI:',
      lines('Obiettivo'),
      'RIFLESSIONI:',
      lines('Riflessione'),
      'DOMANDE:',
      lines('Domanda'),
      'PRATICHE:',
      lines('Pratica'),
    ].join('\n'),
    'Argomento lungo',
  )
  assert.equal(parsed.objectives.length, 15)
  assert.equal(parsed.reflections.length, 15)
  assert.equal(parsed.questions.length, 15)
  assert.equal(parsed.practices.length, 15)
})

test('3 · Copia di sicurezza vuota: 0 elementi dichiarati e import bloccato', () => {
  const empty = parseBackup(
    JSON.stringify({
      format: 'studio-personale-jw-backup',
      version: 1,
      exportedAt: '2026-12-21T10:00:00.000Z',
      data: {},
    }),
  )
  assert.equal(backupItemCount(empty), 0)
  assert.match(describeBackupContents(empty), /0 elementi/)

  const full = buildBackup()
  assert.ok(backupItemCount(full) > 0, 'la copia vera contiene elementi')
  assert.match(describeBackupContents(full), /Contiene \d+ elementi?:/)

  const impostazioni = read('src/views/ImpostazioniView.tsx')
  assert.ok(impostazioni.includes('backupItemCount(backup) === 0'), 'blocco prima di sostituire')
  assert.ok(impostazioni.includes('EMPTY_BACKUP_MESSAGE'))
  assert.ok(impostazioni.includes('describeBackupContents(backup)'), 'anteprima con conteggio')
  assert.ok(
    impostazioni.includes('Verranno cancellati e sostituiti con quelli della copia'),
    'la conferma dichiara cosa viene sostituito',
  )
})

test('4 · Versioni salvate: a spazio pieno errore onesto, mai «Copia salvata» falso', async () => {
  const quotaStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
  }
  const failed = await saveVersion('Copia salvata da te', quotaStorage)
  assert.equal(failed.ok, false)
  assert.match(failed.message, /NON è stata salvata/)
  assert.match(failed.message, /spazio è pieno/)
  assert.deepEqual(failed.versions, [], 'nessuna copia finta in lista')
  assert.deepEqual(listVersions(quotaStorage), [])

  // Scrittura che «riesce» ma non si rilegge: anche questo è un fallimento.
  const silentStorage = { getItem: () => null, setItem: () => undefined }
  const silent = await saveVersion('Copia salvata da te', silentStorage)
  assert.equal(silent.ok, false, 'verifica di rilettura obbligatoria')

  // Con spazio vero la copia si salva e si rilegge.
  const store = new Map<string, string>()
  const goodStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  }
  const saved = await saveVersion('Copia salvata da te', goodStorage)
  assert.equal(saved.ok, true)
  assert.equal(saved.versions.length, 1)
  assert.ok(store.has(VERSIONS_STORAGE_KEY))

  const panel = read('src/components/SyncSimplePanel.tsx')
  assert.ok(panel.includes('setMessage(result.message)'))
  assert.ok(!panel.includes("setMessage('Copia salvata."), 'niente successo dichiarato a vuoto')
})

test('4 · Ripristino: se la copia «Prima del ripristino» non si salva, i dati non si toccano', async () => {
  const store = new Map<string, string>()
  const goodStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  }
  const saved = await saveVersion('Copia da ripristinare', goodStorage)
  assert.equal(saved.ok, true)
  const versionId = saved.versions[0].id

  const topicsBefore = useAppStore.getState().topics.length
  const fullStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
  }
  const result = await restoreVersion(versionId, fullStorage)
  assert.equal(result.ok, false)
  assert.match(result.message, /Ripristino fermato per sicurezza/)
  assert.match(result.message, /non sono stati toccati/)
  assert.equal(useAppStore.getState().topics.length, topicsBefore, 'dati intatti')
})

test('5 · Cancella tutto: versioni salvate, registrazioni e chiavi dell’app spariscono', async () => {
  const MARCATORE = 'MARCATORE-PRIVATO-DA-CANCELLARE'
  const local = new Map<string, string>([
    ['studio-personale-jw-v1', MARCATORE],
    ['studio-personale-jw-v1:migrato-indexeddb', '2026-12-21'],
    [VERSIONS_STORAGE_KEY, JSON.stringify([{ id: 'v1', payload: MARCATORE }])],
    ['jw-last-local-backup', '2026-12-21'],
    ['jw-studio-bible-verse-cache-v2', MARCATORE],
    ['jw-discourse-transcribe-queue', MARCATORE],
    ['jw-video-position-abc', '42'],
    ['chiave-di-un-altra-app', 'resta'],
  ])
  const session = new Map<string, string>([
    ['jw-studio-dismissed-reminders', MARCATORE],
    ['altra-app', 'resta'],
  ])
  const asStorage = (map: Map<string, string>) => ({
    get length() {
      return map.size
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
  })
  const deletedDbs: string[] = []
  await clearAllLocalData({
    local: asStorage(local),
    session: asStorage(session),
    deleteDatabase: async (name) => void deletedDbs.push(name),
  })

  for (const [key, value] of [...local, ...session]) {
    assert.ok(!value.includes(MARCATORE), `marcatore rimasto in ${key}`)
    assert.ok(!isAppLocalKey(key), `chiave dell’app rimasta: ${key}`)
  }
  assert.equal(local.get('chiave-di-un-altra-app'), 'resta', 'le altre app non si toccano')
  assert.deepEqual(deletedDbs, [...APP_INDEXEDDB_NAMES])
  assert.ok(deletedDbs.includes('jw-studio-discourse-recordings'), 'registrazioni audio incluse')
  assert.ok(deletedDbs.includes('jw-studio-app-state'))

  const impostazioni = read('src/views/ImpostazioniView.tsx')
  assert.ok(impostazioni.includes('clearAllLocalData'))
  assert.ok(impostazioni.includes('versioni salvate, registrazioni audio dei discorsi'))
})

test('6 · Letture: percorso eliminato nel Cestino con riflessioni e progressi, ripristinabile', () => {
  const plan = {
    id: 'lettura-1',
    title: 'Abramo: la fede',
    kind: 'personaggio',
    query: 'Abramo',
    plan: 'Piano di lettura',
    resources: [],
    reflections: [
      { id: 'rif-1', text: 'Riflessione mia da non perdere', createdAt: '2026-12-21T10:00:00.000Z' },
    ],
    studyProgress: {
      answers: { 'Cosa imparo?': 'Risposta mia' },
      completedReadings: ['Genesi 12'],
      action: 'Pregare con fede',
      actionDone: true,
    },
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
  } as never

  useAppStore.setState({ bibleReadingPlans: [plan], trash: [] })
  useAppStore.getState().removeBibleReadingPlan('lettura-1')

  let state = useAppStore.getState()
  assert.equal(state.bibleReadingPlans.length, 0)
  assert.equal(state.trash.length, 1, 'il percorso è nel Cestino')
  assert.equal(state.trash[0].kind, 'lettura')
  assert.equal(TRASH_KIND_LABELS.lettura, 'Percorso di lettura Bibbia')
  const trashed = state.trash[0]
  assert.equal(trashed.kind === 'lettura' && trashed.item.reflections?.[0].text, 'Riflessione mia da non perdere')
  assert.deepEqual(
    trashed.kind === 'lettura' && trashed.item.studyProgress?.completedReadings,
    ['Genesi 12'],
    'progressi preservati nel Cestino',
  )

  // Il Cestino salvato si rilegge (30 giorni) e il ripristino rimette tutto.
  assert.equal(normalizeTrash(state.trash).length, 1)
  useAppStore.getState().restoreTrashItem(state.trash[0].id)
  state = useAppStore.getState()
  assert.equal(state.trash.length, 0)
  assert.equal(state.bibleReadingPlans.length, 1, 'percorso ripristinato')
  assert.equal(state.bibleReadingPlans[0].reflections?.[0].text, 'Riflessione mia da non perdere')
  assert.deepEqual(state.bibleReadingPlans[0].studyProgress?.completedReadings, ['Genesi 12'])

  assert.equal(trashBibleReadingPlan(plan as never).kind, 'lettura')
  const letture = read('src/views/LettureBibbiaView.tsx')
  assert.ok(letture.includes('va nel Cestino'))
  assert.ok(letture.includes('30 giorni'))
})
