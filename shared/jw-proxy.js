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
 *
 * Sicurezza (pacchetto 3 Ministero): `jw-resolve` non è un proxy aperto.
 * Accetta solo `https://www.jw.org` e `https://wol.jw.org`; l'host nudo
 * `jw.org` viene normalizzato a `www.jw.org`. Ogni altro host, schema,
 * credenziale nell'indirizzo, porta strana, IP o localhost viene rifiutato
 * prima di qualsiasi chiamata di rete, e l'host viene ricontrollato a
 * ogni redirect (redirect seguiti a mano, massimo 5). La risposta deve
 * essere HTML, entro un tetto di byte e un tempo massimo. Gli errori
 * verso l'app sono in italiano semplice, senza dettagli tecnici.
 */

const JW_HOSTS = new Set(['www.jw.org', 'wol.jw.org'])
const RESOLVE_TIMEOUT_MS = 8_000
const RESOLVE_MAX_BYTES = 1_000_000
const RESOLVE_MAX_REDIRECTS = 5
/**
 * Host esatti dei sottotitoli restituiti dal mediator JW (verificati in
 * produzione il 21 dicembre 2026: cfp2.jw-cdn.org). Il browser non li
 * scarica più in diretta: la CSP dell'app non li consente e il fetch
 * falliva con un fuorviante «Connessione assente o debole». Li scarica
 * questo proxy, solo se l'indirizzo arriva dal mediator e l'host è in
 * questa lista esatta: nessun indirizzo scelto dall'utente.
 */
const JW_SUBTITLE_HOSTS = new Set(['cfp2.jw-cdn.org', 'b.jw-cdn.org'])
const SUBTITLES_MAX_BYTES = 2_000_000

const MSG = {
  metodo: 'Questo servizio accetta solo richieste di lettura.',
  linkNonValido:
    'Questo link non sembra valido. Incolla il link di un articolo o di un video da jw.org.',
  linkNonJw:
    'Questo link non è di jw.org. Incolla un link che inizia con https://www.jw.org oppure https://wol.jw.org.',
  jwNonRisponde:
    'jw.org non risponde in questo momento. Controlla la connessione e riprova tra poco.',
  titoloNonTrovato:
    'Non ho trovato il titolo di questo articolo. Controlla il link e riprova.',
  ricercaVuota: 'Scrivi cosa vuoi cercare su jw.org.',
  videoNonTrovato:
    'Non ho trovato questo video su jw.org. Controlla il link e riprova.',
  senzaSottotitoli:
    'Questo video non ha sottotitoli disponibili su jw.org. Scegline un altro (molti cantici non li hanno).',
  sottotitoliNonDisponibili:
    'I sottotitoli di questo video non sono disponibili in questo momento. Riprova tra poco.',
  paginaSenzaVideo:
    'In questa pagina JW.org non ho trovato un video. Incolla il link di una pagina con un video, oppure il link diretto del video da jw.org o JW Library.',
}

function isGet(req, res, asText = false) {
  if (req.method === 'GET') return true
  if (asText) res.status(405).send(MSG.metodo)
  else res.status(405).json({ error: MSG.metodo, code: 'metodo-non-consentito' })
  return false
}

function queryOf(req) {
  return req.query || {}
}

function upstreamError(res, code = 'jw-non-risponde') {
  res.status(502).json({ error: MSG.jwNonRisponde, code })
}

/** Token pubblico per la ricerca jw.org. */
export async function handleJwToken(req, res, fetchImpl = fetch) {
  if (!isGet(req, res, true)) return
  try {
    const upstream = await fetchImpl('https://b.jw-cdn.org/tokens/jworg.jwt', {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
    })
    if (!upstream.ok) {
      res.status(502).send(MSG.jwNonRisponde)
      return
    }
    const text = await upstream.text()
    res.setHeader('Cache-Control', 'public, max-age=1800')
    res.status(upstream.status).setHeader('Content-Type', 'text/plain').send(text)
  } catch {
    res.status(502).send(MSG.jwNonRisponde)
  }
}

