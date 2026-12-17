import assert from 'node:assert/strict'
import test from 'node:test'
import { handleJwResolve, validateJwResolveUrl } from '../shared/jw-proxy.js'

/**
 * Pacchetto 3 Ministero: jw-resolve non è un proxy aperto.
 * Solo https://www.jw.org e https://wol.jw.org (jw.org nudo → www),
 * host ricontrollato a ogni redirect, timeout, HTML, tetto byte,
 * errori in italiano semplice. Fetch finta: niente rete.
 */

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code
      return this
    },
    setHeader(name, value) {
      this.headers[name] = value
      return this
    },
    json(payload) {
      this.body = payload
      return this
    },
    send(payload) {
      this.body = payload
      return this
    },
  }
}

const HTML =
  '<html><head><meta property="og:title" content="Il Regno di Dio | JW.ORG">' +
  '<meta property="og:description" content="Una speranza sicura">' +
  '<link rel="canonical" href="https://www.jw.org/it/biblioteca/regno/">' +
  '</head><body>docid=1102016000</body></html>'

function htmlResponse(overrides = {}) {
  return {
    status: 200,
    ok: true,
    headers: {
      get: (name) =>
        name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
    },
    text: async () => HTML,
    ...overrides,
  }
}

test('allowlist: host buoni passano, jw.org nudo diventa www', () => {
  assert.equal(
    validateJwResolveUrl('https://www.jw.org/it/biblioteca/regno/').url,
    'https://www.jw.org/it/biblioteca/regno/',
  )
  assert.equal(
    validateJwResolveUrl('https://wol.jw.org/wol/h/r6/lp-i').url,
    'https://wol.jw.org/wol/h/r6/lp-i',
  )
  assert.equal(
    validateJwResolveUrl('https://jw.org/it/biblioteca/regno/').url,
    'https://www.jw.org/it/biblioteca/regno/',
  )
  assert.equal(
    validateJwResolveUrl('www.jw.org/it/biblioteca/regno/').url,
    'https://www.jw.org/it/biblioteca/regno/',
  )
  assert.equal(validateJwResolveUrl('jw.org/it/').url, 'https://www.jw.org/it/')
})

test('allowlist: host cattivi, schemi, credenziali, IP rifiutati senza rete', async () => {
  const bad = [
    'https://evil.example/it/',
    'https://www.evil.example/jw.org',
    'https://evil.example/?next=https://www.jw.org/it/',
    'https://jw.org.evil.example/it/',
    'https://eviljw.org/it/',
    'https://www.jw.org.evil.example/it/',
    'www.evil.example/it/',
    'http://www.jw.org/it/',
    'javascript:alert(1)',
    'https://utente:segreto@www.jw.org/it/',
    'https://www.jw.org:8443/it/',
    'https://127.0.0.1/admin',
    'https://localhost/admin',
    'https://[::1]/admin',
    '//evil.example/it/',
    'guarda jw.org per favore',
  ]
  for (const url of bad) {
    const checked = validateJwResolveUrl(url)
    assert.ok(!checked.url, `rifiutato: ${url}`)
    assert.match(checked.error, /jw\.org|link/, `messaggio semplice: ${url}`)
    let called = 0
    const res = fakeRes()
    await handleJwResolve({ method: 'GET', query: { url } }, res, async () => {
      called += 1
      return htmlResponse()
    })
    assert.equal(called, 0, `nessuna chiamata di rete per: ${url}`)
    assert.equal(res.statusCode, 400, url)
  }
})

test('resolve: link buono e docid danno titolo, anteprima, lingua', async () => {
  const calls = []
  const fetchImpl = async (url, options) => {
    calls.push({ url, options })
    return htmlResponse()
  }
  const res = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://jw.org/it/biblioteca/regno/' } },
    res,
    fetchImpl,
  )
  assert.equal(calls[0].url, 'https://www.jw.org/it/biblioteca/regno/')
  assert.equal(calls[0].options.redirect, 'manual', 'redirect seguiti a mano')
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.title, 'Il Regno di Dio')
  assert.equal(res.body.snippet, 'Una speranza sicura')
  assert.equal(res.body.docid, '1102016000')
  assert.equal(res.body.language, 'it')

  const byDocid = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { language: 'I', docid: '1102016000' } },
    byDocid,
    fetchImpl,
  )
  assert.match(calls[1].url, /finder\?wtlocale=I&docid=1102016000/)
  assert.equal(byDocid.statusCode, 200)

  const badDocid = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { docid: 'abc; DROP' } },
    badDocid,
    fetchImpl,
  )
  assert.equal(badDocid.statusCode, 400)
  assert.equal(calls.length, 2, 'docid strano: nessuna chiamata')
})

