import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { reviseDiscourseForExport, reviseSummaryForExport } from '../src/lib/exportRevise.ts'
import {
  buildStudySummary,
  stripPrivateFromSummary,
  summaryPrivateParts,
  summaryToHtml,
  summaryToPlainText,
} from '../src/lib/studySummary.ts'

/**
 * Pacchetto 1 «Privacy ed export onesto»:
 * - riepilogo Diario senza privato di default, inclusione solo esplicita;
 * - nessun invio a /api/export-revise senza consenso spuntato;
 * - backup senza chiavi AI / chiave sync / token iCloud, import di
 *   backup vecchi con chiavi tollerato, chiavi presenti mai cancellate;
 * - dichiarazione invio AI presente nei punti con testi personali.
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
let fetchCalls: Array<{ url: string; body: string }> = []
Object.defineProperty(globalThis, 'fetch', {
  value: async (url: string, init: { body: string }) => {
    fetchCalls.push({ url, body: init.body })
    const body = JSON.parse(init.body) as { pieces: Array<{ id: string; text: string }> }
    return {
      ok: true,
      json: async () => ({
        engine: 'ai',
        pieces: body.pieces.map((piece) => ({ id: piece.id, text: piece.text })),
      }),
    }
  },
  configurable: true,
})

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const PRIVATO = 'SEGRETO-PRIVATO-MARCATORE'
const session = {
  id: 's1',
  topicId: 't1',
  topicTitle: 'La preghiera',
  completedAt: new Date().toISOString(),
  goal: 'pregare con calma',
  prayer: `${PRIVATO} preghiera`,
  highlight: `${PRIVATO} colpito`,
  reflection: `${PRIVATO} riflessione`,
  question: 'perché pregare',
  answer: `${PRIVATO} risposta`,
  practice: 'pregare al mattino',
  gratitude: `${PRIVATO} gratitudine`,
  keyVerse: 'Filippesi 4:6',
  minutesSpent: 20,
} as never
const topic = {
  id: 't1',
  title: 'La preghiera',
  interest: 'voglio pregare meglio',
  objectives: ['pregare ogni giorno'],
  reflections: [{ id: 'r1', prompt: 'cosa ho imparato', response: `${PRIVATO} quaderno` }],
  questions: [{ id: 'q1', question: 'perché pregare', answer: `${PRIVATO} risposta quaderno` }],
  practices: [{ id: 'p1', action: 'pregare al mattino', tried: true, outcome: `${PRIVATO} esito` }],
  resources: [],
  status: 'in_corso',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
} as never
const decision = {
  id: 'd1',
  title: 'Lavoro nuovo',
  context: 'offerta ricevuta',
  pros: [],
  cons: [],
  chosenDecision: 'accetto',
  honestMotivations: `${PRIVATO} motivazioni`,
  conclusionsSummary: `${PRIVATO} riassunto`,
  nextStepsPlan: 'chiamare lunedì',
  conclusion: `${PRIVATO} conclusione`,
  aiElaboration: `${PRIVATO} elaborazione`,
  lucidityAnalysis: `${PRIVATO} lucidità`,
  prayerNotes: `${PRIVATO} preghiera decisione`,
  goals: [],
  relatedResources: [],
  status: 'decisa',
  scale: 'piccola',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
} as never

function summary() {
  return buildStudySummary({
    period: 'settimana',
    sessions: [session],
    topics: [topic],
    decisions: [decision],
  })
}

test('riepilogo Diario di default: privato fuori da testo e HTML, resto dentro', () => {
  for (const out of [summaryToPlainText(summary()), summaryToHtml(summary())]) {
    assert.ok(!out.includes(PRIVATO), 'nessun marcatore privato nel file di default')
    assert.ok(out.includes('pregare con calma'), 'obiettivo sessione presente')
    assert.ok(out.includes('Filippesi 4:6'), 'Scrittura presente')
    assert.ok(out.includes('offerta ricevuta'), 'contesto decisione presente')
    assert.ok(out.includes('chiamare lunedì'), 'passi decisione presenti')
  }
})

test('riepilogo con scelta esplicita includePrivate: privato dentro', () => {
  const out = summaryToPlainText(summary(), { includePrivate: true })
  assert.ok(out.includes(`${PRIVATO} preghiera`))
  assert.ok(out.includes(`${PRIVATO} motivazioni`))
  assert.ok(summaryToHtml(summary(), { includePrivate: true }).includes(PRIVATO))
})

test('anteprima: elenco parti private presenti, in italiano semplice', () => {
  const parts = summaryPrivateParts(summary())
  assert.ok(parts.some((p) => p.includes('preghiere')))
  assert.ok(parts.some((p) => p.includes('motivazioni oneste')))
  assert.ok(parts.some((p) => p.includes('risposte')))
})

test('stripPrivateFromSummary: copia pulita, dati veri intatti', () => {
  const original = summary()
  const before = JSON.stringify(original)
  const stripped = stripPrivateFromSummary(original)
  assert.equal(JSON.stringify(original), before, 'originale non toccato')
  assert.ok(!JSON.stringify(stripped).includes(PRIVATO))
  assert.equal(stripped.sessions[0].goal, 'pregare con calma')
})

test('export-revise senza consenso: nessun invio, revisione solo locale', async () => {
  fetchCalls = []
  const { meta } = await reviseSummaryForExport(summary(), 'riepilogo')
  assert.equal(fetchCalls.length, 0, 'nessuna chiamata senza consenso')
  assert.equal(meta.engine, 'local')
  const discourse = await reviseDiscourseForExport({
    id: 'n1',
    title: 'Discorso',
    body: 'testo',
    sections: [{ id: 'x', kind: 'libera', title: 'Introduzione', body: 'testo' }],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  } as never)
  assert.equal(fetchCalls.length, 0, 'discorso: nessuna chiamata senza consenso')
  assert.equal(discourse.meta.engine, 'local')
})

test('export-revise con consenso: invia solo ciò che va nel file (senza privato)', async () => {
  fetchCalls = []
  const forFile = stripPrivateFromSummary(summary())
  const { meta } = await reviseSummaryForExport(forFile, 'riepilogo', 'I', {
    aiConsent: true,
  })
  assert.equal(fetchCalls.length, 1)
  assert.equal(fetchCalls[0].url, '/api/export-revise')
  assert.ok(!fetchCalls[0].body.includes(PRIVATO), 'privato non inviato nemmeno con consenso')
  assert.equal(meta.engine, 'ai')
})

const { useAppStore } = await import('../src/store/useAppStore.ts')
const { applyBackup, buildBackup, mergeBackup, parseBackup, settingsForBackup } =
  await import('../src/lib/backup.ts')

const SEGRETI = [
  'CHIAVE-GEMINI-SEGRETA',
  'CHIAVE-GEMINI-2-SEGRETA',
  'CHIAVE-GROQ-SEGRETA',
  'CHIAVE-OPENROUTER-SEGRETA',
  'CHIAVE-SYNC-SEGRETA',
  'TOKEN-ICLOUD-SEGRETO',
]

function seedSecrets() {
  const settings = useAppStore.getState().settings
  useAppStore.setState({
    settings: {
      ...settings,
      ai: {
        provider: 'free',
        geminiApiKey: SEGRETI[0],
        geminiApiKeys: [SEGRETI[1]],
        groqApiKey: SEGRETI[2],
        openRouterApiKey: SEGRETI[3],
      },
      cloudSync: { enabled: true, consent: true, syncKey: SEGRETI[4] },
      iCloud: {
        enabled: true,
        containerId: 'iCloud.esempio',
        apiToken: SEGRETI[5],
        environment: 'production',
      },
    } as never,
  })
}

test('backup: nessun segreto nel file, impostazioni non segrete restano', () => {
  seedSecrets()
  const json = JSON.stringify(buildBackup())
  for (const secret of SEGRETI) {
    assert.ok(!json.includes(secret), `segreto fuori dal backup: ${secret}`)
  }
  const backup = buildBackup()
  assert.equal(backup.data.settings.ai?.geminiApiKey, '')
  assert.deepEqual(backup.data.settings.ai?.geminiApiKeys, [])
  assert.equal(backup.data.settings.cloudSync?.syncKey, '')
  assert.equal(backup.data.settings.iCloud?.apiToken, '')
  assert.equal(backup.data.settings.language, useAppStore.getState().settings.language)
  // Le impostazioni vere sul dispositivo restano intatte.
  assert.equal(useAppStore.getState().settings.ai?.geminiApiKey, SEGRETI[0])
})

test('import backup senza segreti su stesso telefono: chiavi presenti restano', () => {
  seedSecrets()
  const backup = buildBackup()
  applyBackup(backup)
  const settings = useAppStore.getState().settings
  assert.equal(settings.ai?.geminiApiKey, SEGRETI[0], 'chiave AI non cancellata')
  assert.deepEqual(settings.ai?.geminiApiKeys, [SEGRETI[1]], 'chiavi extra non cancellate')
  assert.equal(settings.cloudSync?.syncKey, SEGRETI[4], 'chiave sync non cancellata')
  assert.equal(settings.iCloud?.apiToken, SEGRETI[5], 'token iCloud non cancellato')
})

test('import backup vecchio con chiavi: tollerato, non si rompe', () => {
  seedSecrets()
  const old = buildBackup()
  // Simula un backup creato prima di questo pacchetto: chiavi in chiaro.
  ;(old.data.settings as never as Record<string, unknown>).ai = {
    provider: 'free',
    geminiApiKey: 'CHIAVE-VECCHIA-DEL-BACKUP',
    geminiApiKeys: [],
  }
  ;(old.data.settings as never as Record<string, unknown>).cloudSync = {
    enabled: true,
    syncKey: 'JWS-VECCHIA-CHIAVE-SYNC',
  }
  const parsed = parseBackup(JSON.stringify(old))
  mergeBackup(parsed)
  // La chiave sync già presente sul dispositivo vince (comportamento esistente).
  assert.equal(useAppStore.getState().settings.cloudSync?.syncKey, SEGRETI[4])
})

test('settingsForBackup: anche openAi legacy ripulito', () => {
  const settings = {
    ...useAppStore.getState().settings,
    openAi: { apiKey: 'CHIAVE-LEGACY-SEGRETA', geminiApiKey: 'ALTRA-SEGRETA' },
  } as never
  const json = JSON.stringify(settingsForBackup(settings))
  assert.ok(!json.includes('CHIAVE-LEGACY-SEGRETA'))
  assert.ok(!json.includes('ALTRA-SEGRETA'))
})

test('dichiarazioni invio AI presenti nelle viste con testi personali', () => {
  const expectations: Array<[string, string[]]> = [
    ['src/views/DiarioView.tsx', ['ExportAiConsent', 'Includi anche le parti private', 'Anteprima']],
    ['src/views/DecisioniView.tsx', ['AiSendNotice', 'ExportPrivacyOptions']],
    ['src/views/StudioView.tsx', ['AiSendNotice', 'ExportPrivacyOptions']],
    ['src/views/DiscorsoView.tsx', ['AiSendNotice', 'ExportAiConsent']],
    ['src/views/ArgomentiView.tsx', ['AiSendNotice']],
    ['src/views/LettureBibbiaView.tsx', ['AiSendNotice']],
    ['src/views/VideoStudioView.tsx', ['AiSendNotice']],
    ['src/views/MinisteroView.tsx', ['AiSendNotice']],
    ['src/components/MinistryCardsPanel.tsx', ['AiSendNotice']],
    ['src/views/AssistenteView.tsx', ['servizio AI che hai configurato']],
    ['src/views/ImpostazioniView.tsx', ['non\n          sono nella copia']],
  ]
  for (const [path, needles] of expectations) {
    const source = read(path)
    for (const needle of needles) {
      assert.ok(source.includes(needle), `${path} contiene «${needle}»`)
    }
  }
  const notice = read('src/components/AiSendNotice.tsx')
  assert.ok(notice.includes('viene inviato al servizio AI che hai configurato'))
  assert.ok(notice.includes('Senza spunta'))
})
