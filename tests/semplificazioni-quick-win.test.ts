import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * Semplificazioni quick win 3-8: Home alleggerita, Impostazioni a elenco
 * corto, Assistente solo chat, Diario solo elenco, nomi chiari, spazi e
 * titoli. Controlli sul codice sorgente, come gli altri test di struttura:
 * niente funzionalità rimossa, tutto resta raggiungibile.
 */
const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

test('3. Home alleggerita: titolo grande, una scheda Oggi, backup riga discreta', () => {
  const home = read('src/views/HomeView.tsx')
  assert.ok(home.includes('<h1 className="page-title">Oggi</h1>'), 'titolo grande Oggi')
  assert.ok(home.includes('today-step'), 'una scheda Oggi col prossimo passo')
  assert.ok(home.includes('<ReviewPanel />'), 'ripasso piccolo resta')
  assert.ok(!home.includes('Strumenti di studio'), 'scorciatoie via: ci pensa il menu')
  assert.ok(home.includes('className="backup-line"'), 'backup come riga discreta')
  assert.ok(!home.includes('panel backup-reminder'), 'backup mai come scheda')
  // Pacchetto 7: ultima sessione visibile in «Altre cose di oggi» senza
  // doppioni; programma e video restano in «Altro» chiuso.
  assert.ok(home.includes('className="home-more"'), 'resto in Altro chiuso')
  assert.ok(home.includes('Altre cose di oggi'), 'altre cose di oggi senza triplicazioni')
  for (const label of ['Ultima sessione', 'Programma il prossimo studio', 'Video recenti']) {
    assert.ok(home.includes(label), `«${label}» resta raggiungibile`)
  }
})

test('4. Impostazioni elenco corto: 4 voci, tutto raggiungibile', () => {
  const settings = read('src/views/ImpostazioniView.tsx')
  for (const label of ['Aspetto', 'I tuoi dati', 'Sincronizzazione', 'Altre impostazioni']) {
    assert.ok(settings.includes(`<strong>${label}</strong>`), `voce «${label}»`)
  }
  assert.ok(settings.includes('Tutte le impostazioni'), 'ritorno all’elenco')
  // Ogni cosa di prima sta in una delle 4 schermate.
  for (const label of [
    'Tema',
    'Tre temi curati, sempre leggibili',
    '<summary>Copia di sicurezza (backup)</summary>',
    '<summary>Cestino</summary>',
    '<summary>Versioni salvate</summary>',
    '<summary>Bibbia senza rete</summary>',
    '<summary>Dati locali</summary>',
    'SyncSimplePanel part="sync"',
    '<summary>Motore AI, chiavi e voce</summary>',
    '<summary>Funzioni attive</summary>',
    '<summary>Ordine del menu</summary>',
    '<summary>Personalizzazione</summary>',
    '<summary>Promemoria</summary>',
    'Salva / condividi copia di sicurezza',
    'Importa e unisci',
    'Cancella tutti i dati locali',
  ]) {
    assert.ok(settings.includes(label), `«${label}» resta raggiungibile`)
  }
  const sync = read('src/components/SyncSimplePanel.tsx')
  assert.ok(sync.includes("part?: 'all' | 'sync' | 'versions'"), 'versioni separate dalla sincronizzazione')
  assert.ok(sync.includes('Versioni salvate su questo dispositivo'), 'versioni raggiungibili')
})

test('5. Assistente solo chat: campo grande, esempi, fonti piccole', () => {
  const assistant = read('src/views/AssistenteView.tsx')
  assert.ok(assistant.includes('<h1 className="page-title">Assistente</h1>'), 'titolo grande')
  assert.ok(assistant.includes('assistant-input'), 'campo grande')
  assert.ok(assistant.includes('assistant-examples'), 'domande esempio a chat vuota')
  assert.ok(assistant.includes('assistant-sources'), 'fonti piccole sotto la risposta')
  assert.ok(
    assistant.includes('Motore e chiavi (Impostazioni → Altre impostazioni)'),
    'motore e chiavi solo in Impostazioni → Altre impostazioni',
  )
  assert.ok(!assistant.includes('ai-provider'), 'niente scelta motore nella chat')
  assert.ok(!assistant.includes('type="password"'), 'niente campi chiave nella chat')
  // Collegamenti e salvataggi restano, chiusi sotto la chat.
  assert.ok(assistant.includes('Collegamenti jw.org trovati'), 'collegamenti apribili')
  assert.ok(assistant.includes('Salva per dopo'), 'salva per dopo resta')
})