test('resolve: redirect dentro jw.org ok, verso host cattivo rifiutato', async () => {
  const redirectTo = (location) => ({
    status: 302,
    ok: false,
    headers: { get: (name) => (name.toLowerCase() === 'location' ? location : null) },
    text: async () => '',
  })

  const calls = []
  const inside = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/finder?docid=1102016000' } },
    inside,
    async (url) => {
      calls.push(url)
      return calls.length === 1
        ? redirectTo('/it/biblioteca/regno/')
        : htmlResponse()
    },
  )
  assert.equal(inside.statusCode, 200)
  assert.equal(calls[1], 'https://www.jw.org/it/biblioteca/regno/')

  let evilCalls = 0
  const outside = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/finder?docid=1102016000' } },
    outside,
    async () => {
      evilCalls += 1
      return redirectTo('https://evil.example/rubato')
    },
  )
  assert.equal(evilCalls, 1, 'il redirect cattivo non viene seguito')
  assert.equal(outside.statusCode, 400)
  assert.equal(outside.body.code, 'link-non-jw')
})

test('resolve: non-HTML, troppo grande e canonico cattivo', async () => {
  const json = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/' } },
    json,
    async () =>
      htmlResponse({
        headers: { get: () => 'application/json' },
        text: async () => '{"segreto":true}',
      }),
  )
  assert.equal(json.statusCode, 502)
  assert.match(json.body.error, /jw\.org non risponde/)

  const big = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/' } },
    big,
    async () =>
      htmlResponse({
        headers: {
          get: (name) =>
            name.toLowerCase() === 'content-type'
              ? 'text/html'
              : name.toLowerCase() === 'content-length'
                ? '5000000'
                : null,
        },
      }),
  )
  assert.equal(big.statusCode, 502)
  assert.equal(big.body.code, 'contenuto-troppo-grande')

  const bigBody = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/' } },
    bigBody,
    async () => htmlResponse({ text: async () => `<title>x</title>${'a'.repeat(1_100_000)}` }),
  )
  assert.equal(bigBody.statusCode, 502)

  const evilCanonical = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/biblioteca/regno/' } },
    evilCanonical,
    async () =>
      htmlResponse({
        text: async () =>
          '<meta property="og:title" content="Titolo">' +
          '<link rel="canonical" href="https://evil.example/x">',
      }),
  )
  assert.equal(evilCanonical.statusCode, 200)
  assert.equal(
    evilCanonical.body.url,
    'https://www.jw.org/it/biblioteca/regno/',
    'canonico fuori jw.org ignorato',
  )
})

test('resolve: timeout e rete giù danno errore semplice in italiano', async () => {
  const slow = fakeRes()
  const started = Date.now()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/' } },
    slow,
    (url, options) =>
      new Promise((_, reject) => {
        options.signal.addEventListener('abort', () => reject(new Error('AbortError')))
      }),
  )
  assert.equal(slow.statusCode, 502)
  assert.equal(slow.body.code, 'tempo-scaduto')
  assert.match(slow.body.error, /jw\.org non risponde/)
  assert.ok(Date.now() - started < 12_000, 'non resta appeso')

  const down = fakeRes()
  await handleJwResolve(
    { method: 'GET', query: { url: 'https://www.jw.org/it/' } },
    down,
    async () => {
      throw new Error('getaddrinfo ENOTFOUND www.jw.org')
    },
  )
  assert.equal(down.statusCode, 502)
  assert.doesNotMatch(down.body.error, /ENOTFOUND|getaddrinfo/)
})
