import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  manualDurationPatch,
  nextDurationFieldValue,
  parseManualDuration,
} from '../src/lib/discourseDuration.ts'
import { decodeHtmlEntities, stripHtmlText } from '../src/lib/htmlText.ts'
import {
  buildMinistryCardText,
  buildMinistryNoteText,
  shareTextWithFallback,
} from '../src/lib/ministryCardText.ts'
import { ministryDisplayTitle } from '../src/lib/ministryAssist.ts'
import { searchJw, searchJwDeep } from '../src/lib/jwApi.ts'

/**
 * Pacchetto 6 «Discorso e Ministero» (verifica completa 21 dicembre 2026):
 * - secondi della durata manuale quasi impossibili col tocco
 *   (7 + «05» → 7:00, 12 + «34» → 12:00, in silenzio);
 * - due timer «Prova» diversi, uno non salvava;
 * - Ministero: copia/condividi scheda assenti (solo Duplica/Stampa);
 * - «Ricerca approfondita» 4 risultati dove la semplice ne trovava molti;
 * - titoli «Romani&nbsp;9:2» con entità HTML visibili.
 */

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

test('durata manuale: 12 minuti e 34 secondi si salvano come 12:34', () => {
  assert.deepEqual(parseManualDuration('12', '34'), { ok: true, totalSeconds: 754 })
  assert.equal(manualDurationPatch('12', '34').durationSeconds, 754)
  assert.deepEqual(parseManualDuration('7', '05'), { ok: true, totalSeconds: 425 })
  assert.deepEqual(parseManualDuration('', ''), { ok: true, totalSeconds: null })
  assert.deepEqual(parseManualDuration('', '34'), { ok: true, totalSeconds: 34 })
})

test('durata manuale: scrivere sui «00» già presenti tiene le cifre toccate', () => {
  // Casella secondi «00», cursore in fondo, tocco «34» → il campo vale
  // «0034»: devono restare «34», non le prime due cifre «00».
  assert.equal(nextDurationFieldValue('seconds', '0034'), '34')
  assert.equal(nextDurationFieldValue('seconds', '005'), '05')
  assert.equal(nextDurationFieldValue('seconds', '34'), '34')
  assert.equal(nextDurationFieldValue('seconds', '3'), '3')
  assert.equal(nextDurationFieldValue('minutes', '1234'), '234')
  // Il percorso completo del difetto: 12, poi secondi scritti sui «00».
  const seconds = nextDurationFieldValue('seconds', '00' + '34')
  assert.equal(manualDurationPatch('12', seconds).durationSeconds, 754)
})