test('6. Diario solo elenco per data: costanza e condivisione in Altro', () => {
  const diario = read('src/views/DiarioView.tsx')
  assert.ok(diario.includes('<h1 className="page-title">Diario</h1>'), 'titolo grande')
  assert.ok(diario.includes('Sessioni già fatte'), 'elenco sessioni in pagina')
  assert.ok(diario.includes('showStats'), 'costanza apribile da Altro')
  assert.ok(diario.includes("'La tua costanza'"), 'voce costanza in Altro')
  assert.ok(diario.includes('Condividi una scheda (PDF)'), 'condivisione in Altro')
  assert.ok(diario.includes('Salva riepilogo come file (EPUB o PDF)'), 'export in Altro')
  // L’elenco viene prima dei pannelli apribili.
  assert.ok(
    diario.indexOf('Sessioni già fatte') < diario.indexOf('aria-label="La tua costanza"'),
    'elenco prima delle statistiche',
  )
})

test('7. Nomi chiari: «Da leggere» ovunque, chiavi interne invariate', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? walk(path) : [path]
    })
  for (const file of walk(join(root, 'src'))) {
    if (!/\.(ts|tsx)$/.test(file)) continue
    const source = readFileSync(file, 'utf8')
    assert.ok(!source.includes('Da studiare'), `${file}: niente «Da studiare»`)
    assert.ok(!source.includes('Assistente AI'), `${file}: etichetta uniforme «Assistente»`)
  }
  const store = read('src/store/useAppStore.ts')
  assert.ok(store.includes("salvati: 'Da leggere'"), 'menu Da leggere')
  assert.ok(store.includes("assistente: 'Assistente'"), 'menu Assistente')
  const salvati = read('src/views/SalvatiView.tsx')
  assert.ok(salvati.includes('>Da leggere</h2>'), 'titolo Da leggere')
  assert.ok(salvati.includes('Segna come letto'), 'etichette uniformi letto/da leggere')
})

test('8. Spazi e titoli: sistema calmo, solo variabili dei temi', () => {
  const css = read('src/index.css')
  // Solo il blocco quick win: i pacchetti successivi (es. Pacchetto 4
  // «Scuro leggibile») hanno i loro test di contrasto dedicati.
  const block = css.slice(
    css.indexOf('Semplificazioni quick win 3-8'),
    css.indexOf('Pacchetto 4 «Scuro leggibile ovunque»'),
  )
  assert.ok(block.includes('.page-title'), 'titolo sezione grande')
  assert.ok(block.includes('clamp(2rem, 6vw, 2.6rem)'), 'titolo grande ma leggibile')
  assert.ok(block.includes('.settings-entry'), 'righe elenco Impostazioni')
  assert.ok(block.includes('.backup-line'), 'riga backup discreta')
  assert.ok(block.includes('.assistant-input'), 'campo chat grande')
  assert.ok(block.includes('.assistant-sources'), 'fonti piccole')
  // Niente colori fissi nuovi che rompano temi/contrasto/serale:
  // solo il bianco del testo sulla hero, come prima.
  const fixed = block.match(/#[0-9a-fA-F]{3,8}/g) || []
  assert.deepEqual([...new Set(fixed)], ['#f7fbf8'])
  assert.ok(block.includes('var(--surface)'), 'schede dal tema')
  assert.ok(block.includes('var(--text)'), 'testo dal tema')
  assert.ok(block.includes('var(--muted)'), 'testo secondario dal tema')
})
