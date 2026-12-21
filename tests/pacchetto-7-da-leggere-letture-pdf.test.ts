import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  findSavedDuplicate,
  isJwUrl,
  openLinkLabel,
  parsePastedLink,
  savedResourceMatches,
} from '../src/lib/savedLink.ts'
import { isJwHost, resolveOpenLinks } from '../src/lib/jwLibrary.ts'
import {
  chapterRefFromBibleCode,
  gentleEnrichmentMessage,
  resumeChapterIndex,
  versesFromChapterHtml,
} from '../src/lib/chapterReader.ts'
import {
  EMPTY_PDF_MESSAGE,
  assertExtractHasText,
  isExtractEmpty,
  pdfToolErrorMessage,
} from '../src/lib/pdfEpubGuard.ts'
import { resolveTimeRange } from '../src/lib/vtt.ts'
import type { SavedResource } from '../src/types.ts'

/**
 * Pacchetto 7 «Da leggere, Letture, PDF» (+ Video) — verifica completa
 * 21 dicembre 2026:
 * - Da leggere: link non-JW con pulsanti «jw.org»/«JW Library» verso
 *   l'esterno; nessun incolla-link manuale; ricerca solo titolo.
 * - Letture: capitoli preparati offline senza lettore nella sezione;
 *   errore AI tecnico sopra percorso già salvato; ripresa solo al
 *   primo non letto.
 * - PDF→EPUB: EPUB vuoto creato con successo; primo uso offline
 *   «Connessione assente o debole» per un file locale.
 * - Video: risultati ricerca sotto le trascrizioni salvate;
 *   intervallo invertito scambiato in silenzio.
 */

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

function saved(partial: Partial<SavedResource>): SavedResource {
  return {
    id: 'x',
    title: 'Titolo',
    url: 'https://www.jw.org/it/',
    kind: 'article',
    savedAt: '2026-12-21T00:00:00.000Z',
    ...partial,
  }
}

test('Da leggere: etichette oneste, JW solo per link JW veri', () => {
  assert.equal(isJwUrl('https://www.jw.org/it/biblioteca/'), true)
  assert.equal(isJwUrl('https://wol.jw.org/it/wol/h/r6/lp-i'), true)
  assert.equal(isJwUrl('https://esempio.it/articolo'), false)
  assert.equal(isJwUrl('https://jw.org.evil.example/'), false)
  assert.equal(isJwHost('https://www.jw.org/finder?docid=1102016001'), true)
  assert.equal(openLinkLabel('https://www.jw.org/it/', true), 'jw.org')
  assert.equal(openLinkLabel('https://www.esempio.it/a'), 'Apri il sito (esempio.it)')
  assert.equal(openLinkLabel('https://esempio.it/a', true), 'Apri il sito (esempio.it)')

  // Link esterno: nessun pulsante JW Library inventato, web = sito vero.
  const external = resolveOpenLinks({ url: 'https://esempio.it/articolo?docid=1102016001' })
  assert.equal(external.webUrl, 'https://esempio.it/articolo?docid=1102016001')
  assert.equal(external.libraryOpenUrl, null)
  assert.equal(external.canOpenLibrary, false)

  // Link JW vero: pulsanti JW come prima.
  const jw = resolveOpenLinks({ url: 'https://www.jw.org/finder?docid=1102016001' })
  assert.match(jw.libraryOpenUrl || '', /jw\.org\/finder/)
  assert.match(jw.webUrl || '', /jw\.org/)

  const buttons = read('src/components/JwOpenButtons.tsx')
  assert.match(buttons, /openLinkLabel\(webUrl, compact\)/)
  assert.doesNotMatch(buttons, /libraryOpenUrl = links\.libraryOpenUrl \|\| webUrl/)
})

