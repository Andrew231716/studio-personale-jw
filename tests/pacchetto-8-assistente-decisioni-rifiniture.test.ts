import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  cleanSources,
  isSourceCited,
  markCitedSources,
  splitSources,
} from '../src/lib/assistantSources'
import { extractGoalsFromPlan } from '../src/lib/decisionGoals'
import { resolveCalmThemeId } from '../src/lib/calmThemes'
import { cloudSyncHonestLabel } from '../src/lib/cloudSync'
import { summaryFileSlug } from '../src/lib/exportStudy'
import { getPeriodRange } from '../src/lib/studySummary'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Assistente: citata solo se link o titolo compaiono nella risposta', () => {
  const sources = cleanSources([
    { title: 'Come rafforzare la fede in Geova', url: 'https://www.jw.org/it/biblioteca/articoli/fede/' },
    { title: 'Articolo sulla preghiera quotidiana', url: 'https://www.jw.org/it/biblioteca/articoli/preghiera/' },
    { title: 'Video sulla fiducia', url: 'https://www.jw.org/it/biblioteca/video/fiducia/' },
  ])
  const answer =
    'Come spiega «Come rafforzare la fede in Geova», la preghiera aiuta. Vedi https://www.jw.org/it/biblioteca/video/fiducia/'
  const marked = markCitedSources(answer, sources)
  const { cited, consulted } = splitSources(marked)
  assert.deepEqual(cited.map((s) => s.title), ['Come rafforzare la fede in Geova', 'Video sulla fiducia'])
  assert.deepEqual(consulted.map((s) => s.title), ['Articolo sulla preghiera quotidiana'])
  assert.equal(isSourceCited('Risposta generica senza nomi.', sources[0]), false)
  // Fonti vecchie senza marca: consultate, mai citate per finta.
  assert.equal(splitSources(sources).cited.length, 0)
  assert.equal(splitSources(sources).consulted.length, 3)
  const view = read('src/views/AssistenteView.tsx')
  assert.match(view, /Fonti jw\.org citate nella risposta/)
  assert.match(view, /Risultati di ricerca consultati/)
  assert.match(view, /non citati nella risposta/)
  assert.doesNotMatch(view, /<strong>Fonti jw\.org<\/strong>/)
})

test('Decisioni: obiettivi solo dai passi, mai da pro/contro/conseguenze', () => {
  const plan = [
    'Obiettivi / passi possibili',
    '1. Pregare su come attuare la scelta fatta',
    '2. Scrivere tre azioni concrete entro sette giorni',
    '',
    'Possibili conseguenze da considerare',
    'Effetti positivi possibili:',
    '• Pro audit: più tempo per la famiglia',
    'Rischi / costi da gestire:',
    '• Contro audit: orari difficili da gestire',
    '• Conseguenza: stanchezza nelle prime settimane',
    '',
    'Come verificare tra 2-4 settimane',
    '- Ho mantenuto le nuove abitudini?',
  ].join('\n')
  assert.deepEqual(extractGoalsFromPlan(plan), [
    'Pregare su come attuare la scelta fatta',
    'Scrivere tre azioni concrete entro sette giorni',
  ])
  // Formato AI numerato con sezioni.
  const ai = [
    '1. Obiettivo principale: vivere la scelta con calma',
    '2. Passi concreti numerati',
    '1. Parlare con la famiglia entro domenica',
    '2. Preparare il materiale per la prossima settimana',
    '3. Possibili conseguenze positive',
    '- Più pace di coscienza ogni giorno',
    '4. Possibili conseguenze difficili / rischi da gestire',
    '- Stanchezza e fraintendimenti possibili',
  ].join('\n')
  const goals = extractGoalsFromPlan(ai)
  assert.ok(goals.includes('Parlare con la famiglia entro domenica'))
  assert.ok(!goals.some((g) => /pace di coscienza|Stanchezza/.test(g)))
  // Senza sezione passi: niente obiettivi inventati.
  assert.deepEqual(extractGoalsFromPlan('- Pro: vicino a casa\n- Contro: orari lunghi'), [])
  assert.deepEqual(extractGoalsFromPlan(''), [])
})

test('Sync: attiva solo dopo successo verificato, offline resta in attesa', () => {
  assert.match(
    cloudSyncHonestLabel({ pending: true, enabled: false, status: 'offline', online: false }),
    /In attesa di connessione — non ancora attiva/,
  )
  assert.match(
    cloudSyncHonestLabel({ pending: true, enabled: false, status: 'error', online: true }),
    /non ancora attiva/,
  )
  assert.equal(
    cloudSyncHonestLabel({ enabled: true, verifiedAt: '2026-12-21T10:00:00Z', status: 'ready' }),
    'Attiva e sincronizzata',
  )
  assert.match(
    cloudSyncHonestLabel({ enabled: true, verifiedAt: '2026-12-21T10:00:00Z', status: 'error' }),
    /ultima sincronizzazione non riuscita/,
  )
  const lib = read('src/lib/cloudSync.ts')
  assert.match(lib, /pending: true/)
  assert.match(lib, /verifiedAt: result\.updatedAt/)
  assert.doesNotMatch(lib, /cloudSync: \{ enabled: true, consent: true, syncKey: key \}/)
  const panel = read('src/components/CloudSyncPanel.tsx')
  assert.match(panel, /cloudSyncHonestLabel/)
  assert.match(panel, /Non è ancora attiva/)
})

