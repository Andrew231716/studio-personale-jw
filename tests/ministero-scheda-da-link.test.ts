import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classifyJwError,
  decideLinkSearchFallback,
  italianJwUrlFromDocid,
  jwLinkLanguage,
  ministryCardFromSource,
  normalizeMinistryCards,
  parseMinistryCardAi,
  validateJwLink,
} from '../src/lib/ministryCards.ts'
import { buildShareCard } from '../src/lib/shareCard.ts'
import { normalizeTrash, trashMinistryCard } from '../src/lib/trash.ts'

/**
 * Pacchetto 3 Ministero: scheda conversazione da link/ricerca jw.org.
 * Logica pura: validazione link, nuovi campi sorgente/punti, dati vecchi,
 * creazione senza AI, conferma articolo diverso, errori semplici.
 */

test('link: solo www/wol jw.org in https, jw.org nudo normalizzato', () => {
  assert.equal(validateJwLink('https://www.jw.org/it/biblioteca/regno/').ok, true)
  assert.equal(validateJwLink('https://wol.jw.org/wol/h/r6/lp-i').ok, true)
  const naked = validateJwLink('jw.org/it/biblioteca/regno/')
  assert.ok(naked.ok && naked.url.startsWith('https://www.jw.org/'))
  const noScheme = validateJwLink('www.jw.org/it/biblioteca/regno/')
  assert.ok(noScheme.ok)
  const withDocid = validateJwLink(
    'https://www.jw.org/finder?wtlocale=I&docid=1102016000&srcid=share',
  )
  assert.ok(withDocid.ok && withDocid.docid === '1102016000')

  for (const bad of [
    'https://www.google.com/search?q=jw.org',
    'https://evil.example/?u=https://www.jw.org/it/',
    'www.evil.example/it/',
    'https://jw.org.evil.example/it/',
    'http://www.jw.org/it/',
    'https://utente:segreto@www.jw.org/it/',
    'https://127.0.0.1/it/',
    'non è un link',
    '',
  ]) {
    const checked = validateJwLink(bad)
    assert.equal(checked.ok, false, bad)
    if (!checked.ok) assert.match(checked.message, /jw\.org|link/)
  }
  const notJw = validateJwLink('https://www.google.com/')
  assert.ok(!notJw.ok && notJw.code === 'link-non-jw')
})

test('link non italiano: lingua riconosciuta e versione italiana da codice', () => {
  assert.equal(jwLinkLanguage('https://www.jw.org/en/library/books/'), 'en')
  assert.equal(jwLinkLanguage('https://www.jw.org/it/biblioteca/'), 'it')
  assert.equal(
    jwLinkLanguage('https://www.jw.org/finder?wtlocale=E&docid=1102016000'),
    'en',
  )
  assert.equal(jwLinkLanguage('https://wol.jw.org/wol/h/r6/lp-i'), 'it')
  assert.equal(jwLinkLanguage('https://www.jw.org/finder?docid=1102016000'), null)
  assert.equal(
    italianJwUrlFromDocid('1102016000'),
    'https://www.jw.org/finder?wtlocale=I&docid=1102016000&srcid=share',
  )
  assert.equal(italianJwUrlFromDocid('abc'), undefined)
  assert.equal(italianJwUrlFromDocid(undefined), undefined)
})

test('scheda senza AI: titolo, link, anteprima attribuita, campi vuoti', () => {
  const card = ministryCardFromSource(
    {
      title: 'Il Regno di Dio',
      url: 'https://www.jw.org/it/biblioteca/regno/',
      snippet: 'Una speranza sicura per il futuro.',
      docid: '1102016000',
    },
    new Date('2026-12-17T10:00:00.000Z'),
  )
  assert.equal(card.title, 'Il Regno di Dio')
  assert.equal(card.sourceTitle, 'Il Regno di Dio')
  assert.equal(card.sourceUrl, 'https://www.jw.org/it/biblioteca/regno/')
  assert.equal(card.sourceSnippet, 'Una speranza sicura per il futuro.')
  assert.equal(card.sourceDocid, '1102016000')
  assert.equal(card.points, '')
  assert.equal(card.questions, '')
  assert.equal(card.verses, '')
  assert.equal(card.preparedWithAi, undefined)
})