test('Da leggere: incolla un link manuale, JW e non-JW, duplicati ed errori semplici', () => {
  const external = parsePastedLink('https://esempio.it/come-preparare-il-pane', '', 'da provare')
  assert.equal(external.ok, true)
  if (external.ok) {
    assert.equal(external.resource.title, 'Come preparare il pane')
    assert.equal(external.resource.notes, 'da provare')
    assert.equal(external.resource.docid, undefined)
  }
  const titled = parsePastedLink('esempio.it/video/123', 'Il mio titolo')
  assert.equal(titled.ok, true)
  if (titled.ok) {
    assert.equal(titled.resource.url, 'https://esempio.it/video/123')
    assert.equal(titled.resource.title, 'Il mio titolo')
    assert.equal(titled.resource.kind, 'video')
  }
  const jw = parsePastedLink('https://www.jw.org/finder?docid=1102016001&wtlocale=I')
  assert.equal(jw.ok, true)
  if (jw.ok) assert.equal(jw.resource.docid, '1102016001')

  assert.equal(parsePastedLink('').ok, false)
  const bad = parsePastedLink('non un link!!')
  assert.equal(bad.ok, false)
  if (!bad.ok) assert.match(bad.message, /non sembra un link valido/)
  assert.equal(parsePastedLink('javascript:alert(1)').ok, false)

  const existing = [saved({ id: '1', title: 'Pane', url: 'https://esempio.it/pane?utm_source=x' })]
  const dup = findSavedDuplicate(existing, { url: 'https://esempio.it/pane/' })
  assert.equal(dup?.id, '1')
  assert.equal(findSavedDuplicate(existing, { url: 'https://esempio.it/altro' }), undefined)

  const view = read('src/views/SalvatiView.tsx')
  assert.match(view, /Incolla un link/)
  assert.match(view, /parsePastedLink\(pasteLink, pasteTitle, pasteNote\)/)
  assert.match(view, /findSavedDuplicate\(savedResources, parsed\.resource\)/)
  assert.match(view, /già in «Da leggere»/)
  assert.match(view, /Link esterno: \{linkHost\(r\.url\)\}/)
})

test('Da leggere: la ricerca trova anche note e descrizione', () => {
  const item = saved({
    title: 'Articolo sulla fiducia',
    notes: 'da rileggere prima del congresso',
    sourceQuery: 'fiducia in Geova',
    url: 'https://esempio.it/fiducia',
  })
  assert.equal(savedResourceMatches(item, 'fiducia'), true)
  assert.equal(savedResourceMatches(item, 'congresso'), true)
  assert.equal(savedResourceMatches(item, 'rileggere congresso'), true)
  assert.equal(savedResourceMatches(item, 'esempio.it'), true)
  assert.equal(savedResourceMatches(item, 'inesistente'), false)
  assert.equal(savedResourceMatches(item, ''), true)
  const view = read('src/views/SalvatiView.tsx')
  assert.match(view, /savedResourceMatches\(resource, query\)/)
  assert.match(view, /Cerca per titolo, nota o descrizione/)
})