test('Offline: sezione mai visitata si riapre da sola al ritorno rete', () => {
  const app = read('src/App.tsx')
  assert.match(app, /addEventListener\('online', onOnline\)/)
  assert.match(app, /si apre da sola/)
  assert.match(app, /Riprova ad aprire/)
  assert.doesNotMatch(app, /ricarica la pagina per aprirla/)
})

test('Tema Automatico: segue il telefono, scelta salvata come preset', () => {
  assert.equal(resolveCalmThemeId({ preset: 'automatico' }, true), 'scuro')
  assert.equal(resolveCalmThemeId({ preset: 'automatico' }, false), 'chiaro')
  assert.equal(resolveCalmThemeId({ preset: 'caldo' }, true), 'caldo')
  const app = read('src/App.tsx')
  assert.match(app, /prefers-color-scheme: dark/)
  assert.match(app, /addEventListener\?\.\('change'/)
  const settings = read('src/views/ImpostazioniView.tsx')
  assert.match(settings, /Automatico/)
  assert.match(settings, /Segue Chiaro\/Scuro del telefono/)
  assert.match(settings, /preset: 'automatico'/)
})

test('Label associate: Decisioni, Impostazioni e campi ovunque', () => {
  for (const path of [
    'src/views/DecisioniView.tsx',
    'src/views/ImpostazioniView.tsx',
    'src/views/SalvatiView.tsx',
    'src/views/SessioneView.tsx',
    'src/views/StudioView.tsx',
    'src/views/VideoStudioView.tsx',
  ]) {
    const source = read(path)
    assert.doesNotMatch(source, /<label>(?![^<]*<input)/, `${path}: label senza htmlFor`)
  }
  const expandable = read('src/components/ExpandableField.tsx')
  assert.match(expandable, /htmlFor=\{inputId\}/)
  assert.match(expandable, /aria-label=\{label\}/)
})

test('Impostazioni: Su/Giù estremi, voce con esito, versione con conferma, statistiche', () => {
  const settings = read('src/views/ImpostazioniView.tsx')
  assert.match(settings, /disabled=\{index === 0\}/)
  assert.match(settings, /disabled=\{index === settings\.navOrder\.length - 1\}/)
  assert.match(settings, /La voce sta parlando: se la senti, funziona/)
  assert.match(settings, /Prova finita/)
  assert.doesNotMatch(settings, /· ·/)
  assert.match(settings, /Scritture aperte di recente/)
  const versions = read('src/components/SyncSimplePanel.tsx')
  assert.match(versions, /Eliminare questa copia\?/)
  assert.match(versions, /Sì, elimina la copia/)
})

test('Diario: 1 studio / N studi e nome file mese con data locale', () => {
  const diario = read('src/views/DiarioView.tsx')
  assert.match(diario, /m\.count === 1 \? 'studio' : 'studi'/)
  // Mese che inizia a mezzanotte locale: il nome file resta quel mese.
  const range = getPeriodRange('mese', new Date(2026, 11, 21))
  const slug = summaryFileSlug({
    period: 'mese',
    range,
    generatedAt: new Date().toISOString(),
    sessions: [],
    topics: [],
    decisions: [],
    totalMinutes: 0,
  } as never)
  assert.equal(slug, 'jw-studio-riepilogo-mese-2026-12-01')
  assert.doesNotMatch(read('src/lib/exportStudy.ts'), /range\.start\.toISOString/)
})

test('Tocci ≥40px e card senza scroll interno nascosto', () => {
  const css = read('src/index.css')
  const p8 = css.slice(css.indexOf('Pacchetto 8'))
  assert.match(p8, /min-height: 44px/)
  assert.match(p8, /\.assistant-sources a/)
  assert.match(p8, /min-height: 40px/)
  assert.match(p8, /\.chat,[\s\S]*max-height: none/)
  assert.match(p8, /\.proscons-scroll/)
})

test('Vocabolario: Scrittura dove indica una Scrittura, mai Testo base', () => {
  const visible = [
    'src/views/DecisioniView.tsx',
    'src/views/SessioneView.tsx',
    'src/views/LettureBibbiaView.tsx',
    'src/components/JwSearch.tsx',
    'src/components/ReviewPanel.tsx',
    'src/components/ScriptureAssist.tsx',
    'src/components/ScripturePopup.tsx',
  ]
    .map(read)
    .join('\n')
  assert.doesNotMatch(visible, /Aggiungi versetto|Aiuto versetti|Tema o versetto|Versetto non trovato|Mostra altri versetti/)
  assert.match(visible, /Aggiungi Scrittura/)
  assert.doesNotMatch(visible, /Testo base/)
})
