import assert from 'node:assert/strict'
import test from 'node:test'
import { handleJwMedia, handleJwSubtitles, validateJwSubtitleUrl } from '../shared/jw-proxy.js'

/**
 * Video → studio (segnalazione Andrea 21 dicembre 2026): i sottotitoli
 * stanno su cfp2.jw-cdn.org, fuori dalla CSP, e il fetch dal telefono
 * falliva con «Connessione assente o debole». Ora li scarica il server:
 * il client manda solo il codice video, l'indirizzo arriva dal mediator
 * JW e deve stare nell'allowlist esatta degli host.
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

const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nPrima riga di prova.\n'

function mediaResponse(subtitleUrl) {
  return {
    status: 200,
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => ({
      media: [
        {
          title: 'Video di prova',
          files: subtitleUrl ? [{ subtitles: { url: subtitleUrl } }] : [{}],
        },
      ],
    }),
  }
}

function vttResponse(overrides = {}) {
  return {
    status: 200,
    ok: true,
    headers: {
      get: (name) =>
        name.toLowerCase() === 'content-type' ? 'text/vtt' : null,
    },
    text: async () => VTT,
    ...overrides,
  }
}

test('allowlist sottotitoli: solo host JW esatti in https con .vtt', () => {
  assert.ok(
    validateJwSubtitleUrl('https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt'),
  )
  assert.ok(validateJwSubtitleUrl('https://b.jw-cdn.org/x/y.vtt'))
  for (const bad of [
    'https://evil.example/x.vtt',
    'https://cfp2.jw-cdn.org.evil.example/x.vtt',
    'https://sottodominio.jw-cdn.org/x.vtt',
    'http://cfp2.jw-cdn.org/x.vtt',
    'https://utente:segreto@cfp2.jw-cdn.org/x.vtt',
    'https://cfp2.jw-cdn.org:8443/x.vtt',
    'https://cfp2.jw-cdn.org/x.mp4',
    'https://127.0.0.1/x.vtt',
    'non-un-indirizzo',
  ]) {
    assert.equal(validateJwSubtitleUrl(bad), null, bad)
  }
})

test('sottotitoli: dal codice video al VTT, senza indirizzi dal client', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    if (url.includes('media-items')) {
      return mediaResponse('https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt')
    }
    return vttResponse()
  }
  const res = fakeRes()
  await handleJwSubtitles(
    {
      method: 'GET',
      // url estraneo nel query: deve essere ignorato del tutto.
      query: {
        language: 'I',
        lank: 'pub-prova_1_VIDEO',
        url: 'https://evil.example/x.vtt',
      },
    },
    res,
    fetchImpl,
  )
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['Content-Type'], /text\/vtt/)
  assert.match(res.body, /^WEBVTT/)
  assert.equal(calls.length, 2)
  assert.match(calls[0], /b\.jw-cdn\.org\/apis\/mediator\/v1\/media-items\/I\/pub-prova_1_VIDEO/)
  assert.equal(calls[1], 'https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt')
  assert.ok(!calls.some((u) => u.includes('evil.example')))
})

test('sottotitoli: host estraneo dal mediator mai seguito', async () => {
  const calls = []
  const res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { language: 'I', lank: 'pub-prova_1_VIDEO' } },
    res,
    async (url) => {
      calls.push(url)
      return mediaResponse('https://evil.example/x.vtt')
    },
  )
  assert.equal(res.statusCode, 502)
  assert.equal(res.body.code, 'sottotitoli-non-disponibili')
  assert.equal(calls.length, 1, 'nessuna chiamata verso host estraneo')
})

test('sottotitoli: senza sottotitoli, video assente, codice non video', async () => {
  let res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-prova_1_VIDEO' } },
    res,
    async () => mediaResponse(''),
  )
  assert.equal(res.statusCode, 404)
  assert.equal(res.body.code, 'senza-sottotitoli')
  assert.match(res.body.error, /non ha sottotitoli/)

  res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-prova_1_VIDEO' } },
    res,
    async () => ({ status: 404, ok: false, headers: { get: () => null } }),
  )
  assert.equal(res.statusCode, 404)
  assert.equal(res.body.code, 'video-non-trovato')

  let called = 0
  res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-rff' } },
    res,
    async () => {
      called += 1
      return mediaResponse('')
    },
  )
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.code, 'link-non-video')
  assert.equal(called, 0)
})

test('sottotitoli: servizio che non risponde, tetto dimensione, non VTT', async () => {
  let res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-prova_1_VIDEO' } },
    res,
    async () => {
      throw new Error('timeout')
    },
  )
  assert.equal(res.statusCode, 502)
  assert.match(res.body.error, /non risponde/)

  res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-prova_1_VIDEO' } },
    res,
    async (url) =>
      url.includes('media-items')
        ? mediaResponse('https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt')
        : vttResponse({
            headers: {
              get: (name) =>
                name.toLowerCase() === 'content-length' ? '99999999' : 'text/vtt',
            },
          }),
  )
  assert.equal(res.statusCode, 502)
  assert.equal(res.body.code, 'sottotitoli-non-disponibili')

  res = fakeRes()
  await handleJwSubtitles(
    { method: 'GET', query: { lank: 'pub-prova_1_VIDEO' } },
    res,
    async (url) =>
      url.includes('media-items')
        ? mediaResponse('https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt')
        : vttResponse({ text: async () => '<html>non vtt</html>' }),
  )
  assert.equal(res.statusCode, 502)
  assert.equal(res.body.code, 'sottotitoli-non-disponibili')
})

test('sottotitoli: stessa funzione jw-media con subtitles=1 (limite 12 funzioni)', async () => {
  const res = fakeRes()
  await handleJwMedia(
    { method: 'GET', query: { subtitles: '1', language: 'I', lank: 'pub-prova_1_VIDEO' } },
    res,
    async (url) =>
      url.includes('media-items')
        ? mediaResponse('https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt')
        : vttResponse(),
  )
  assert.equal(res.statusCode, 200)
  assert.match(res.body, /^WEBVTT/)
})