test('durata manuale: secondi fuori 0–59 errore dichiarato, mai correzione silenziosa', () => {
  const bad = parseManualDuration('0', '90')
  assert.equal(bad.ok, false)
  if (!bad.ok) {
    assert.match(bad.message, /da 0 a 59/)
    assert.match(bad.message, /non è cambiata/)
  }
  assert.equal(parseManualDuration('1000', '00').ok, false)
  const view = read('src/views/DiscorsoView.tsx')
  assert.match(view, /parseManualDuration/)
  assert.match(view, /nextDurationFieldValue/)
  assert.match(view, /id="discorso-duration-error" role="alert"/)
  // Al tocco la casella si seleziona tutta: scrivere sostituisce.
  assert.match(view, /aria-label="Secondi della durata"[\s\S]*?onFocus=\{\(e\) => e\.currentTarget\.select\(\)\}/)
  // Con errore, blur non riporta le caselle a «00» in silenzio.
  assert.match(view, /function normalizeDurationDraft\(\) \{[\s\S]*?if \(!parsed\.ok\)/)
})

test('un solo timer Prova, ed è quello che salva', () => {
  const view = read('src/views/DiscorsoView.tsx')
  assert.equal(view.match(/<DiscourseTrialPanel/g)?.length, 1)
  assert.doesNotMatch(view, /Stop prova/)
  assert.doesNotMatch(view, /practiceOn|setPracticeOn/)
  // Il pulsante in alto porta allo stesso timer che salva.
  assert.match(view, /getElementById\('prova-con-timer'\)/)
  const panel = read('src/components/DiscourseTrialPanel.tsx')
  assert.match(panel, /id="prova-con-timer"/)
  assert.match(panel, /addTrial\(trial\)/)
  assert.match(panel, /Prova salvata:/)
})

test('Ministero: copia/condividi scheda senza appunti privati di default', () => {
  const card = {
    title: 'Romani&nbsp;9:2 e la speranza',
    points: 'Geova capisce il dolore',
    questions: 'Dio si interessa di me?',
    verses: 'Salmo 34:18',
    visitNotes: 'APPUNTO PRIVATO: passare martedì dalla signora',
    sourceTitle: 'Fede &amp; speranza',
    sourceUrl: 'https://www.jw.org/it/biblioteca/',
  }
  const text = buildMinistryCardText(card)
  assert.match(text, /Romani 9:2 e la speranza/)
  assert.match(text, /Fede & speranza/)
  assert.match(text, /Punti principali/)
  assert.match(text, /Scritture collegate/)
  assert.doesNotMatch(text, /APPUNTO PRIVATO/)
  assert.doesNotMatch(text, /&nbsp;|&amp;/)
  // Solo con scelta esplicita gli appunti entrano.
  assert.match(buildMinistryCardText(card, { includeVisitNotes: true }), /APPUNTO PRIVATO/)

  const panel = read('src/components/MinistryCardsPanel.tsx')
  assert.match(panel, /label="Copia scheda"/)
  assert.match(panel, /label="Condividi"/)
  assert.match(panel, /appunti\s+per la visita restano privati/)
  const view = read('src/views/MinisteroView.tsx')
  assert.match(view, /label="Copia scheda"/)
  assert.match(view, /label="Condividi"/)
  assert.match(
    buildMinistryNoteText({ title: 'Nota&nbsp;visita', content: 'Testo' }),
    /Nota visita/,
  )
})

test('condividi: share sheet, altrimenti copia o file, sempre dichiarato', async () => {
  const shared = await shareTextWithFallback('testo', {
    share: async () => {},
    writeText: null,
    download: null,
  })
  assert.equal(shared.status, 'shared')

  const cancelled = await shareTextWithFallback('testo', {
    share: async () => {
      const error = new Error('annullato')
      error.name = 'AbortError'
      throw error
    },
    writeText: async () => {
      throw new Error('non deve copiare dopo annullo')
    },
    download: null,
  })
  assert.equal(cancelled.status, 'cancelled')

  let copied = ''
  const copiedOutcome = await shareTextWithFallback('testo scheda', {
    share: null,
    writeText: async (value) => {
      copied = value
    },
    download: null,
  })
  assert.equal(copiedOutcome.status, 'copied')
  assert.equal(copied, 'testo scheda')
  assert.match(copiedOutcome.message, /ho copiato il testo/)

  let downloaded = ''
  const downloadedOutcome = await shareTextWithFallback('testo scheda', {
    share: null,
    writeText: async () => {
      throw new Error('copia negata')
    },
    download: (value) => {
      downloaded = value
    },
  })
  assert.equal(downloadedOutcome.status, 'downloaded')
  assert.equal(downloaded, 'testo scheda')
  assert.match(downloadedOutcome.message, /scaricato un file di testo/)
})

test('entità HTML decodificate ovunque nei titoli', () => {
  assert.equal(decodeHtmlEntities('Romani&nbsp;9:2'), 'Romani 9:2')
  assert.equal(decodeHtmlEntities('Fede &amp; speranza'), 'Fede & speranza')
  assert.equal(decodeHtmlEntities('Romani&amp;nbsp;9:2'), 'Romani 9:2')
  assert.equal(decodeHtmlEntities('&#8220;Geova&#8221;'), '“Geova”')
  assert.equal(stripHtmlText('<strong>Romani&nbsp;9:2</strong>'), 'Romani 9:2')
  assert.equal(ministryDisplayTitle('Romani&nbsp;9:2'), 'Romani 9:2')
  // Le superfici che mostrano titoli di scheda/ricerca decodificano.
  for (const file of [
    'src/components/MinistryCardsPanel.tsx',
    'src/components/JwSearch.tsx',
    'src/views/MinisteroView.tsx',
  ]) {
    assert.match(read(file), /decodeHtmlEntities/, file)
  }
})

function jwPayload(items: Array<{ title: string; docid: string }>) {
  return {
    layout: [],
    results: [
      {
        type: 'group',
        label: 'Pubblicazioni',
        layout: [],
        results: items.map((item) => ({
          type: 'item',
          title: item.title,
          snippet: 'Anteprima',
          subtype: 'article',
          links: {
            'jw.org': `https://www.jw.org/open?docid=${item.docid}&prefer=lang&wtlocale=I`,
          },
        })),
      },
    ],
  }
}

test('ricerca approfondita trova almeno quanto la semplice (fixture)', async () => {
  // La semplice («Tutto il sito») trova 12 risultati con titoli che il
  // punteggio tematico da solo scarterebbe; i filtri specifici ne
  // trovano pochi. L’approfondita deve contenerli tutti.
  const simpleItems = Array.from({ length: 12 }, (_, i) => ({
    title: i === 0 ? 'Romani&nbsp;9:2' : `Materiale vario numero ${i + 1}`,
    docid: String(1102000000 + i),
  }))
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input)
    if (url.includes('/api/jw-token')) {
      return { ok: true, text: async () => 'token-di-prova' } as Response
    }
    const parsed = new URL(url, 'http://localhost')
    const filter = parsed.searchParams.get('filter')
    const items = filter === 'all' ? simpleItems : simpleItems.slice(0, 2)
    return { ok: true, json: async () => jwPayload(items) } as Response
  }) as typeof fetch
  try {
    const simple = await searchJw('speranza per il futuro', { filter: 'all' })
    assert.equal(simple.length, 12)
    assert.equal(simple[0].title, 'Romani 9:2')

    const deep = await searchJwDeep('speranza per il futuro')
    assert.ok(
      deep.flat.length >= simple.length,
      `approfondita ${deep.flat.length} < semplice ${simple.length}`,
    )
    const deepUrls = new Set(deep.flat.map((row) => row.url))
    for (const row of simple) {
      assert.ok(deepUrls.has(row.url), `manca ${row.url} nell’approfondita`)
    }
    assert.doesNotMatch(
      deep.flat.map((row) => row.title).join(' '),
      /&nbsp;|&amp;/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
