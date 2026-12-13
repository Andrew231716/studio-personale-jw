/**
 * Proxy jw.org condiviso (proposta 14).
 *
 * Una sola logica per tutti e tre i punti che la usano:
 * - le funzioni Vercel in `api/jw-*.js` (sottili, richiamano qui);
 * - il server locale `server.mjs`;
 * - il middleware di sviluppo in `vite.config.ts`.
 *
 * Prima erano tre copie da tenere allineate a mano. Ora, se jw.org
 * cambia qualcosa, si corregge solo questo file.
 *
 * Ogni gestore riceve `req` con `method`, `query` (oggetto semplice)
 * e `headers` (per la ricerca serve l'header `authorization` del client)
 * e `res` con `status()`, `setHeader()`, `json()` e `send()` concatenabili:
 * è la forma che hanno sia Vercel sia Express. Il middleware Vite
 * costruisce un piccolo adattatore con la stessa forma.
 *
 * Il terzo argomento `fetchImpl` serve solo ai test: in produzione
 * resta la `fetch` normale.
 */

function isGet(req, res, asText = false) {
  if (req.method === 'GET') return true
  if (asText) res.status(405).send('Method not allowed')
  else res.status(405).json({ error: 'Method not allowed' })
  return false
}

function queryOf(req) {
  return req.query || {}
}

/** Token pubblico per la ricerca jw.org. */
export async function handleJwToken(req, res, fetchImpl = fetch) {
  if (!isGet(req, res, true)) return
  try {
    const upstream = await fetchImpl('https://b.jw-cdn.org/tokens/jworg.jwt')
    const text = await upstream.text()
    res.setHeader('Cache-Control', 'public, max-age=1800')
    res.status(upstream.status).setHeader('Content-Type', 'text/plain').send(text)
  } catch (error) {
    res.status(502).send(String(error))
  }
}

/** Ricerca su jw.org (articoli, video, Bibbia…). */
export async function handleJwSearch(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  try {
    const query = queryOf(req)
    const language = String(query.language || 'I')
    const filter = String(query.filter || 'all')
    const q = String(query.q || '').trim()
    if (!q) {
      res.status(400).json({ error: 'Missing q' })
      return
    }
    const url = `https://b.jw-cdn.org/apis/search/results/${encodeURIComponent(language)}/${encodeURIComponent(filter)}/?q=${encodeURIComponent(q)}`
    const upstream = await fetchImpl(url, {
      headers: {
        Authorization: String(req.headers?.authorization || ''),
        Accept: 'application/json',
      },
    })
    const text = await upstream.text()
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text)
  } catch (error) {
    res.status(502).json({ error: String(error) })
  }
}

/** Video e categorie media da jw.org. */
export async function handleJwMedia(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  try {
    const query = queryOf(req)
    const language = String(query.language || 'I')
    const lank = String(query.lank || '').trim()
    const category = String(query.category || 'LatestVideos')
    const detailed = String(query.detailed || '1') !== '0'
    const url = lank
      ? `https://b.jw-cdn.org/apis/mediator/v1/media-items/${encodeURIComponent(language)}/${encodeURIComponent(lank)}?clientType=www`
      : `https://b.jw-cdn.org/apis/mediator/v1/categories/${encodeURIComponent(language)}/${encodeURIComponent(category)}?clientType=www${detailed ? '&detailed=1' : ''}`
    const upstream = await fetchImpl(url)
    const text = await upstream.text()
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text)
  } catch (error) {
    res.status(502).json({ error: String(error) })
  }
}

/** Capitolo della Bibbia da wol.jw.org (TNM). */
export async function handleJwBible(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  try {
    const query = queryOf(req)
    const language = String(query.language || 'I')
    const book = Number(query.book || 0)
    const chapter = Number(query.chapter || 0)
    const verse = Number(query.verse || 0)
    if (!book || !chapter) {
      res.status(400).json({ error: 'Parametri book e chapter richiesti' })
      return
    }
    const locale = language === 'E' ? { r: 'r1', lp: 'lp-e' } : { r: 'r6', lp: 'lp-i' }
    const url = `https://wol.jw.org/wol/b/${locale.r}/${locale.lp}/nwtsty/${book}/${chapter}`
    const upstream = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JW-Studio/1.0',
      },
    })
    const text = await upstream.text()
    res
      .status(upstream.status)
      .setHeader('Content-Type', 'application/json')
      .setHeader('Cache-Control', 'public, max-age=86400')
      .send(text)
    // verse è facoltativo: lo estrae il client. Resta per la firma.
    void verse
  } catch (error) {
    res.status(502).json({ error: String(error) })
  }
}