test('normalize: nuovi campi conservati, scheda vecchia e backup vecchio ok', () => {
  const [nuova] = normalizeMinistryCards([
    {
      id: 'c1',
      title: 'Regno',
      points: ['Primo punto', 'Secondo punto'],
      questions: 'Domanda?',
      verses: 'Matteo 6:9, 10',
      visitNotes: 'Appunti',
      sourceTitle: 'Il Regno di Dio',
      sourceUrl: 'https://jw.org/it/biblioteca/regno/',
      sourceSnippet: 'Anteprima breve',
      sourceDocid: '1102016000',
      sourceLank: 'pub-xyz_VIDEO',
      preparedWithAi: true,
      createdAt: '2026-12-17T10:00:00.000Z',
      updatedAt: '2026-12-17T10:00:00.000Z',
    },
  ])
  assert.equal(nuova.points, 'Primo punto\nSecondo punto')
  assert.equal(nuova.sourceUrl, 'https://www.jw.org/it/biblioteca/regno/')
  assert.equal(nuova.sourceTitle, 'Il Regno di Dio')
  assert.equal(nuova.sourceDocid, '1102016000')
  assert.equal(nuova.sourceLank, 'pub-xyz_VIDEO')
  assert.equal(nuova.preparedWithAi, true)

  // Backup vecchio: nessun campo nuovo, niente si perde.
  const [vecchia] = normalizeMinistryCards([
    {
      id: 'c0',
      title: 'Vecchia scheda',
      questions: 'Domanda?',
      verses: 'Salmo 34:18',
      visitNotes: 'Appunti vecchi',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
  ])
  assert.equal(vecchia.title, 'Vecchia scheda')
  assert.equal(vecchia.points, '')
  assert.equal(vecchia.sourceUrl, undefined)
  assert.equal(vecchia.visitNotes, 'Appunti vecchi')

  // Sorgente fuori jw.org: il link viene scartato, la scheda resta.
  const [strana] = normalizeMinistryCards([
    {
      id: 'c2',
      title: 'Strana',
      questions: '',
      verses: '',
      visitNotes: '',
      sourceUrl: 'https://evil.example/x',
      sourceDocid: 'non-numerico',
      createdAt: '2026-12-17T10:00:00.000Z',
      updatedAt: '2026-12-17T10:00:00.000Z',
    },
  ])
  assert.equal(strana.sourceUrl, undefined)
  assert.equal(strana.sourceDocid, undefined)
})

test('cestino e condivisione conservano sorgente e punti, fuori gli appunti', () => {
  const card = {
    ...ministryCardFromSource({
      title: 'Il Regno di Dio',
      url: 'https://www.jw.org/it/biblioteca/regno/',
      snippet: 'Anteprima',
      docid: '1102016000',
    }),
    points: 'Punto uno',
    questions: 'Domanda?',
    verses: 'Matteo 6:9, 10',
    visitNotes: 'APPUNTO PRIVATO',
  }
  const [entry] = normalizeTrash([trashMinistryCard(card)])
  assert.equal(entry.kind, 'scheda-ministero')
  if (entry.kind === 'scheda-ministero') {
    assert.equal(entry.item.sourceUrl, card.sourceUrl)
    assert.equal(entry.item.points, 'Punto uno')
  }
  const share = buildShareCard('ministero', card)
  const text = JSON.stringify(share)
  assert.ok(text.includes('Punto uno'))
  assert.ok(text.includes('https://www.jw.org/it/biblioteca/regno/'))
  assert.ok(!text.includes('APPUNTO PRIVATO'))
})

test('articolo diverso: mai in silenzio, serve conferma con titolo', () => {
  const url = 'https://www.jw.org/it/biblioteca/regno/'
  const same = decideLinkSearchFallback(
    [{ title: 'Altro', url: 'https://www.jw.org/it/altro/', docid: '999999999' },
     { title: 'Il Regno di Dio', url: 'https://www.jw.org/it/biblioteca/regno' }],
    url,
  )
  assert.equal(same.kind, 'same')

  const byDocid = decideLinkSearchFallback(
    [{ title: 'Il Regno di Dio', url: 'https://www.jw.org/finder?docid=1102016000', docid: '1102016000' }],
    'https://www.jw.org/finder?wtlocale=I&docid=1102016000',
    '1102016000',
  )
  assert.equal(byDocid.kind, 'same')

  const different = decideLinkSearchFallback(
    [{ title: 'Un altro articolo', url: 'https://www.jw.org/it/altro/' }],
    url,
  )
  assert.equal(different.kind, 'different')
  if (different.kind === 'different') {
    assert.equal(different.hit.title, 'Un altro articolo')
  }
  assert.equal(decideLinkSearchFallback([], url).kind, 'none')
})

test('AI: punti, domande e Scritture in campi separati', () => {
  const fields = parseMinistryCardAi(
    [
      'PUNTI',
      '- Geova capisce il dolore',
      '2. Il Regno porterà pace',
      'DOMANDE',
      '- Cosa speri per il futuro?',
      'SCRITTURE',
      '- Apocalisse 21:4',
      '- Salmo 34:18',
    ].join('\n'),
  )
  assert.equal(fields.points, 'Geova capisce il dolore\nIl Regno porterà pace')
  assert.equal(fields.questions, 'Cosa speri per il futuro?')
  assert.equal(fields.verses, 'Apocalisse 21:4\nSalmo 34:18')
  assert.deepEqual(parseMinistryCardAi('testo senza intestazioni'), {
    points: '',
    questions: '',
    verses: '',
  })
})

test('errori: offline distinto da jw.org giù e da nessun risultato', () => {
  assert.equal(classifyJwError(new Error('Failed to fetch'), false).code, 'offline')
  assert.match(classifyJwError(new Error('Failed to fetch'), false).message, /senza connessione/)
  assert.equal(classifyJwError(new Error('Failed to fetch'), true).code, 'offline')
  const down = classifyJwError(new Error('getaddrinfo ENOTFOUND'), true)
  assert.equal(down.code, 'jw-non-risponde')
  assert.doesNotMatch(down.message, /ENOTFOUND|getaddrinfo/)
  const empty = classifyJwError({ code: 'nessun-risultato' }, true)
  assert.equal(empty.code, 'nessun-risultato')
  assert.match(empty.message, /Nessun risultato/)
})
