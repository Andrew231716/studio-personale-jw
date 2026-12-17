import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { mergeAppSettings, useAppStore } from '../src/store/useAppStore'

/**
 * Pacchetto 4: una sola modalità. Niente interruttore, niente funzioni
 * nascoste: le secondarie stanno in «Altro» o in pannelli chiusi.
 * La vecchia preferenza salvata resta nei dati ma viene ignorata.
 */
const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function allSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? allSources(path) : [path]
  })
}

test('una sola modalità: nessun interruttore, nessuna classe che nasconde', () => {
  assert.ok(!existsSync(join(root, 'src/lib/displayMode.ts')), 'displayMode.ts rimosso')
  for (const file of allSources(join(root, 'src'))) {
    if (!/\.(ts|tsx|css)$/.test(file)) continue
    const source = readFileSync(file, 'utf8')
    for (const banned of [
      'mode-semplice',
      'mode-completa',
      'advanced-only',
      'advancedOnly',
      'display-mode-switch',
      'Come vuoi vedere l’app?',
      'Modalità Semplice o Completa',
    ]) {
      assert.ok(!source.includes(banned), `${file}: niente «${banned}»`)
    }
  }
  const impostazioni = read('src/views/ImpostazioniView.tsx')
  assert.ok(impostazioni.includes('<strong>Altre impostazioni</strong>'), 'voce rinominata')
  assert.ok(
    impostazioni.includes('Di solito non serve toccarle'),
    'spiegazione semplice per Altre impostazioni',
  )
  assert.ok(!impostazioni.includes('<strong>Avanzate</strong>'), 'niente più «Avanzate»')
  // Prototipo non prominente: chiuso dentro Altre impostazioni.
  assert.ok(
    impostazioni.indexOf('Guarda il prototipo') >
      impostazioni.indexOf("section === 'altre'"),
    'prototipo solo in Altre impostazioni',
  )
  assert.ok(
    impostazioni.includes('<summary>Prototipo del nuovo aspetto</summary>'),
    'prototipo in pannello chiuso',
  )
  // Import backup visibile accanto a Esporta, non solo in Altro.
  assert.ok(impostazioni.includes('Importa e unisci'), 'import backup resta')
  assert.ok(
    impostazioni.indexOf('Salva / condividi copia di sicurezza') < impostazioni.indexOf('Importa e unisci'),
    'import accanto a export',
  )
})

test('vecchia preferenza salvata: conservata nei dati, ignorata a schermo', () => {
  const settings = useAppStore.getState().settings
  assert.ok(!('displayMode' in settings), 'nuova installazione senza displayMode')
  // Backup/sync vecchi con la preferenza: passa senza normalizzazione,
  // così nessun dato si perde, ma nessuna vista la legge più.
  const merged = mergeAppSettings(settings, { displayMode: 'semplice' })
  assert.equal(merged.displayMode, 'semplice', 'vecchio valore conservato')
  const mergedOther = mergeAppSettings(merged, { displayMode: 'completa' })
  assert.equal(mergedOther.displayMode, 'completa', 'anche l’altro valore passa')
  const types = read('src/types.ts')
  assert.ok(types.includes('@deprecated'), 'campo documentato come deprecato')
  assert.ok(types.includes('Viene ignorata'), 'documentato che viene ignorata')
})

test('funzioni prima nascoste ora raggiungibili in Altro o pannelli chiusi', () => {
  const checks: Array<[string, string[]]> = [
    ['src/views/VideoStudioView.tsx', [
      'Altro: trascrizioni salvate e video da scegliere',
      'Trascrizioni salvate',
      'Salva trascrizione qui',
      'Cerca un video su jw.org',
      'Risultati video',
    ]],
    ['src/views/PdfJwpubView.tsx', ['Leggi e prepara', 'Crea e salva EPUB', 'Altro: altre azioni per il PDF']],
    ['src/views/DiscorsoView.tsx', [
      'Altro: aiuto intelligente, salva come file ed elimina',
      'Elimina discorso',
      'Altro per questo blocco: revisione e tagli',
    ]],
    ['src/views/DiarioView.tsx', ['La tua costanza', 'Condividi una scheda', 'Salva riepilogo come file']],
    ['src/views/HomeView.tsx', [
      'Altro: programma e video recenti',
      'Programma il prossimo studio',
      'Ultima sessione',
    ]],
    ['src/views/SessioneView.tsx', [
      'Sessione guidata',
      'Pausa: salva e torna a Oggi',
      'Ricomincia da capo',
      'Completa sessione',
    ]],
    ['src/views/LettureBibbiaView.tsx', ['Testo completo e scritture collegate']],
    ['src/components/SyncSimplePanel.tsx', ['Altra strada:']],
    ['src/views/AssistenteView.tsx', [
      'Contesto:',
      'la domanda viene inviata con questo contesto',
      'Pulire la chat?',
      'Pulisci chat',
    ]],
  ]
  for (const [path, labels] of checks) {
    const source = read(path)
    for (const label of labels) {
      assert.ok(source.includes(label), `${path}: «${label}» raggiungibile`)
    }
  }
  // Sessione: pausa/ricomincia fuori da un pannello chiuso, sempre visibili.
  const sessione = read('src/views/SessioneView.tsx')
  assert.ok(sessione.includes('session-pause-row'), 'riga pausa sempre visibile')
  assert.ok(!sessione.includes('session-altro'), 'niente più Altro nascosto in Sessione')
  // Assistente: la riga contesto sta prima del campo domanda.
  const assistente = read('src/views/AssistenteView.tsx')
  assert.ok(
    assistente.indexOf('assistant-context-line') < assistente.indexOf('id="ai-input"'),
    'contesto visibile prima di scrivere/inviare',
  )
})