function pickMeta(html, names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']`,
      'i',
    )
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`,
      'i',
    )
    const m = html.match(re) || html.match(re2)
    if (m?.[1]) return decodeHtml(m[1].trim())
  }
  return ''
}

function decodeHtml(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractTitle(html) {
  const og = pickMeta(html, ['og:title', 'twitter:title'])
  if (og) return og.replace(/\s*[|·].*$/, '').trim() || og
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  if (m?.[1]) {
    return decodeHtml(m[1])
      .replace(/\s*[|·].*$/, '')
      .replace(/\s*[-–—]\s*JW\.ORG.*$/i, '')
      .trim()
  }
  return ''
}

function extractDescription(html) {
  return pickMeta(html, ['og:description', 'description', 'twitter:description']).slice(0, 500)
}

function extractCanonical(html, fallback) {
  const m =
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) ||
    html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i)
  if (m?.[1]) {
    try {
      return new URL(m[1], 'https://www.jw.org').href
    } catch {
      return fallback
    }
  }
  return fallback
}

function extractDocid(html, url) {
  const fromUrl = String(url).match(/[?&]docid=(\d{6,})/i)
  if (fromUrl) return fromUrl[1]
  const fromHtml = html.match(/docid[=/](\d{6,})/i)
  return fromHtml?.[1] || undefined
}

function buildStartUrl(query) {
  const language = String(query.language || 'I')
  const raw = String(query.url || query.q || '').trim()
  const docid = String(query.docid || '').trim()
  if (docid && /^\d{6,}$/.test(docid)) {
    return `https://www.jw.org/finder?wtlocale=${encodeURIComponent(language)}&docid=${encodeURIComponent(docid)}&srcid=share`
  }
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (/jw\.org/i.test(raw)) return `https://${raw.replace(/^\/+/, '')}`
  if (/^\d{6,}$/.test(raw)) {
    return `https://www.jw.org/finder?wtlocale=${encodeURIComponent(language)}&docid=${encodeURIComponent(raw)}&srcid=share`
  }
  return ''
}

/**
 * Risolve un link jw.org (finder/open/docid/URL articolo) nel titolo reale.
 * Serve perché /finder?docid=… non ha uno slug leggibile lato client (CORS).
 */
export async function handleJwResolve(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  try {
    const start = buildStartUrl(queryOf(req))
    if (!start) {
      res.status(400).json({ error: 'Missing url or docid' })
      return
    }

    const upstream = await fetchImpl(start, {
      redirect: 'follow',
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'JW-Studio/1.0',
        'Accept-Language': 'it,en;q=0.8',
      },
    })
    if (!upstream.ok) {
      res.status(502).json({
        error: `Impossibile aprire il link jw.org (${upstream.status})`,
        url: start,
      })
      return
    }

    const finalUrl = upstream.url || start
    const html = await upstream.text()
    const title = extractTitle(html)
    const snippet = extractDescription(html)
    const canonicalUrl = extractCanonical(html, finalUrl)
    const docid = extractDocid(html, `${start} ${finalUrl} ${canonicalUrl}`)

    if (!title) {
      res.status(404).json({
        error: 'Titolo non trovato per questo link jw.org',
        url: canonicalUrl,
        docid,
      })
      return
    }

    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.status(200).json({
      title,
      snippet,
      url: canonicalUrl,
      finalUrl,
      docid,
      kind: /\/video|lank=|_(VIDEO|AUDIO)\b/i.test(`${canonicalUrl} ${start}`)
        ? 'video'
        : 'article',
    })
  } catch (error) {
    res.status(502).json({ error: String(error) })
  }
}

/** Le cinque rotte proxy, con il loro gestore. */
export const JW_PROXY_ROUTES = {
  '/api/jw-token': handleJwToken,
  '/api/jw-search': handleJwSearch,
  '/api/jw-media': handleJwMedia,
  '/api/jw-bible': handleJwBible,
  '/api/jw-resolve': handleJwResolve,
}

/**
 * Smista una richiesta proxy in base al percorso.
 * Restituisce `false` se il percorso non è una rotta proxy jw.org,
 * così chi chiama può continuare con le altre rotte.
 */
export async function handleJwProxy(pathname, req, res, fetchImpl = fetch) {
  const handler = JW_PROXY_ROUTES[pathname]
  if (!handler) return false
  await handler(req, res, fetchImpl)
  return true
}