/** Ricerca su jw.org (articoli, video, Bibbia…). */
export async function handleJwSearch(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  try {
    const query = queryOf(req)
    const language = /^[A-Za-z]{1,3}$/.test(String(query.language || ''))
      ? String(query.language)
      : 'I'
    const filter = /^[a-z]+$/i.test(String(query.filter || ''))
      ? String(query.filter)
      : 'all'
    const q = String(query.q || '').trim().slice(0, 300)
    if (!q) {
      res.status(400).json({ error: MSG.ricercaVuota, code: 'ricerca-vuota' })
      return
    }
    const url = `https://b.jw-cdn.org/apis/search/results/${encodeURIComponent(language)}/${encodeURIComponent(filter)}/?q=${encodeURIComponent(q)}`
    const upstream = await fetchImpl(url, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
      headers: {
        Authorization: String(req.headers?.authorization || ''),
        Accept: 'application/json',
      },
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      upstreamError(res)
      return
    }
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text)
  } catch {
    upstreamError(res)
  }
}

/** Video e categorie media da jw.org. */
export async function handleJwMedia(req, res, fetchImpl = fetch) {
  // Sottotitoli dentro la stessa funzione Vercel: il piano gratuito ne
  // consente al massimo 12 e una route nuova le superava.
  if (String(queryOf(req).subtitles || '') === '1') {
    return handleJwSubtitles(req, res, fetchImpl)
  }
  // Link pagina JW.org con video incorporato: stessa funzione Vercel,
  // niente route nuova (limite piano gratuito).
  if (String(queryOf(req).page || '') === '1') {
    return handleJwPageVideos(req, res, fetchImpl)
  }
  if (!isGet(req, res)) return
  try {
    const query = queryOf(req)
    const language = /^[A-Za-z]{1,3}$/.test(String(query.language || ''))
      ? String(query.language)
      : 'I'
    const lank = String(query.lank || '').trim().slice(0, 200)
    const category = /^[A-Za-z0-9]+$/.test(String(query.category || ''))
      ? String(query.category)
      : 'LatestVideos'
    const detailed = String(query.detailed || '1') !== '0'
    const url = lank
      ? `https://b.jw-cdn.org/apis/mediator/v1/media-items/${encodeURIComponent(language)}/${encodeURIComponent(lank)}?clientType=www`
      : `https://b.jw-cdn.org/apis/mediator/v1/categories/${encodeURIComponent(language)}/${encodeURIComponent(category)}?clientType=www${detailed ? '&detailed=1' : ''}`
    const upstream = await fetchImpl(url, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      if (lank && upstream.status === 404) {
        res.status(404).json({ error: MSG.videoNonTrovato, code: 'video-non-trovato' })
        return
      }
      upstreamError(res)
      return
    }
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text)
  } catch {
    upstreamError(res)
  }
}

/**
 * Controlla l'indirizzo dei sottotitoli arrivato dal mediator JW.
 * Solo https, solo host esatti in JW_SUBTITLE_HOSTS, niente credenziali
 * o porte strane, percorso .vtt. Restituisce l'URL normalizzato o null.
 */
