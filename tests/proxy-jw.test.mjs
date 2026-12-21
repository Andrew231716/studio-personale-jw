import assert from 'node:assert/strict'
import test from 'node:test'
import {
  JW_PROXY_ROUTES,
  handleJwBible,
  handleJwMedia,
  handleJwProxy,
  handleJwResolve,
  handleJwSearch,
  handleJwSubtitles,
  handleJwToken,
} from '../shared/jw-proxy.js'
import jwTokenRoute from '../api/jw-token.js'
import jwSearchRoute from '../api/jw-search.js'
import jwMediaRoute from '../api/jw-media.js'
import jwBibleRoute from '../api/jw-bible.js'
import jwResolveRoute from '../api/jw-resolve.js'
import jwSubtitlesRoute from '../api/jw-subtitles.js'

/**
 * Proposta 14: una sola logica proxy jw.org per funzioni Vercel,
 * server.mjs e middleware Vite. Qui si prova il modulo condiviso
 * con una fetch finta: niente rete, comportamento bloccato.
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

function fakeFetch(response) {
  const calls = []
  const impl = async (url, options) => {
    calls.push({ url, options })
    return {
      status: response.status ?? 200,
      ok: (response.status ?? 200) < 400,
      url: response.url || url,
      headers: {
        get: (name) =>
          name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
      },
      text: async () => response.text ?? '',
    }
  }
  impl.calls = calls
  return impl
}

test('proxy: le funzioni Vercel sono lo stesso modulo condiviso', () => {
  assert.equal(jwTokenRoute, handleJwToken)
  assert.equal(jwSearchRoute, handleJwSearch)
  assert.equal(jwMediaRoute, handleJwMedia)
  assert.equal(jwBibleRoute, handleJwBible)
  assert.equal(jwResolveRoute, handleJwResolve)
  assert.equal(jwSubtitlesRoute, handleJwSubtitles)
  assert.deepEqual(Object.keys(JW_PROXY_ROUTES).sort(), [
    '/api/jw-bible',
    '/api/jw-media',
    '/api/jw-resolve',
    '/api/jw-search',
    '/api/jw-subtitles',
    '/api/jw-token',
  ])
})

test('proxy token: testo e cache come prima', async () => {
  const res = fakeRes()
  const fetchImpl = fakeFetch({ text: 'token-di-prova' })
  await handleJwToken({ method: 'GET', query: {} }, res, fetchImpl)
  assert.equal(fetchImpl.calls[0].url, 'https://b.jw-cdn.org/tokens/jworg.jwt')
  assert.equal(res.statusCode, 200)
  assert.equal(res.body, 'token-di-prova')
  assert.equal(res.headers['Content-Type'], 'text/plain')
  assert.equal(res.headers['Cache-Control'], 'public, max-age=1800')
})

test('proxy ricerca: passa autorizzazione del client e codifica la query', async () => {
  const res = fakeRes()
  const fetchImpl = fakeFetch({ text: '{"results":[]}' })
  await handleJwSearch(
    {
      method: 'GET',
      query: { language: 'I', filter: 'all', q: 'Regno di Dio' },
      headers: { authorization: 'Bearer prova' },
    },
    res,
    fetchImpl,
  )
  assert.equal(
    fetchImpl.calls[0].url,
    'https://b.jw-cdn.org/apis/search/results/I/all/?q=Regno%20di%20Dio',
  )
  assert.equal(fetchImpl.calls[0].options.headers.Authorization, 'Bearer prova')
  assert.equal(res.headers['Content-Type'], 'application/json')
  assert.equal(res.body, '{"results":[]}')
})

test('proxy ricerca: senza query risponde 400 senza chiamare jw.org', async () => {
  const res = fakeRes()
  const fetchImpl = fakeFetch({ text: '' })
  await handleJwSearch({ method: 'GET', query: { q: '  ' } }, res, fetchImpl)
  assert.equal(res.statusCode, 400)
  assert.equal(fetchImpl.calls.length, 0)
})

test('proxy media: categoria dettagliata e singolo video', async () => {
  const fetchImpl = fakeFetch({ text: '{}' })
  await handleJwMedia(
    { method: 'GET', query: { language: 'I', category: 'LatestVideos', detailed: '1' } },
    fakeRes(),
    fetchImpl,
  )
  assert.equal(
    fetchImpl.calls[0].url,
    'https://b.jw-cdn.org/apis/mediator/v1/categories/I/LatestVideos?clientType=www&detailed=1',
  )
  await handleJwMedia(
    { method: 'GET', query: { language: 'I', lank: 'pub-xyz_VIDEO' } },
    fakeRes(),
    fetchImpl,
  )
  assert.equal(
    fetchImpl.calls[1].url,
    'https://b.jw-cdn.org/apis/mediator/v1/media-items/I/pub-xyz_VIDEO?clientType=www',
  )
})

test('proxy Bibbia: locale italiano, cache lunga, parametri obbligatori', async () => {
  const res = fakeRes()
  const fetchImpl = fakeFetch({ text: '{"items":[]}' })
  await handleJwBible(
    { method: 'GET', query: { language: 'I', book: '40', chapter: '6' } },
    res,
    fetchImpl,
  )
  assert.equal(fetchImpl.calls[0].url, 'https://wol.jw.org/wol/b/r6/lp-i/nwtsty/40/6')
  assert.equal(res.headers['Cache-Control'], 'public, max-age=86400')

  const bad = fakeRes()
  await handleJwBible({ method: 'GET', query: { book: '40' } }, bad, fetchImpl)
  assert.equal(bad.statusCode, 400)
  assert.equal(fetchImpl.calls.length, 1)
})

test('proxy resolve: da docid a titolo, descrizione e link canonico', async () => {
  const html = [
    '<html><head>',
    '<meta property="og:title" content="Il Regno di Dio | JW.ORG">',
    '<meta property="og:description" content="Una speranza sicura">',
    '<link rel="canonical" href="https://www.jw.org/it/biblioteca/regno/">',
    '</head><body>docid=1102016000</body></html>',
  ].join('')
  const res = fakeRes()
  const fetchImpl = fakeFetch({ text: html, url: 'https://www.jw.org/it/biblioteca/regno/' })
  await handleJwResolve(
    { method: 'GET', query: { language: 'I', docid: '1102016000' } },
    res,
    fetchImpl,
  )
  assert.match(fetchImpl.calls[0].url, /finder\?wtlocale=I&docid=1102016000/)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.title, 'Il Regno di Dio')
  assert.equal(res.body.snippet, 'Una speranza sicura')
  assert.equal(res.body.url, 'https://www.jw.org/it/biblioteca/regno/')
  assert.equal(res.body.docid, '1102016000')
  assert.equal(res.body.kind, 'article')
  assert.equal(res.headers['Cache-Control'], 'public, max-age=3600')
})

test('proxy: metodi diversi da GET e rotte sconosciute', async () => {
  const res = fakeRes()
  await handleJwSearch({ method: 'POST', query: { q: 'x' } }, res, fakeFetch({}))
  assert.equal(res.statusCode, 405)

  const unknown = fakeRes()
  const handled = await handleJwProxy('/api/altro', { method: 'GET' }, unknown, fakeFetch({}))
  assert.equal(handled, false)

  const known = fakeRes()
  const ok = await handleJwProxy(
    '/api/jw-token',
    { method: 'GET', query: {} },
    known,
    fakeFetch({ text: 't' }),
  )
  assert.equal(ok, true)
  assert.equal(known.body, 't')
})

test('proxy: se jw.org non risponde, errore 502 in italiano semplice', async () => {
  const res = fakeRes()
  const failing = async () => {
    throw new Error('rete giù')
  }
  await handleJwMedia({ method: 'GET', query: {} }, res, failing)
  assert.equal(res.statusCode, 502)
  assert.match(String(res.body.error), /jw\.org non risponde/)
  assert.doesNotMatch(String(res.body.error), /rete giù/)
})
