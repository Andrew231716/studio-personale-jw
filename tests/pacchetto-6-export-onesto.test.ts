import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { reviseDiscourseForExport, reviseSummaryForExport } from '../src/lib/exportRevise.ts'
import { buildDecisionOnlySummary, buildTopicOnlySummary } from '../src/lib/studySummary.ts'
import { buildShareCard } from '../src/lib/shareCard.ts'
import { downloadedWhereMessage } from '../src/lib/saveFile.ts'

/**
 * Pacchetto 6 «Export onesto»: l'export non modifica mai i dati veri
 * (la revisione AI vive solo nella copia per il file), la condivisione
 * dichiara l'elenco vero dei contenuti e ogni salvataggio dice dove
 * finisce il file su iPhone.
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
// AI finta che propone modifiche a ogni pezzo: se l'export scrivesse
// nello store, i dati veri risulterebbero cambiati.
let aiCalls = 0
Object.defineProperty(globalThis, 'fetch', {
  value: async (_url: string, init: { body: string }) => {
    aiCalls += 1
    const body = JSON.parse(init.body) as { pieces: Array<{ id: string; text: string }> }
    return {
      ok: true,
      json: async () => ({
        engine: 'ai',
        pieces: body.pieces.map((piece) => ({
          id: piece.id,
          text: `Sistemato dall’AI: ${piece.text}`,
        })),
      }),
    }
  },
  configurable: true,
})

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const topic = {
  id: 't1',
  title: 'la preghiera',
  interest: 'voglio pregare meglio',
  objectives: ['pregare ogni giorno'],
  reflections: [{ id: 'r1', prompt: 'cosa ho imparato', response: 'risposta mia' }],
  questions: [{ id: 'q1', question: 'perché pregare', answer: 'risposta mia' }],
  practices: [{ id: 'p1', action: 'pregare al mattino', tried: true, outcome: 'andata bene' }],
  resources: [],
  status: 'in_corso',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
} as never

const decision = {
  id: 'd1',
  title: 'lavoro nuovo',
  context: 'offerta ricevuta',
  pros: ['vicino a casa'],
  cons: ['orari lunghi'],
  chosenDecision: 'accetto',
  honestMotivations: 'motivi miei',
  conclusionsSummary: 'riassunto mio',
  nextStepsPlan: 'chiamare lunedì',
  conclusion: 'conclusione mia',
  aiElaboration: 'elaborazione vecchia',
  lucidityAnalysis: 'analisi vecchia',
  prayerNotes: 'appunti di preghiera miei',
  relatedResources: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
} as never

const note = {
  id: 'n1',
  title: 'discorso mio',
  body: 'testo del blocco',
  sections: [
    { id: 's1', kind: 'libera', title: 'Introduzione', body: 'testo del blocco' },
  ],
  durationSeconds: 600,
  durationSource: 'manuale',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
} as never

test('export Quaderno con AI: copia per il file cambiata, argomento vero identico', async () => {
  const before = JSON.stringify(topic)
  // Consenso AI spuntato da Andrea prima dell'export (pacchetto privacy).
  const { summary, meta } = await reviseSummaryForExport(
    buildTopicOnlySummary(topic, []),
    'argomento',
    'I',
    { aiConsent: true },
  )
  assert.equal(JSON.stringify(topic), before, 'argomento vero invariato byte per byte')
  assert.ok(summary.topics[0].title.includes('Sistemato dall’AI'), 'nel file c’è la revisione')
  assert.equal(summary.topics[0].updatedAt, '2026-12-02T10:00:00.000Z')
  assert.match(meta.message, /i tuoi dati nell’app restano come hai scritto/)
})

test('export Decisioni con AI: decisione vera identica, niente patch per lo store', async () => {
  const before = JSON.stringify(decision)
  const result = await reviseSummaryForExport(buildDecisionOnlySummary(decision), 'decisione', 'I', { aiConsent: true })
  assert.equal(JSON.stringify(decision), before)
  assert.ok(result.summary.decisions[0].context?.includes('Sistemato dall’AI'))
  assert.equal(result.summary.decisions[0].updatedAt, '2026-12-02T10:00:00.000Z')
  assert.ok(!('decisionPatches' in result), 'nessuna patch da applicare allo store')
  assert.ok(!('topicPatches' in result) && !('sessionPatches' in result))
})

test('export Discorso con AI: discorso vero identico, durata e date intatte', async () => {
  const before = JSON.stringify(note)
  const { note: revised, meta } = await reviseDiscourseForExport(note, 'I', { aiConsent: true })
  assert.equal(JSON.stringify(note), before)
  assert.ok(revised.title.includes('Sistemato dall’AI'))
  assert.equal(revised.durationSeconds, 600)
  assert.equal(revised.updatedAt, '2026-12-02T10:00:00.000Z')
  assert.match(meta.message, /il discorso nell’app resta come hai scritto/)
  assert.ok(aiCalls >= 3, 'l’AI finta è stata davvero chiamata')
})

test('viste export: nessuna scrittura nello store prima o durante l’export', () => {
  for (const view of ['DiarioView', 'DecisioniView', 'StudioView', 'DiscorsoView']) {
    const source = read(`src/views/${view}.tsx`)
    assert.ok(!source.includes('Patches'), `${view}: niente patch export`)
  }
  const discorso = read('src/views/DiscorsoView.tsx')
  const runExport = discorso.slice(discorso.indexOf('async function runExport'))
  assert.ok(
    !runExport.slice(0, runExport.indexOf('async function downloadPack')).includes('updateNote'),
    'export discorso non scrive nello store',
  )
})

test('condivisione decisione: elenco dichiarato = contenuto, privati fuori', () => {
  const card = buildShareCard('decisione', decision)
  // La situazione, pro/contro e decisione presa sono inclusi E dichiarati.
  assert.deepEqual(card.included, [
    'La situazione',
    'Pro',
    'Contro',
    'Decisione presa',
    'Prossimi passi',
  ])
  assert.deepEqual(
    card.included,
    card.sections.map((section) => section.label),
    'elenco dichiarato uguale alle sezioni del PDF',
  )
  const text = JSON.stringify(card.sections)
  assert.ok(text.includes('offerta ricevuta') && text.includes('accetto'))
  for (const secret of ['motivi miei', 'appunti di preghiera miei', 'analisi vecchia', 'riassunto mio']) {
    assert.ok(!text.includes(secret), `fuori dal PDF: ${secret}`)
  }
  assert.ok(card.excluded.some((item) => item.includes('motivazioni oneste')))
  assert.ok(card.excluded.some((item) => item.includes('appunti di preghiera')))
})

test('condivisione Ministero: articolo sorgente dichiarato, appunti visita fuori', () => {
  const card = buildShareCard('ministero', {
    title: 'Sofferenza',
    sourceTitle: 'Perché soffriamo?',
    sourceUrl: 'https://www.jw.org/it/biblioteca/articoli/sofferenza/',
    sourceSnippet: 'ANTEPRIMA SEGRETA',
    points: 'Geova capisce il dolore',
    questions: 'Perché soffriamo?',
    verses: 'Salmo 34:18',
    visitNotes: 'APPUNTI VISITA SEGRETI',
  } as never)
  assert.ok(card.included.includes('Articolo su jw.org'))
  assert.ok(card.included.includes('Punti principali'))
  const text = JSON.stringify(card.sections)
  assert.ok(text.includes('jw.org') && text.includes('Geova capisce il dolore'))
  assert.ok(!text.includes('SEGRETA') && !text.includes('SEGRETI'))
  assert.ok(card.excluded.some((item) => item.includes('appunti per la visita')))
  assert.ok(card.excluded.some((item) => item.includes('anteprima')))
})

test('condivisione Quaderno e Discorso: esclusi dichiarati', () => {
  const study = buildShareCard('studio', topic)
  const studyText = JSON.stringify(study.sections)
  assert.ok(!studyText.includes('risposta mia') && !studyText.includes('andata bene'))
  assert.ok(study.excluded.some((item) => item.includes('riflessioni personali')))
  const discorso = buildShareCard('discorso', note)
  assert.deepEqual(discorso.included, ['Introduzione'])
  assert.ok(discorso.excluded.some((item) => item.includes('registrazioni')))
})

test('anteprima condivisione e stampa Ministero dichiarano il contenuto', () => {
  const diario = read('src/views/DiarioView.tsx')
  assert.ok(diario.includes('Nel PDF ci sarà'), 'elenco prima di condividere')
  assert.ok(diario.includes('Resta fuori'), 'esclusi dichiarati')
  assert.ok(!diario.includes('senza i tuoi appunti privati'), 'niente promessa falsa')
  assert.ok(diario.includes('sharePreview.sections'), 'anteprima = contenuto condiviso')
  const ministero = read('src/components/MinistryCardsPanel.tsx')
  assert.ok(ministero.includes('La stampa include solo questa scheda'))
  assert.ok(ministero.includes('appunti per la visita'), 'stampa dichiara gli appunti inclusi')
  assert.ok(ministero.includes('articolo su jw.org con anteprima e link'))
})

test('dove trovi il file: messaggio iPhone e flussi che lo usano', () => {
  assert.match(
    downloadedWhereMessage('scheda.pdf'),
    /File «scheda\.pdf» scaricato\. Su iPhone lo trovi in File, nella cartella Download\./,
  )
  const saveFile = read('src/lib/saveFile.ts')
  assert.ok(saveFile.includes('navigator') && saveFile.includes('canShare'), 'share sheet prima')
  assert.ok(saveFile.includes('AbortError'), 'annulla dichiarato')
  for (const lib of ['exportStudy', 'exportDiscourse', 'shareCard', 'backup', 'pdfToEpub']) {
    assert.ok(
      read(`src/lib/${lib}.ts`).includes('shareOrDownloadFile'),
      `${lib} salva con share sheet o download dichiarato`,
    )
  }
  const discorso = read('src/views/DiscorsoView.tsx')
  assert.ok(
    (discorso.match(/shareOrDownloadFile/g) || []).length >= 2,
    'registrazione e trascrizione dicono dove finisce il file',
  )
  // Nomi pulsanti per ciò che accade.
  for (const view of ['DiarioView', 'DecisioniView', 'StudioView', 'DiscorsoView']) {
    assert.ok(read(`src/views/${view}.tsx`).includes('Salva / condividi'), view)
  }
  assert.ok(read('src/components/MinistryCardsPanel.tsx').includes('Stampa scheda'))
})

test('AI Decisioni e Discorso fuori export: anteprima Sostituisci/Annulla', () => {
  const decisioni = read('src/views/DecisioniView.tsx')
  assert.ok(decisioni.includes('proposeAiReplacement'))
  assert.ok(decisioni.includes('decision-ai-preview'))
  assert.ok(decisioni.includes('>Sostituisci<') || decisioni.includes('Sostituisci\n'))
  assert.ok(decisioni.includes('Annulla'))
  // Le 4 azioni AI passano dall'anteprima quando il campo ha già testo.
  assert.equal((decisioni.match(/proposeAiReplacement\(/g) || []).length, 5)
  const discorso = read('src/views/DiscorsoView.tsx')
  assert.ok(discorso.includes('pendingStructure'))
  assert.ok(discorso.includes('Sostituisci i blocchi'))
  const structure = discorso.slice(discorso.indexOf('async function runStructureAnalyze'))
  assert.ok(
    !structure.slice(0, structure.indexOf('function saveRevision')).includes('persistSections(next)'),
    'struttura AI non applicata senza scelta',
  )
})
