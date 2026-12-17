import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * Semplificazione priorità 4: un pulsante principale per schermata e
 * «Altro» in alto a destra per export/AI/stampa/azioni secondarie.
 * Controlli sul codice sorgente, come gli altri test di struttura.
 */
const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

test('componente Altro: chiuso di default, aria-expanded, Esc, tocchi 44px', () => {
  const menu = read('src/components/AltroMenu.tsx')
  assert.ok(menu.includes('aria-expanded={open}'), 'aria-expanded sul pulsante Altro')
  assert.ok(menu.includes("event.key === 'Escape'"), 'Esc chiude il menu')
  assert.ok(menu.includes('pointerdown'), 'tocco fuori chiude il menu')
  assert.ok(menu.includes("label = 'Altro'"), 'etichetta semplice «Altro»')
  const css = read('src/index.css')
  assert.ok(css.includes('.altro-menu-btn'), 'stile pulsante Altro')
  assert.ok(css.includes('.altro-menu-panel > button'), 'stile voci del menu')
  assert.ok(css.includes('min-height: 44px'), 'tocchi comodi almeno 44px')
  assert.ok(css.includes('.btn.discreto'), 'secondari come testo discreto')
  // Colori da variabili tema: la lettura serale/scura non si rompe.
  const altroCss = css.slice(css.indexOf('.altro-menu {'))
  assert.ok(altroCss.includes('background: var(--surface)'), 'pannello dal tema')
  assert.ok(altroCss.includes('color: var(--text)'), 'testo dal tema')
})

test('ogni sezione principale ha Altro con le azioni secondarie', () => {
  const sections: Array<[string, string[]]> = [
    ['src/views/HomeView.tsx', ['Salva / condividi copia di sicurezza', 'Apri Diario']],
    ['src/views/ArgomentiView.tsx', ['Rinomina', 'Archivia', 'Elimina argomento']],
    ['src/views/StudioView.tsx', ['AI: obiettivi', 'Salva / condividi PDF', 'Salva / condividi EPUB', 'Elimina tutto']],
    ['src/views/DiarioView.tsx', ['Condividi una scheda (PDF)', 'Salva riepilogo come file', 'Elimina sessione']],
    ['src/views/LettureBibbiaView.tsx', ['approfondimento AI', 'Salva tutti i materiali']],
    ['src/views/MinisteroView.tsx', ['Cerca articoli su jw.org', 'Apri in Discorso']],
    ['src/components/MinistryCardsPanel.tsx', ['Stampa scheda', 'Duplica scheda', 'Elimina scheda']],
    ['src/views/DecisioniView.tsx', ['Salva / condividi PDF', 'Elimina decisione', 'Apri obiettivi']],
    ['src/views/ObiettiviDecisioniView.tsx', ['Vai a Decisioni', 'Elimina obiettivo']],
    ['src/views/VideoStudioView.tsx', ['Cerca un video su jw.org', 'Elimina trascrizione']],
    ['src/views/PdfJwpubView.tsx', ['Crea argomento nel Quaderno']],
    ['src/views/SalvatiView.tsx', ['Segna come letto', 'Rimuovi materiale']],
    ['src/views/AssistenteView.tsx', ['Pulisci chat', 'Inserisci nel Quaderno']],
    ['src/components/TrashPanel.tsx', ['Svuota il cestino', 'Cancella per sempre']],
  ]
  for (const [path, labels] of sections) {
    const source = read(path)
    assert.ok(source.includes('<AltroMenu'), `${path}: menu Altro presente`)
    for (const label of labels) {
      assert.ok(source.includes(label), `${path}: «${label}» resta raggiungibile`)
    }
  }
})

test('niente pulsanti pieni secondari nelle schermate principali', () => {
  // Discorso e Sessione erano già semplificate: restano con un solo pieno.
  const discorso = read('src/views/DiscorsoView.tsx')
  assert.ok(discorso.includes('Altro: aiuto intelligente, salva come file ed elimina'), 'Discorso: Altro esistente')
  const sessione = read('src/views/SessioneView.tsx')
  assert.ok(sessione.includes('session-pause-row'), 'Sessione: pausa/ricomincia sempre visibili')
  // I temi suggeriti della ricerca jw.org stanno chiusi, non in 13 chip.
  const search = read('src/components/JwSearch.tsx')
  assert.ok(search.includes('<summary>Temi suggeriti</summary>'), 'temi suggeriti chiusi')
  // Il campo espandibile non ha più il pulsante «Apri» duplicato.
  const field = read('src/components/ExpandableField.tsx')
  assert.ok(!field.includes('expandable-open'), 'niente pulsante Apri duplicato')
  assert.ok(field.includes('aria-label={`Apri ${label}`}'), 'anteprima con etichetta chiara')
})
