import assert from 'node:assert/strict'
import test from 'node:test'
import { extractPageVideoLanks, handleJwMedia } from '../shared/jw-proxy.js'

/**
 * Video → studio: link pagina JW.org con video incorporato (es.
 * Aggiornamento dal Corpo Direttivo). Il server trova i video della
 * pagina; più video distinti tornano come scelta, mai il primo in
 * silenzio; pagina senza video ha un messaggio suo. Allowlist esatta
 * www/wol.jw.org, redirect ricontrollati. Fetch finta: niente rete.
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

function htmlResponse(html, overrides = {}) {
  return {
    status: 200,
    ok: true,
    headers: {
      get: (name) =>
        name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null,
    },
    text: async () => html,
    ...overrides,
  }
}

function jsonResponse(payload) {
  return {
    status: 200,
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  }
}

const NEWS_HTML =
  '<html><head><title>Aggiornamento dal Corpo Direttivo n. 2 (2024)</title>' +
  '<link rel="canonical" href="https://www.jw.org/it/news/area-geografica/dal-mondo/Aggiornamento-dal-Corpo-Direttivo-n-2-2024/">' +
  '</head><body id="mid1112024005" data-docid="1112024005" class="news docId-1112024005 hasVideo"></body></html>'

function pubMedia(tracks) {
  return {
    files: {
      I: {
        MP4: tracks.flatMap((t) =>
          ['240p', '720p'].map((label) => ({
            title: t.title,
            label,
            track: t.track,
            duration: t.duration,
            mimetype: 'video/mp4',
            subtitles: t.subs ? { url: 'https://cfp2.jw-cdn.org/x.vtt' } : undefined,
          })),
        ),
      },
    },
  }
}

async function pageVideos(url, fetchImpl) {
  const res = fakeRes()
  await handleJwMedia(
    { method: 'GET', query: { page: '1', language: 'I', url } },
    res,
    fetchImpl,
  )
  return res
}

test('pagina news con un video: candidato unico, audiodescrizione non è una scelta', async () => {
  const calls = []
  const res = await pageVideos(
    'https://www.jw.org/it/news/area-geografica/dal-mondo/Aggiornamento-dal-Corpo-Direttivo-n-2-2024/',
    async (url) => {
      calls.push(String(url))
      if (String(url).includes('GETPUBMEDIALINKS')) {
        assert.match(String(url), /docid=1112024005/)
        return jsonResponse(
          pubMedia([
            { track: 1, title: 'Aggiornamento dal Corpo Direttivo n. 2 (2024)', duration: 1202, subs: true },
            { track: 102, title: 'Aggiornamento dal Corpo Direttivo n. 2 (2024) (con audiodescrizione)', duration: 1202, subs: false },
          ]),
        )
      }
      return htmlResponse(NEWS_HTML)
    },
  )
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.language, 'I')
  assert.equal(res.body.videos.length, 1)
  assert.equal(res.body.videos[0].lank, 'docid-1112024005_1_VIDEO')
  assert.equal(res.body.videos[0].duration, '20m 02s')
  assert.equal(res.body.videos[0].hasSubtitles, true)
  assert.ok(calls.every((u) => u.startsWith('https://www.jw.org/') || u.startsWith('https://b.jw-cdn.org/apis/pub-media/')))
})

test('pagina con più video distinti: tornano tutti come scelta', async () => {
  const res = await pageVideos('https://www.jw.org/it/biblioteca/video/', async (url) => {
    if (String(url).includes('GETPUBMEDIALINKS')) {
      return jsonResponse(
        pubMedia([
          { track: 1, title: 'Primo video', duration: 300, subs: true },
          { track: 2, title: 'Secondo video', duration: 600, subs: true },
        ]),
      )
    }
    return htmlResponse(
      '<html><head><title>Pagina con video</title></head><body data-docid="1102016000"></body></html>',
    )
  })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(
    res.body.videos.map((v) => v.title),
    ['Primo video', 'Secondo video'],
  )
})

test('pagina senza docid ma con lank espliciti: titoli dal mediator, audio scartato', async () => {
  const html =
    '<html><head><title>Pagina</title></head><body>' +
    '<a href="https://www.jw.org/finder?wtlocale=I&lank=pub-prova_1_VIDEO">video</a>' +
    '<span data-lank="pub-prova_1_AUDIO"></span>' +
    '</body></html>'
  assert.deepEqual(extractPageVideoLanks(html), ['pub-prova_1_VIDEO'])
  const res = await pageVideos('https://www.jw.org/it/pagina/', async (url) => {
    if (String(url).includes('/mediator/')) {
      return jsonResponse({
        media: [
          {
            title: 'Video esplicito',
            durationFormattedMinSec: '5m 00s',
            files: [{ subtitles: { url: 'https://cfp2.jw-cdn.org/x.vtt' } }],
          },
        ],
      })
    }
    return htmlResponse(html)
  })
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.videos[0].title, 'Video esplicito')
  assert.equal(res.body.videos[0].hasSubtitles, true)
})

test('pagina senza video: messaggio distinto, non «Non riconosco»', async () => {
  const res = await pageVideos('https://www.jw.org/it/biblioteca/articolo/', async (url) => {
    if (String(url).includes('GETPUBMEDIALINKS')) return jsonResponse({ files: {} })
    return htmlResponse(
      '<html><head><title>Articolo</title></head><body data-docid="1102016000"><p>Testo</p></body></html>',
    )
  })
  assert.equal(res.statusCode, 404)
  assert.equal(res.body.code, 'pagina-senza-video')
  assert.match(res.body.error, /non ho trovato un video/)
  assert.doesNotMatch(res.body.error, /Non riconosco/)
})

test('URL non JW e redirect fuori host respinti senza seguirli', async () => {
  let calls = 0
  const res = await pageVideos('https://evil.example/it/news/', async () => {
    calls += 1
    throw new Error('non doveva chiamare la rete')
  })
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.code, 'link-non-jw')
  assert.equal(calls, 0)

  const seen = []
  const res2 = await pageVideos('https://www.jw.org/it/news/x/', async (url) => {
    seen.push(String(url))
    return {
      status: 302,
      ok: false,
      headers: {
        get: (name) =>
          name.toLowerCase() === 'location' ? 'https://evil.example/phish' : null,
      },
      text: async () => '',
    }
  })
  assert.equal(res2.statusCode, 400)
  assert.equal(res2.body.code, 'link-non-jw')
  assert.deepEqual(seen, ['https://www.jw.org/it/news/x/'])
})
