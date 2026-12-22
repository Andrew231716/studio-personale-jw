import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchVideoTranscript } from '../src/lib/jwApi.ts'
import { toSimpleError } from '../src/lib/simpleError.ts'

/**
 * Video → studio: link finder condivisi da JW Library (srcid=jwlshare)
 * devono arrivare alla trascrizione. I sottotitoli li scarica il server
 * dell'app (/api/jw-media?subtitles=1): dal telefono il fetch diretto all'host
 * JW veniva bloccato dalla CSP e sembrava mancare la connessione.
 */

const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nPrima riga di prova.\n'

const originalFetch = globalThis.fetch
const originalNavigator = globalThis.navigator

function setOnline(online: boolean) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { onLine: online },
  })
}

function mediaJson(subtitleUrl = 'https://cfp2.jw-cdn.org/a/abc/1/o/video_i.vtt') {
  return {
    media: [
      {
        title: 'Video di prova',
        languageAgnosticNaturalKey: 'pub-prova_1_VIDEO',
        files: [
          {
            label: '720p',
            progressiveDownloadURL: 'https://cfp2.jw-cdn.org/video.mp4',
            subtitles: subtitleUrl ? { url: subtitleUrl } : undefined,
          },
        ],
      },
    ],
  }
}

function stubFetch(handler: (url: string) => Response) {
  const calls: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    calls.push(url)
    return handler(url)
  }) as typeof fetch
  return calls
}

function restore() {
  globalThis.fetch = originalFetch
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: originalNavigator,
  })
}