export function validateJwSubtitleUrl(rawInput) {
  let parsed
  try {
    parsed = new URL(String(rawInput || ''))
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  if (parsed.port && parsed.port !== '443') return null
  if (!JW_SUBTITLE_HOSTS.has(parsed.hostname.toLowerCase())) return null
  if (!/\.vtt$/i.test(parsed.pathname)) return null
  parsed.port = ''
  return parsed.href
}

/**
 * Sottotitoli (VTT) di un video, scaricati dal server dell'app.
 * Il client manda solo lingua e codice video: l'indirizzo dei
 * sottotitoli lo ricava il server dal mediator JW e lo controlla con
 * validateJwSubtitleUrl, così non è un proxy aperto e il telefono non
 * dipende da CORS/CSP dell'host dei sottotitoli.
 */
export async function handleJwSubtitles(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  const query = queryOf(req)
  const language = /^[A-Za-z]{1,3}$/.test(String(query.language || ''))
    ? String(query.language)
    : 'I'
  const lank = String(query.lank || '').trim()
  if (!/^[A-Za-z0-9._-]{3,200}$/.test(lank) || !/_(VIDEO|AUDIO)\b/i.test(lank)) {
    res.status(400).json({
      error: 'Incolla un link jw.org di un video.',
      code: 'link-non-video',
    })
    return
  }
  try {
    const mediaUrl = `https://b.jw-cdn.org/apis/mediator/v1/media-items/${encodeURIComponent(language)}/${encodeURIComponent(lank)}?clientType=www`
    const mediaRes = await fetchImpl(mediaUrl, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
    })
    if (mediaRes.status === 404) {
      res.status(404).json({ error: MSG.videoNonTrovato, code: 'video-non-trovato' })
      return
    }
    if (!mediaRes.ok) {
      upstreamError(res)
      return
    }
    const data = await mediaRes.json()
    const media = Array.isArray(data?.media) ? data.media[0] : undefined
    if (!media) {
      res.status(404).json({ error: MSG.videoNonTrovato, code: 'video-non-trovato' })
      return
    }
    let subtitleRaw = ''
    for (const file of Array.isArray(media.files) ? media.files : []) {
      if (file?.subtitles?.url) {
        subtitleRaw = String(file.subtitles.url)
        break
      }
    }
    if (!subtitleRaw) {
      res.status(404).json({
        error: MSG.senzaSottotitoli,
        code: 'senza-sottotitoli',
      })
      return
    }
    const subtitleUrl = validateJwSubtitleUrl(subtitleRaw)
    if (!subtitleUrl) {
      // Host non in lista esatta: non lo seguiamo mai.
      res.status(502).json({
        error: MSG.sottotitoliNonDisponibili,
        code: 'sottotitoli-non-disponibili',
      })
      return
    }
    const upstream = await fetchImpl(subtitleUrl, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
      redirect: 'manual',
    })
    if (!upstream.ok) {
      upstreamError(res)
      return
    }
    const vtt = await readBodyCapped(upstream, SUBTITLES_MAX_BYTES)
    if (vtt === null || !/^\uFEFF?WEBVTT\b/.test(vtt)) {
      res.status(502).json({
        error: MSG.sottotitoliNonDisponibili,
        code: 'sottotitoli-non-disponibili',
      })
      return
    }
    res
      .status(200)
      .setHeader('Content-Type', 'text/vtt; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(vtt)
  } catch {
    upstreamError(res)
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
    if (
      !Number.isInteger(book) || book < 1 || book > 66 ||
      !Number.isInteger(chapter) || chapter < 1 || chapter > 200
    ) {
      res.status(400).json({
        error: 'Scegli un libro e un capitolo della Bibbia.',
        code: 'parametri-non-validi',
      })
      return
    }
    const locale = language === 'E' ? { r: 'r1', lp: 'lp-e' } : { r: 'r6', lp: 'lp-i' }
    const url = `https://wol.jw.org/wol/b/${locale.r}/${locale.lp}/nwtsty/${book}/${chapter}`
    const upstream = await fetchImpl(url, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JW-Studio/1.0',
      },
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      upstreamError(res)
      return
    }
    res
      .status(upstream.status)
      .setHeader('Content-Type', 'application/json')
      .setHeader('Cache-Control', 'public, max-age=86400')
      .send(text)
    // verse è facoltativo: lo estrae il client. Resta per la firma.
    void verse
  } catch {
    upstreamError(res)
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

/**
 * Controlla un indirizzo candidato per jw-resolve.
 * Restituisce `{ url }` normalizzato oppure `{ error, code }`.
 * Regole: solo https, solo www.jw.org / wol.jw.org (jw.org nudo diventa
 * www.jw.org), niente credenziali, niente porte diverse da 443.
 * Senza schema si accetta solo se l'indirizzo inizia con uno di quegli
 * host esatti: una stringa che contiene «jw.org» altrove non basta.
 */
export function validateJwResolveUrl(rawInput, base) {
  const raw = String(rawInput || '').trim()
  if (!raw || /\s/.test(raw)) {
    return { error: MSG.linkNonValido, code: 'link-non-valido' }
  }
  let candidate = raw
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    // Senza schema: deve iniziare con l'host esatto (con o senza percorso).
    if (/^(www\.jw\.org|wol\.jw\.org|jw\.org)([/?#]|$)/i.test(raw)) {
      candidate = `https://${raw}`
    } else if (base) {
      // Redirect relativo da una pagina già controllata.
      try {
        candidate = new URL(raw, base).href
      } catch {
        return { error: MSG.linkNonValido, code: 'link-non-valido' }
      }
    } else {
      return {
        error: /jw\.org/i.test(raw) ? MSG.linkNonJw : MSG.linkNonValido,
        code: /jw\.org/i.test(raw) ? 'link-non-jw' : 'link-non-valido',
      }
    }
  }
  let parsed
  try {
    parsed = new URL(candidate)
  } catch {
    return { error: MSG.linkNonValido, code: 'link-non-valido' }
  }
  if (parsed.protocol !== 'https:') {
    return { error: MSG.linkNonValido, code: 'link-non-valido' }
  }
  if (parsed.username || parsed.password) {
    return { error: MSG.linkNonValido, code: 'link-non-valido' }
  }
  if (parsed.port && parsed.port !== '443') {
    return { error: MSG.linkNonValido, code: 'link-non-valido' }
  }
  parsed.port = ''
  const host = parsed.hostname.toLowerCase()
  if (host === 'jw.org') parsed.hostname = 'www.jw.org'
  else if (!JW_HOSTS.has(host)) {
    return { error: MSG.linkNonJw, code: 'link-non-jw' }
  }
  return { url: parsed.href }
}

function extractCanonical(html, fallback) {
  const m =
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) ||
    html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i)
  if (m?.[1]) {
    // Il link canonico dichiarato dalla pagina vale solo se è jw.org.
    const checked = validateJwResolveUrl(decodeHtml(m[1]), fallback)
    if (checked.url) return checked.url
  }
  return fallback
}