test('Letture: lettore offline dei capitoli preparati, nella sezione', () => {
  assert.deepEqual(chapterRefFromBibleCode('19003005'), { book: 19, chapter: 3 })
  assert.deepEqual(chapterRefFromBibleCode('1001001'), { book: 1, chapter: 1 })
  assert.equal(chapterRefFromBibleCode('abc'), null)
  assert.equal(chapterRefFromBibleCode(undefined), null)

  const html =
    '<span id="v19-3-1">1 <span>Testo della prima Scrittura.</span></span>' +
    '<span id="v19-3-2">2 Seconda Scrittura del capitolo.</span>' +
    '<span id="v19-4-1">1 Altro capitolo, da ignorare.</span>'
  assert.deepEqual(versesFromChapterHtml(html, 19, 3), [
    { verse: 1, text: 'Testo della prima Scrittura.' },
    { verse: 2, text: 'Seconda Scrittura del capitolo.' },
  ])

  const bibleText = read('src/lib/bibleText.ts')
  assert.match(bibleText, /export async function readChapterHtml/)
  assert.match(bibleText, /getSavedChapterHtml/)
  assert.match(bibleText, /non è ancora preparato per la lettura senza rete/)

  const view = read('src/views/LettureBibbiaView.tsx')
  assert.match(view, /Leggi il capitolo qui, anche senza rete/)
  assert.match(view, /Leggi qui, anche senza rete/)
  assert.match(view, /Testo salvato sul telefono \(jw\.org\): lo leggi anche senza rete/)
  assert.match(view, /openChapterReader\(/)
  assert.match(view, /versesFromChapterHtml\(html, ref\.book, ref\.chapter\)/)
})

test('Letture: errore approfondimento gentile, percorso salvato dichiarato', () => {
  for (const offline of [true, false]) {
    const message = gentleEnrichmentMessage(offline)
    assert.match(message, /Il percorso è salvato e puoi già leggerlo/)
    assert.doesNotMatch(message, /HTTP|fetch|API|error|failed/i)
  }
  const view = read('src/views/LettureBibbiaView.tsx')
  assert.match(view, /gentleEnrichmentMessage\(true\)/)
  assert.match(view, /gentleEnrichmentMessage\(false\)/)
  assert.doesNotMatch(view, /Approfondimento AI non riuscito/)
  assert.doesNotMatch(view, /Connessione assente\. Riprova quando torna la rete/)
})

test('Letture: ripresa dove eri, anche in rilettura, ricordata per percorso', () => {
  // Salvato il capitolo 1 (già letto): si torna lì, non al primo non letto (3).
  assert.equal(resumeChapterIndex(1, 3, 5), 1)
  assert.equal(resumeChapterIndex(undefined, 3, 5), 3)
  assert.equal(resumeChapterIndex(undefined, -1, 5), 4)
  assert.equal(resumeChapterIndex(99, 2, 5), 2)
  assert.equal(resumeChapterIndex(0, 0, 0), 0)

  const store = read('src/store/useAppStore.ts')
  assert.match(store, /chapterByPlan: Record<string, number>/)
  assert.match(store, /chapterByPlan\[planId\] = Math\.floor\(index\)/)
  const view = read('src/views/LettureBibbiaView.tsx')
  assert.match(view, /resumeChapterIndex\(savedChapterIndex, firstUnread, readingTexts\.length\)/)
  assert.match(view, /chapterByPlan: \{ \.\.\.readingResume\.chapterByPlan, \[active\.id\]: next \}/)
})

test('PDF: EPUB vuoto bloccato con errore semplice, nessun file', () => {
  assert.equal(isExtractEmpty(''), true)
  assert.equal(isExtractEmpty('  \n (Pagina senza testo) 12345 '.replace(/[^0-9 ]/g, '')), true)
  assert.equal(isExtractEmpty('Un testo vero e leggibile del documento.'), false)
  assert.throws(() => assertExtractHasText(''), /Non ho creato l’EPUB/)
  assert.throws(() => assertExtractHasText('   '), /scansione solo immagini/)
  assert.doesNotThrow(() => assertExtractHasText('Testo sufficiente per un libro.'))
  assert.match(EMPTY_PDF_MESSAGE, /Non ho creato l’EPUB/)

  const convert = read('src/lib/pdfToEpub.ts')
  assert.match(convert, /assertExtractHasText\(extract\.fullText\)/)
  const view = read('src/views/PdfJwpubView.tsx')
  assert.match(view, /if \(extract && isExtractEmpty\(extract\.fullText\)\)/)
  assert.match(view, /EMPTY_PDF_MESSAGE/)
})

test('PDF: offline primo uso messaggio giusto e worker precaricato', () => {
  const chunkError = new Error(
    'Failed to fetch dynamically imported module: https://example/assets/pdfExtract.js',
  )
  const offline = pdfToolErrorMessage(chunkError, false)
  assert.match(offline || '', /prima apertura con connessione/)
  assert.doesNotMatch(offline || '', /Connessione assente o debole/)
  assert.match(pdfToolErrorMessage(chunkError, true) || '', /Riprova tra poco/)
  assert.equal(pdfToolErrorMessage(new Error('PDF corrotto'), false), null)

  // Il manifest del service worker include anche i pezzi su richiesta
  // (strumento PDF + worker pdf.js): precaricati alla prima apertura.
  const vite = read('vite.config.ts')
  assert.match(vite, /chunk\.dynamicImports/)
  const sw = read('public/sw.js')
  assert.match(sw, /jw-studio-shell-v8/)
  assert.match(sw, /sw-manifest\.json/)
  const view = read('src/views/PdfJwpubView.tsx')
  assert.match(view, /pdfToolErrorMessage\(e, navigator\.onLine\)/)
  assert.match(view, /funziona anche senza rete/)
})

test('Video: risultati ricerca in vista, prima delle trascrizioni salvate', () => {
  const view = read('src/views/VideoStudioView.tsx')
  assert.match(view, /id="video-search-results"/)
  assert.match(view, /Risultati della ricerca \(\$\{searchHits\.length\}\)/)
  assert.match(view, /searchHits\.length > 0 \? \(/)
  assert.match(view, /getElementById\('video-search-results'\)/)
  // Nel ramo con ricerca, il blocco risultati viene prima delle salvate.
  const branch = view.slice(view.indexOf('searchHits.length > 0 ? ('))
  assert.ok(
    branch.indexOf('Risultati della ricerca') < branch.indexOf('Trascrizioni salvate'),
    'risultati prima delle salvate',
  )
})

test('Video: intervallo invertito dichiarato, mai scambiato in silenzio', () => {
  const inverted = resolveTimeRange('8', '2', 600)
  assert.equal(inverted.startSec, 120)
  assert.equal(inverted.endSec, 480)
  assert.equal(inverted.swapped, true)
  assert.match(inverted.notice, /Avevi scritto da 8:00 a 2:00/)
  assert.match(inverted.notice, /messi in ordine, da 2:00 a 8:00/)

  const normal = resolveTimeRange('2', '8', 600)
  assert.equal(normal.swapped, false)
  assert.equal(normal.notice, '')
  const open = resolveTimeRange('2', '', 600)
  assert.equal(open.endSec, 600)
  assert.equal(open.swapped, false)

  const view = read('src/views/VideoStudioView.tsx')
  assert.match(view, /resolveTimeRange\(startMin, endMin, totalSec\)/)
  assert.match(view, /\{range\.notice && \(/)
})