test('finder jwlshare: trascrizione via proxy app, mai host sottotitoli', async () => {
  setOnline(true)
  const calls = stubFetch((url) => {
    if (url.startsWith('/api/jw-media?subtitles=1')) {
      return new Response(VTT, {
        status: 200,
        headers: { 'Content-Type': 'text/vtt' },
      })
    }
    if (url.startsWith('/api/jw-media')) {
      return new Response(JSON.stringify(mediaJson()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`chiamata inattesa: ${url}`)
  })
  try {
    for (const link of [
      'https://www.jw.org/finder?srcid=jwlshare&wtlocale=I&lank=pub-prova_1_VIDEO',
      'https://www.jw.org/finder?wtlocale=I&lank=pub-prova_1_VIDEO&srcid=share',
      'https://www.jw.org/open?wtlocale=I&item=pub-prova_1_VIDEO',
      'pub-prova_1_VIDEO',
    ]) {
      calls.length = 0
      const result = await fetchVideoTranscript(link, 'I')
      assert.match(result.transcript, /Prima riga di prova/)
      assert.equal(result.media.title, 'Video di prova')
      assert.ok(
        calls.some((u) => u.startsWith('/api/jw-media?subtitles=1&language=I&lank=pub-prova_1_VIDEO')),
        `proxy sottotitoli per ${link}`,
      )
      assert.ok(
        !calls.some((u) => u.includes('cfp2.jw-cdn.org')),
        `nessun fetch diretto host sottotitoli per ${link}`,
      )
    }
  } finally {
    restore()
  }
})

test('link articolo o non riconosciuto: messaggio chiaro, nessuna rete', async () => {
  setOnline(true)
  const calls = stubFetch(() => {
    throw new Error('non doveva chiamare la rete')
  })
  try {
    await assert.rejects(
      fetchVideoTranscript(
        'https://www.jw.org/finder?srcid=jwlshare&wtlocale=I&docid=1102016000',
      ),
      /non è di un video/,
    )
    await assert.rejects(
      fetchVideoTranscript('https://www.jw.org/finder?wtlocale=I&bible=43003016'),
      /non è di un video/,
    )
    await assert.rejects(
      fetchVideoTranscript('ciao, questo non è un link'),
      /Non riconosco questo link/,
    )
    assert.equal(calls.length, 0)
  } finally {
    restore()
  }
})

test('errori distinti: senza sottotitoli, servizio giù, vera offline', async () => {
  setOnline(true)
  stubFetch((url) => {
    if (url.startsWith('/api/jw-media')) {
      return new Response(JSON.stringify(mediaJson('')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`chiamata inattesa: ${url}`)
  })
  try {
    await assert.rejects(
      fetchVideoTranscript(
        'https://www.jw.org/finder?srcid=jwlshare&wtlocale=I&lank=pub-prova_1_VIDEO',
      ),
      /non ha sottotitoli/,
    )
  } finally {
    restore()
  }

  setOnline(true)
  stubFetch(
    () =>
      new Response(
        JSON.stringify({ error: 'jw.org non risponde in questo momento. Riprova tra poco.' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } },
      ),
  )
  try {
    await assert.rejects(
      fetchVideoTranscript('pub-prova_1_VIDEO'),
      (error: Error) => {
        assert.match(error.message, /non risponde/)
        assert.doesNotMatch(error.message, /Connessione assente/)
        return true
      },
    )
  } finally {
    restore()
  }

  setOnline(true)
  stubFetch(() => {
    throw new TypeError('Failed to fetch')
  })
  try {
    await assert.rejects(fetchVideoTranscript('pub-prova_1_VIDEO'), (error: Error) => {
      assert.match(error.message, /non risponde/)
      assert.doesNotMatch(error.message, /Connessione assente/)
      return true
    })
  } finally {
    restore()
  }

  setOnline(false)
  const calls = stubFetch(() => {
    throw new Error('non doveva chiamare la rete')
  })
  try {
    await assert.rejects(
      fetchVideoTranscript('pub-prova_1_VIDEO'),
      /Connessione assente o debole/,
    )
    assert.equal(calls.length, 0)
  } finally {
    restore()
  }
})

test('toSimpleError: connessione solo se il telefono è davvero offline', () => {
  setOnline(true)
  try {
    assert.match(
      toSimpleError(new TypeError('Failed to fetch'), 'Non riuscito.'),
      /non risponde/,
    )
  } finally {
    restore()
  }
  setOnline(false)
  try {
    assert.equal(
      toSimpleError(new TypeError('Failed to fetch'), 'Non riuscito.'),
      'Connessione assente o debole. Controlla la rete e riprova.',
    )
  } finally {
    restore()
  }
})

test('link pagina JW.org con un video: trascrizione diretta', async () => {
  setOnline(true)
  const calls = stubFetch((url) => {
    if (url.startsWith('/api/jw-media?page=1')) {
      return new Response(
        JSON.stringify({
          pageTitle: 'Aggiornamento dal Corpo Direttivo n. 2 (2024)',
          url: 'https://www.jw.org/it/news/area-geografica/dal-mondo/Aggiornamento-dal-Corpo-Direttivo-n-2-2024/',
          language: 'I',
          videos: [
            {
              lank: 'docid-1112024005_1_VIDEO',
              title: 'Aggiornamento dal Corpo Direttivo n. 2 (2024)',
              duration: '20m 02s',
              hasSubtitles: true,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (url.startsWith('/api/jw-media?subtitles=1')) {
      return new Response(VTT, { status: 200, headers: { 'Content-Type': 'text/vtt' } })
    }
    if (url.startsWith('/api/jw-media')) {
      return new Response(JSON.stringify(mediaJson()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`chiamata inattesa: ${url}`)
  })
  try {
    const { resolveVideoLink } = await import('../src/lib/jwApi.ts')
    const resolved = await resolveVideoLink(
      'https://www.jw.org/it/news/area-geografica/dal-mondo/Aggiornamento-dal-Corpo-Direttivo-n-2-2024/',
      'I',
    )
    assert.equal(resolved.kind, 'transcript')
    if (resolved.kind === 'transcript') {
      assert.match(resolved.transcript, /Prima riga di prova/)
    }
    assert.ok(calls.some((u) => u.startsWith('/api/jw-media?page=1')))
    assert.ok(
      calls.some((u) => u.includes('subtitles=1&language=I&lank=docid-1112024005_1_VIDEO')),
    )
  } finally {
    restore()
  }
})

test('link pagina con più video: scelta, nessuna trascrizione in silenzio', async () => {
  setOnline(true)
  const calls = stubFetch((url) => {
    if (url.startsWith('/api/jw-media?page=1')) {
      return new Response(
        JSON.stringify({
          pageTitle: 'Pagina con video',
          url: 'https://www.jw.org/it/biblioteca/video/',
          language: 'I',
          videos: [
            { lank: 'docid-1_1_VIDEO', title: 'Primo', duration: '5m 00s', hasSubtitles: true },
            { lank: 'docid-1_2_VIDEO', title: 'Secondo', duration: '10m 00s', hasSubtitles: true },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    throw new Error(`chiamata inattesa: ${url}`)
  })
  try {
    const { resolveVideoLink } = await import('../src/lib/jwApi.ts')
    const resolved = await resolveVideoLink('https://www.jw.org/it/biblioteca/video/', 'I')
    assert.equal(resolved.kind, 'choices')
    if (resolved.kind === 'choices') {
      assert.deepEqual(
        resolved.videos.map((v) => v.title),
        ['Primo', 'Secondo'],
      )
    }
    assert.equal(calls.length, 1)
  } finally {
    restore()
  }
})

test('pagina senza video: messaggio distinto dal server', async () => {
  setOnline(true)
  stubFetch((url) => {
    if (url.startsWith('/api/jw-media?page=1')) {
      return new Response(
        JSON.stringify({
          error:
            'In questa pagina JW.org non ho trovato un video. Incolla il link di una pagina con un video, oppure il link diretto del video da jw.org o JW Library.',
          code: 'pagina-senza-video',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      )
    }
    throw new Error(`chiamata inattesa: ${url}`)
  })
  try {
    const { resolveVideoLink } = await import('../src/lib/jwApi.ts')
    await assert.rejects(
      resolveVideoLink('https://www.jw.org/it/biblioteca/articolo/', 'I'),
      (error: Error) => {
        assert.match(error.message, /non ho trovato un video/)
        assert.doesNotMatch(error.message, /Non riconosco/)
        return true
      },
    )
  } finally {
    restore()
  }
})