function extractDocid(html, url) {
  const fromUrl = String(url).match(/[?&]docid=(\d{6,})/i)
  if (fromUrl) return fromUrl[1]
  const fromHtml = html.match(/docid[=/](\d{6,})/i)
  return fromHtml?.[1] || undefined
}

function extractMediaKey(url) {
  const m = String(url).match(/[?&](?:lank|item)=([^&#]+)/i)
  if (!m) return undefined
  try {
    const value = decodeURIComponent(m[1])
    return /^[A-Za-z0-9._-]{3,200}$/.test(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** Lingua dal percorso (/it/, /en/…) o da wtlocale/lp-i, se riconoscibile. */
function languageOf(url) {
  try {
    const parsed = new URL(url)
    const first = parsed.pathname.split('/').filter(Boolean)[0] || ''
    if (/^[a-z]{2}(-[a-z]{2})?$/i.test(first) && first.length <= 5) {
      return first.toLowerCase().slice(0, 2)
    }
    const wtlocale = (parsed.searchParams.get('wtlocale') || '').toUpperCase()
    if (wtlocale === 'I') return 'it'
    if (wtlocale === 'E') return 'en'
    if (/lp-i\b/i.test(parsed.pathname)) return 'it'
    if (/lp-e\b/i.test(parsed.pathname)) return 'en'
  } catch {
    /* indirizzo già controllato: qui non si arriva */
  }
  return undefined
}

function buildStartUrl(query) {
  const language = /^[A-Za-z]{1,3}$/.test(String(query.language || ''))
    ? String(query.language)
    : 'I'
  const raw = String(query.url || query.q || '').trim()
  const docid = String(query.docid || '').trim()
  if (docid) {
    if (!/^\d{6,}$/.test(docid)) {
      return { error: MSG.linkNonValido, code: 'link-non-valido' }
    }
    return {
      url: `https://www.jw.org/finder?wtlocale=${encodeURIComponent(language)}&docid=${encodeURIComponent(docid)}&srcid=share`,
    }
  }
  if (!raw) return { error: MSG.linkNonValido, code: 'link-non-valido' }
  if (/^\d{6,}$/.test(raw)) {
    return {
      url: `https://www.jw.org/finder?wtlocale=${encodeURIComponent(language)}&docid=${encodeURIComponent(raw)}&srcid=share`,
    }
  }
  return validateJwResolveUrl(raw)
}

function headerOf(upstream, name) {
  const headers = upstream?.headers
  if (!headers) return ''
  if (typeof headers.get === 'function') return String(headers.get(name) || '')
  return String(headers[name] || headers[name.toLowerCase()] || '')
}

/** Legge il corpo con tetto di byte; `null` se troppo grande. */
async function readBodyCapped(upstream, maxBytes = RESOLVE_MAX_BYTES) {
  const declared = Number(headerOf(upstream, 'content-length') || 0)
  if (declared > maxBytes) return null
  const reader = upstream?.body?.getReader?.()
  if (reader) {
    const chunks = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value?.byteLength || 0
      if (total > maxBytes) {
        try {
          await reader.cancel()
        } catch {
          /* già chiuso */
        }
        return null
      }
      chunks.push(value)
    }
    return new TextDecoder().decode(
      chunks.reduce((acc, chunk) => {
        const next = new Uint8Array(acc.length + chunk.length)
        next.set(acc)
        next.set(chunk, acc.length)
        return next
      }, new Uint8Array(0)),
    )
  }
  if (typeof upstream.arrayBuffer === 'function') {
    const buffer = await upstream.arrayBuffer()
    if (buffer.byteLength > maxBytes) return null
    return new TextDecoder().decode(buffer)
  }
  const text = await upstream.text()
  if (new TextEncoder().encode(text).length > maxBytes) return null
  return text
}

/**
 * Scarica una pagina JW.org già controllata da validateJwResolveUrl.
 * Redirect seguiti a mano (massimo 5) ricontrollando l'host a ogni passo:
 * mai uscire da www.jw.org / wol.jw.org. Solo HTML, tetto di byte e
 * tempo massimo. Restituisce { html, finalUrl } oppure
 * { status, error, code } con messaggio in italiano semplice.
 */
async function fetchJwHtml(startUrl, fetchImpl) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS)
  try {
    let current = startUrl
    let upstream = null
    for (let hop = 0; hop <= RESOLVE_MAX_REDIRECTS; hop++) {
      upstream = await Promise.race([
        fetchImpl(current, {
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'text/html,application/xhtml+xml',
            'User-Agent': 'JW-Studio/1.0',
            'Accept-Language': 'it,en;q=0.8',
          },
        }),
        new Promise((_, reject) => {
          if (controller.signal.aborted) reject(new Error('timeout'))
          else {
            controller.signal.addEventListener(
              'abort',
              () => reject(new Error('timeout')),
              { once: true },
            )
          }
        }),
      ])
      const status = upstream.status || 0
      if (status >= 300 && status < 400) {
        const location = headerOf(upstream, 'location')
        if (!location || hop === RESOLVE_MAX_REDIRECTS) {
          return { status: 502, error: MSG.jwNonRisponde, code: 'jw-non-risponde' }
        }
        const next = validateJwResolveUrl(location, current)
        if (!next.url) {
          return { status: 400, error: MSG.linkNonJw, code: 'link-non-jw' }
        }
        current = next.url
        continue
      }
      break
    }
    if (!upstream || !upstream.ok) {
      return { status: 502, error: MSG.jwNonRisponde, code: 'jw-non-risponde' }
    }
    const contentType = headerOf(upstream, 'content-type').toLowerCase()
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return { status: 502, error: MSG.jwNonRisponde, code: 'contenuto-non-html' }
    }
    const html = await readBodyCapped(upstream)
    if (html === null) {
      return { status: 502, error: MSG.jwNonRisponde, code: 'contenuto-troppo-grande' }
    }
    return { html, finalUrl: current }
  } catch {
    return {
      status: 502,
      error: MSG.jwNonRisponde,
      code: controller.signal.aborted ? 'tempo-scaduto' : 'jw-non-risponde',
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Risolve un link jw.org (finder/open/docid/URL articolo) nel titolo reale.
 * Serve perché /finder?docid=… non ha uno slug leggibile lato client (CORS).
 * Legge solo titolo e anteprima breve dai meta: mai il testo integrale.
 */
export async function handleJwResolve(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  const start = buildStartUrl(queryOf(req))
  if (!start.url) {
    res.status(400).json({ error: start.error, code: start.code })
    return
  }
  const page = await fetchJwHtml(start.url, fetchImpl)
  if (!page.html) {
    res.status(page.status).json({ error: page.error, code: page.code })
    return
  }
  const { html, finalUrl } = page
  const title = extractTitle(html)
  const snippet = extractDescription(html)
  const canonicalUrl = extractCanonical(html, finalUrl)
  const docid = extractDocid(html, `${start.url} ${finalUrl} ${canonicalUrl}`)
  const mediaKey = extractMediaKey(`${start.url} ${finalUrl} ${canonicalUrl}`)

  if (!title) {
    res.status(404).json({
      error: MSG.titoloNonTrovato,
      code: 'titolo-non-trovato',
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
    lank: mediaKey,
    language: languageOf(canonicalUrl) || languageOf(finalUrl),
    kind: /\/video|lank=|_(VIDEO|AUDIO)\b/i.test(`${canonicalUrl} ${start.url}`)
      ? 'video'
      : 'article',
  })
}

/** Codice lingua JW (I, E…) da link/pagina, con riserva dal client. */
function languageCodeOf(url, fallback) {
  try {
    const parsed = new URL(url)
    const wtlocale = (parsed.searchParams.get('wtlocale') || '').toUpperCase()
    if (/^[A-Z]{1,3}$/.test(wtlocale)) return wtlocale
    const first = (parsed.pathname.split('/').filter(Boolean)[0] || '').toLowerCase()
    if (first === 'it') return 'I'
    if (first === 'en') return 'E'
    if (/lp-i\b/i.test(parsed.pathname)) return 'I'
    if (/lp-e\b/i.test(parsed.pathname)) return 'E'
  } catch {
    /* indirizzo già controllato */
  }
  return /^[A-Za-z]{1,3}$/.test(String(fallback || ''))
    ? String(fallback).toUpperCase()
    : 'I'
}

/**
 * Docid principale della pagina: quello dichiarato dal body/canonical,
 * non il primo docid citato nei link correlati.
 */
function primaryDocid(html, url) {
  const patterns = [
    /<body[^>]+data-docid=["'](\d{6,})["']/i,
    /<body[^>]+class=["'][^"']*\bdocId-(\d{6,})\b/i,
    /<body[^>]+id=["']mid(\d{6,})["']/i,
    /data-insight-context-id=["']pa-(\d{6,})["']/i,
    /[?&]docid=(\d{6,})/i,
  ]
  for (const re of patterns) {
    const m = html.match(re) || String(url).match(re)
    if (m?.[1]) return m[1]
  }
  return extractDocid(html, url)
}

/** Lank video espliciti nella pagina (attributi, link finder, JSON). */
export function extractPageVideoLanks(html) {
  const found = []
  const seen = new Set()
  const patterns = [
    /data-lank=["']([A-Za-z0-9._-]+)["']/gi,
    /[?&](?:lank|item)=([A-Za-z0-9._-]+)/gi,
    /"(?:lank|naturalKey|languageAgnosticNaturalKey)"\s*:\s*"([A-Za-z0-9._-]+)"/gi,
  ]
  for (const re of patterns) {
    for (const m of html.matchAll(re)) {
      const lank = m[1]
      // Solo video: l'audio non è la sezione Video → studio.
      if (!/_VIDEO\b/i.test(lank) && !/^media-/i.test(lank)) continue
      if (/_AUDIO\b/i.test(lank)) continue
      if (seen.has(lank)) continue
      seen.add(lank)
      found.push(lank)
      if (found.length >= 12) return found
    }
  }
  return found
}

function formatDurationSec(sec) {
  const total = Math.round(Number(sec) || 0)
  if (!total) return ''
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h
    ? `${h}h ${m}m`
    : `${m}m ${String(s).padStart(2, '0')}s`
}

/**
 * Video incorporati in una pagina con docid, dai link media ufficiali
 * JW (host e percorso fissi, docid numerico già controllato: nessun
 * indirizzo scelto dall'utente). Ogni traccia video diventa il lank
 * docid-<docid>_<traccia>_VIDEO, lo stesso della ricerca JW.
 * La variante con audiodescrizione non è un secondo video da scegliere
 * se c'è la versione normale: è la stessa pagina, stesso contenuto.
 */
async function pageVideosFromDocid(docid, language, fetchImpl) {
  const url =
    'https://b.jw-cdn.org/apis/pub-media/GETPUBMEDIALINKS' +
    `?docid=${encodeURIComponent(docid)}&output=json&fileformat=MP4,M4V` +
    `&alllangs=0&langwritten=${encodeURIComponent(language)}&txtCMSLang=${encodeURIComponent(language)}`
  let data
  try {
    const upstream = await fetchImpl(url, {
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    })
    if (!upstream.ok) return []
    data = await upstream.json()
  } catch {
    return []
  }
  const byTrack = new Map()
  const formats = data?.files?.[language] || {}
  for (const files of Object.values(formats)) {
    for (const file of Array.isArray(files) ? files : []) {
      const track = Number(file?.track)
      if (!Number.isInteger(track) || track < 1) continue
      if (!/video/i.test(String(file?.mimetype || 'video'))) continue
      const prev = byTrack.get(track)
      const candidate = {
        lank: `docid-${docid}_${track}_VIDEO`,
        title: decodeHtml(String(file?.title || '')),
        durationSec: Math.round(Number(file?.duration) || 0),
        duration: formatDurationSec(file?.duration),
        hasSubtitles: Boolean(file?.subtitles?.url),
      }
      // Tra le risoluzioni della stessa traccia basta una voce,
      // preferendo quella che dichiara i sottotitoli.
      if (!prev || (candidate.hasSubtitles && !prev.hasSubtitles)) {
        byTrack.set(track, candidate)
      }
    }
  }
  let videos = [...byTrack.values()].sort((a, b) => a.lank.localeCompare(b.lank, undefined, { numeric: true }))
  const normal = videos.filter((v) => !/audiodescrizione|audio description/i.test(v.title))
  if (normal.length && normal.length < videos.length) videos = normal
  return videos.slice(0, 12)
}

/** Titolo/durata dal mediator per i lank espliciti senza titolo. */
async function enrichPageVideos(videos, language, fetchImpl) {
  return Promise.all(
    videos.map(async (video) => {
      if (video.title) return video
      try {
        const upstream = await fetchImpl(
          `https://b.jw-cdn.org/apis/mediator/v1/media-items/${encodeURIComponent(language)}/${encodeURIComponent(video.lank)}?clientType=www`,
          { signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS) },
        )
        if (!upstream.ok) return null
        const data = await upstream.json()
        const media = Array.isArray(data?.media) ? data.media[0] : undefined
        if (!media) return null
        const files = Array.isArray(media.files) ? media.files : []
        return {
          ...video,
          title: decodeHtml(String(media.title || video.lank)),
          duration: String(media.durationFormattedMinSec || media.durationFormattedHHMM || ''),
          hasSubtitles: files.some((f) => f?.subtitles?.url),
        }
      } catch {
        return null
      }
    }),
  ).then((list) => list.filter(Boolean))
}

/**
 * Link pagina JW.org (news, biblioteca, articolo…) con video dentro:
 * trova i video della pagina e li restituisce al client. Un video solo
 * → il client trascrive diretto; più video → scelta chiara nell'app;
 * nessuno → messaggio semplice distinto. Stessa allowlist di
 * jw-resolve: solo https www.jw.org / wol.jw.org, redirect ricontrollati.
 */
export async function handleJwPageVideos(req, res, fetchImpl = fetch) {
  if (!isGet(req, res)) return
  const query = queryOf(req)
  const checked = validateJwResolveUrl(String(query.url || ''))
  if (!checked.url) {
    res.status(400).json({ error: checked.error, code: checked.code })
    return
  }
  const page = await fetchJwHtml(checked.url, fetchImpl)
  if (!page.html) {
    res.status(page.status).json({ error: page.error, code: page.code })
    return
  }
  const { html, finalUrl } = page
  const canonicalUrl = extractCanonical(html, finalUrl)
  const language = languageCodeOf(canonicalUrl, query.language)
  const docid = primaryDocid(html, `${checked.url} ${finalUrl} ${canonicalUrl}`)

  let videos = docid ? await pageVideosFromDocid(docid, language, fetchImpl) : []
  if (!videos.length) {
    videos = await enrichPageVideos(
      extractPageVideoLanks(html).map((lank) => ({ lank, title: '', duration: '', durationSec: 0, hasSubtitles: false })),
      language,
      fetchImpl,
    )
  }
  if (!videos.length) {
    res.status(404).json({
      error: MSG.paginaSenzaVideo,
      code: 'pagina-senza-video',
      url: canonicalUrl,
    })
    return
  }
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.status(200).json({
    pageTitle: extractTitle(html),
    url: canonicalUrl,
    language,
    videos,
  })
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
