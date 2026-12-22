import { readApiJson } from './apiJson'
import type { ContentKind, JwDeepSearchResult, JwResult } from '../types'
import { bibleOpenUrl, parseScriptureLabel } from './bibleRefs'
import {
  extractJwRefs,
  buildJwLibraryShareLink,
  isMediaLank,
  publicationSymbol,
} from './jwLibrary'
import { classifySection, groupResultsBySection, sectionToKind } from './jwSections'
import {
  buildThematicQueries,
  looksLikeScriptureQuery,
  scoreThemeMatch,
} from './jwThemeSearch'
import { formatTranscriptWithTimestamps, parseVtt, type VttCue } from './vtt'
import { decodeHtmlEntities, stripHtmlText } from './htmlText'

let cachedToken = ''
let tokenFetchedAt = 0
let tokenRequest: Promise<string> | undefined

async function getToken(): Promise<string> {
  const fresh = Date.now() - tokenFetchedAt < 50 * 60 * 1000
  if (cachedToken && fresh) return cachedToken
  tokenRequest ??= fetch('/api/jw-token', { signal: AbortSignal.timeout(8_000) })
    .then(async (res) => {
      if (!res.ok) throw new Error('jw.org non risponde in questo momento. Riprova tra poco.')
      cachedToken = (await res.text()).trim()
      tokenFetchedAt = Date.now()
      return cachedToken
    })
    .finally(() => { tokenRequest = undefined })
  return tokenRequest
}

function mapKindLegacy(subtype?: string, layoutHints: string[] = []): ContentKind {
  const section = classifySection({ subtype, layoutHints })
  return sectionToKind(section, subtype)
}

function flattenResults(payload: Record<string, unknown>): JwResult[] {
  const out: JwResult[] = []
  const layout = Array.isArray(payload.layout) ? (payload.layout as string[]) : []
  const top = Array.isArray(payload.results) ? payload.results : []

  for (const entry of top as Array<Record<string, unknown>>) {
    const groupLayout = Array.isArray(entry.layout) ? (entry.layout as string[]) : layout
    const groupLabel = entry.label ? stripHtml(String(entry.label)) : undefined
    const items =
      entry.type === 'group' && Array.isArray(entry.results)
        ? (entry.results as Array<Record<string, unknown>>)
        : entry.type === 'item'
          ? [entry]
          : []

    for (const item of items) {
      if (item.type && item.type !== 'item') continue
      const links = (item.links || {}) as Record<string, string>
      const jwUrl = links['jw.org'] || ''
      const wolUrl = links.wol || ''
      const image = (item.image as { url?: string } | undefined)?.url
      const rawLank = item.lank ? String(item.lank) : undefined
      const refs = extractJwRefs(jwUrl)
      const wolRefs = extractJwRefs(wolUrl)
      const lank = [rawLank, refs.lank, wolRefs.lank].find(isMediaLank)
      let docid = refs.docid || wolRefs.docid
      if (!docid && rawLank) {
        const nested = rawLank.match(/^pa-(\d{6,})$/i)
        if (nested) docid = nested[1]
      }
      const pub =
        refs.pub ||
        wolRefs.pub ||
        publicationSymbol(rawLank) ||
        publicationSymbol(refs.lank) ||
        publicationSymbol(wolRefs.lank)
      // Preferisci sempre un open link jw.org (apribile anche in JW Library)
      const url =
        jwUrl ||
        (docid
          ? `https://www.jw.org/open?docid=${encodeURIComponent(docid)}&prefer=lang&wtlocale=I`
          : '') ||
        (lank
          ? `https://www.jw.org/open?item=${encodeURIComponent(lank)}&prefer=lang&wtlocale=I`
          : '') ||
        (pub
          ? `https://www.jw.org/open?pub=${encodeURIComponent(pub)}&prefer=lang&wtlocale=I`
          : '') ||
        wolUrl
      if (!url) continue
      const subtype = item.subtype ? String(item.subtype) : undefined
      const context = item.context ? stripHtml(String(item.context)) : undefined
      const section = classifySection({
        subtype,
        context,
        groupLabel,
        layoutHints: groupLayout,
      })
      const insight = item.insight as { rank?: number } | undefined
      out.push({
        id: String(lank || docid || pub || item.title || uidFallback()),
        title: stripHtml(String(item.title || 'Senza titolo')),
        snippet: stripHtml(String(item.snippet || '')),
        kind: sectionToKind(section, subtype) || mapKindLegacy(subtype, groupLayout),
        section,
        url,
        wolUrl: wolUrl || undefined,
        lank,
        docid,
        image,
        duration: item.duration ? String(item.duration) : undefined,
        context,
        subtype,
        rank: typeof insight?.rank === 'number' ? insight.rank : undefined,
      })
    }
  }
  return out
}

function uidFallback() {
  return `jw_${Math.random().toString(36).slice(2, 9)}`
}

function stripHtml(html: string): string {
  // Anche le entità: «Romani&nbsp;9:2» deve leggersi «Romani 9:2».
  return stripHtmlText(html)
}

export type JwSearchFilter =
  | 'all'
  | 'publications'
  | 'videos'
  | 'audio'
  | 'bible'
  | 'indexes'

export async function searchJw(
  query: string,
  opts: { language?: string; filter?: JwSearchFilter | string } = {},
): Promise<JwResult[]> {
  const q = query.trim()
  if (!q) return []
  const language = opts.language || 'I'
  const filter = opts.filter || 'all'
  const token = await getToken()
  const url = `/api/jw-search?language=${encodeURIComponent(language)}&filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw new Error('jw.org non risponde in questo momento. Riprova tra poco.')
  const data = (await res.json()) as Record<string, unknown>
  return flattenResults(data)
}

/**
 * Ricerca approfondita: più query tematiche + filtri del sito (anche Bibbia),
 * punteggio stretto sul tema dell’utente e risultati divisi per sezione.
 * Garanzia: include sempre tutti i risultati della ricerca semplice
 * («Tutto il sito» con le parole esatte dell’utente), così approfondita
 * non trova mai meno della semplice. Il punteggio ordina e aggiunge
 * risultati attinenti dalle altre query, non toglie quelli di base.
 */
export async function searchJwDeep(
  userText: string,
  opts: {
    language?: string
    /** Filtri API da interrogare in parallelo */
    filters?: JwSearchFilter[]
    maxQueries?: number
    perSection?: number
    minThemeScore?: number
  } = {},
): Promise<JwDeepSearchResult> {
  const language = opts.language || 'I'
  const scriptureQuery = looksLikeScriptureQuery(userText)
  const explicitFilters = opts.filters
  const filters = explicitFilters || [
    'publications',
    'videos',
    'indexes',
    'audio',
    'bible',
  ]
  const { queries, themeTokens, userTokens } = buildThematicQueries(
    userText,
    opts.maxQueries ?? (scriptureQuery ? 3 : 4),
  )
  if (!queries.length) {
    return { sections: [], flat: [], queriesUsed: [], themeTokens: [] }
  }

  // Le parole esatte dell’utente vanno sempre cercate per prime: sono
  // la base della ricerca semplice, che l’approfondita deve contenere.
  const exactQuery = userText.trim()
  const searchQueries = [
    exactQuery,
    ...queries.filter((q) => q.toLowerCase() !== exactQuery.toLowerCase()),
  ]

  let attempted = 0
  let failed = 0
  let lastError: unknown = null
  const baseKeys = new Set<string>()
  const jobs = searchQueries.flatMap((q) => {
    // Senza filtri espliciti, la query esatta cerca anche in «Tutto il
    // sito» (il filtro della ricerca semplice): prima mancava, e con
    // il punteggio stretto restavano 4 risultati dove la semplice ne
    // trovava molti.
    const queryFilters =
      q === exactQuery && !explicitFilters
        ? Array.from(new Set<JwSearchFilter>(['all', ...filters]))
        : filters
    return queryFilters.map(async (filter) => {
      try {
        // Su query non scritturali, evita di moltiplicare ricerche bible su ogni variante
        if (filter === 'bible' && !scriptureQuery && q !== searchQueries[0]) {
          return [] as JwResult[]
        }
        attempted += 1
        const rows = await searchJw(q, { language, filter })
        if (q === exactQuery && filter === 'all') {
          for (const row of rows) {
            baseKeys.add(`${row.docid || ''}|${row.lank || ''}|${row.url}`)
          }
        }
        return rows.map((r) => ({
          ...r,
          themeScore: scoreThemeMatch(r, themeTokens, q, userTokens),
          matchedQueries: [q],
        }))
      } catch (error) {
        failed += 1
        lastError = error
        return [] as JwResult[]
      }
    })
  })

  const batches = await Promise.all(jobs)
  // Offline o jw.org giù non è «nessun risultato»: se ogni ricerca è
  // fallita, l'errore sale e chi chiama lo dice in parole semplici.
  if (attempted > 0 && failed === attempted && !parseScriptureLabel(userText.trim()).bible) {
    throw lastError instanceof Error
      ? lastError
      : new Error('jw.org non risponde in questo momento. Riprova tra poco.')
  }
  const byKey = new Map<string, JwResult>()

  for (const row of batches.flat()) {
    const key = `${row.docid || ''}|${row.lank || ''}|${row.url}`
    const prev = byKey.get(key)
    if (!prev) {
      byKey.set(key, row)
      continue
    }
    const mergedQueries = Array.from(
      new Set([...(prev.matchedQueries || []), ...(row.matchedQueries || [])]),
    )
    byKey.set(key, {
      ...prev,
      themeScore: Math.max(prev.themeScore || 0, row.themeScore || 0),
      rank: Math.min(prev.rank ?? 999, row.rank ?? 999),
      matchedQueries: mergedQueries,
      snippet: (row.snippet?.length || 0) > (prev.snippet?.length || 0) ? row.snippet : prev.snippet,
    })
  }

  // Versetto diretto se la query è un riferimento biblico riconoscibile
  const parsed = parseScriptureLabel(userText.trim())
  if (parsed.bible) {
    const label = userText.trim() || parsed.bookName || parsed.bible
    const direct: JwResult = {
      id: `bible-${parsed.bible}`,
      title: label,
      snippet: 'Riferimento biblico riconosciuto — aprilo in JW Library o su jw.org',
      kind: 'bible',
      section: 'bibbia',
      url: bibleOpenUrl(parsed.bible, language),
      themeScore: 100,
      matchedQueries: [userText.trim()],
      rank: 1,
    }
    byKey.set(`||${direct.url}`, direct)
  }

  const minScore = opts.minThemeScore ?? (scriptureQuery ? 2.5 : 4.5)
  const isBase = (r: JwResult) =>
    baseKeys.has(`${r.docid || ''}|${r.lank || ''}|${r.url}`)
  let flat = Array.from(byKey.values())
    .filter((r) => {
      if (isBase(r)) return true
      const score = r.themeScore || 0
      if (score >= minScore) return true
      if (r.rank !== undefined && r.rank <= 2 && score >= 2) return true
      if (r.section === 'bibbia' && score >= 2) return true
      return false
    })
    .sort(
      (a, b) =>
        (b.themeScore || 0) - (a.themeScore || 0) || (a.rank || 99) - (b.rank || 99),
    )

  // Fallback cauto: pochi risultati ma comunque attinenti (score >= 2), non i primi 40 a caso
  if (flat.length < 4) {
    flat = Array.from(byKey.values())
      .filter((r) => isBase(r) || (r.themeScore || 0) >= 2)
      .sort(
        (a, b) =>
          (b.themeScore || 0) - (a.themeScore || 0) || (a.rank || 99) - (b.rank || 99),
      )
      .slice(0, 18)
  }

  const perSection = opts.perSection ?? (scriptureQuery ? 10 : 6)
  const sections = groupResultsBySection(flat).map((s) => {
    // Il tetto per sezione vale per i risultati aggiunti dalle query
    // tematiche: quelli della ricerca semplice restano tutti, altrimenti
    // il tetto potrebbe di nuovo far trovare meno alla approfondita.
    let extras = 0
    const items = s.items.filter((item) => {
      if (isBase(item)) return true
      extras += 1
      return extras <= perSection
    })
    return { ...s, items }
  })
  const cappedFlat = sections.flatMap((s) => s.items)

  return {
    sections,
    flat: cappedFlat,
    queriesUsed: searchQueries,
    themeTokens,
  }
}

export interface LatestMediaItem {
  guid: string
  title: string
  description: string
  published: string
  duration: string
  image?: string
  url: string
  lank?: string
  libraryUrl?: string
  subtitleUrl?: string
  hasSubtitles?: boolean
}

export interface JwMediaDetails {
  title: string
  description: string
  lank: string
  duration: string
  image?: string
  url: string
  libraryUrl?: string
  subtitleUrl?: string
  progressiveUrl?: string
}

function pickSubtitleUrl(files: Array<Record<string, unknown>> | undefined): string | undefined {
  if (!Array.isArray(files)) return undefined
  for (const f of files) {
    const sub = f.subtitles as { url?: string } | undefined
    if (sub?.url) return String(sub.url)
  }
  return undefined
}

function pickProgressiveUrl(files: Array<Record<string, unknown>> | undefined): string | undefined {
  if (!Array.isArray(files)) return undefined
  const preferred = ['720p', '480p', '360p', '240p']
  for (const label of preferred) {
    const hit = files.find((f) => String(f.label || '') === label && f.progressiveDownloadURL)
    if (hit?.progressiveDownloadURL) return String(hit.progressiveDownloadURL)
  }
  const any = files.find((f) => f.progressiveDownloadURL)
  return any?.progressiveDownloadURL ? String(any.progressiveDownloadURL) : undefined
}

function mapMediaItem(m: Record<string, unknown>, language: string): JwMediaDetails {
  const images = (m.images || {}) as Record<string, Record<string, string>>
  const image =
    images?.pnr?.lg || images?.pnr?.md || images?.lsr?.lg || images?.sqr?.lg || undefined
  const naturalKey = String(m.languageAgnosticNaturalKey || m.naturalKey || '')
  const files = m.files as Array<Record<string, unknown>> | undefined
  const share =
    buildJwLibraryShareLink({ lank: naturalKey, wtlocale: language }, language) ||
    `https://www.jw.org/finder?srcid=jwlshare&wtlocale=${language}&lank=${encodeURIComponent(naturalKey)}`
  return {
    title: decodeHtmlEntities(String(m.title || '')),
    description: decodeHtmlEntities(String(m.description || '')),
    lank: naturalKey,
    duration: String(m.durationFormattedMinSec || m.durationFormattedHHMM || ''),
    image,
    url: share,
    libraryUrl: naturalKey
      ? `jwlibrary:///finder?wtlocale=${encodeURIComponent(language)}&lank=${encodeURIComponent(naturalKey)}`
      : undefined,
    subtitleUrl: pickSubtitleUrl(files),
    progressiveUrl: pickProgressiveUrl(files),
  }
}

function mapLatestMediaItem(m: Record<string, unknown>, language: string): LatestMediaItem {
  const details = mapMediaItem(m, language)
  return {
    guid: String(m.guid || details.lank),
    title: details.title,
    description: details.description,
    published: String(m.firstPublished || ''),
    duration: details.duration,
    image: details.image,
    url: details.url,
    lank: details.lank || undefined,
    libraryUrl: details.libraryUrl,
    subtitleUrl: details.subtitleUrl,
    hasSubtitles: Boolean(details.subtitleUrl),
  }
}

export async function fetchLatestVideos(language = 'I'): Promise<LatestMediaItem[]> {
  const res = await fetchAppApi(
    `/api/jw-media?language=${encodeURIComponent(language)}&category=LatestVideos`,
  )
  const data = await readApiJson<{ category?: { media?: Record<string, unknown>[] } }>(
    res,
    'jw.org non risponde in questo momento. Riprova tra poco.',
  )
  const media = data?.category?.media || []
  return media.slice(0, 12).map((m: Record<string, unknown>) => mapLatestMediaItem(m, language))
}

/** Categorie video ministero su jw.org (Adunanze e ministero). */
export const MINISTRY_VIDEO_CATEGORIES = [
  { key: 'VODMinistryTools', label: 'Strumenti per il ministero' },
  { key: 'VODSampleConversations', label: 'Conversazioni modello' },
  { key: 'VODMinistryTeachings', label: 'Insegnamenti fondamentali' },
  { key: 'VODMinistryImproveSkills', label: 'Affiniamo le capacità' },
  { key: 'VODMinistryMethods', label: 'Metodi di predicazione' },
  { key: 'VODMinistryExpandMinistry', label: 'Espandere il ministero' },
] as const

export async function fetchMediaCategory(
  category: string,
  language = 'I',
  limit = 40,
): Promise<LatestMediaItem[]> {
  const res = await fetchAppApi(
    `/api/jw-media?language=${encodeURIComponent(language)}&category=${encodeURIComponent(category)}&detailed=1`,
  )
  const data = await readApiJson<{ category?: { media?: Record<string, unknown>[] } }>(
    res,
    'jw.org non risponde in questo momento. Riprova tra poco.',
  )
  const media = data?.category?.media || []
  return media
    .slice(0, limit)
    .map((m: Record<string, unknown>) => mapLatestMediaItem(m, language))
}

const MSG_OFFLINE =
  'Connessione assente o debole. Controlla la rete e riprova.'
const MSG_SERVIZIO =
  'jw.org non risponde in questo momento. Riprova tra poco.'

/** Fetch verso le API dell'app: errori distinti, mai rete a vuoto. */
async function fetchAppApi(url: string): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(MSG_OFFLINE)
  }
  try {
    return await fetch(url)
  } catch {
    // Rete presente ma richiesta fallita: è il servizio, non la connessione.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(MSG_OFFLINE)
    }
    throw new Error(MSG_SERVIZIO)
  }
}

async function apiErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.clone().json()) as { error?: unknown }
    if (typeof data?.error === 'string' && data.error.trim()) return data.error
  } catch {
    /* risposta non JSON: vale il messaggio di riserva */
  }
  return fallback
}

/** Dettagli media JW (inclusi sottotitoli) tramite lank. */
export async function fetchMediaByLank(
  lank: string,
  language = 'I',
): Promise<JwMediaDetails> {
  const key = lank.trim()
  if (!key) throw new Error('Non ho trovato questo video su jw.org.')
  const res = await fetchAppApi(
    `/api/jw-media?language=${encodeURIComponent(language)}&lank=${encodeURIComponent(key)}`,
  )
  if (!res.ok) {
    throw new Error(
      await apiErrorMessage(
        res,
        res.status >= 500
          ? MSG_SERVIZIO
          : 'Non ho trovato questo video su jw.org. Controlla il link e riprova.',
      ),
    )
  }
  const data = await res.json()
  const media = (data?.media || [])[0] as Record<string, unknown> | undefined
  if (!media) throw new Error('Non ho trovato questo video su jw.org. Controlla il link e riprova.')
  return mapMediaItem(media, language)
}

export interface VideoTranscriptResult {
  media: JwMediaDetails
  vtt: string
  transcript: string
  cues: VttCue[]
  timedText: string
}

export interface PageVideoChoice {
  lank: string
  title: string
  duration: string
  durationSec?: number
  hasSubtitles: boolean
}

export type VideoLinkResolution =
  | ({ kind: 'transcript' } & VideoTranscriptResult)
  | {
      kind: 'choices'
      pageTitle: string
      pageUrl: string
      language: string
      videos: PageVideoChoice[]
    }

/**
 * Link pagina JW.org (news, biblioteca, articolo…) che può contenere
 * un video incorporato: non è un finder/open e non porta già un lank.
 */
export function isJwPageLink(rawInput: string): boolean {
  const raw = rawInput.trim()
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw)
    ? raw
    : /^(www\.jw\.org|wol\.jw\.org|jw\.org)([/?#]|$)/i.test(raw)
      ? `https://${raw}`
      : ''
  if (!candidate) return false
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    if (host !== 'www.jw.org' && host !== 'wol.jw.org' && host !== 'jw.org') {
      return false
    }
    const path = parsed.pathname.toLowerCase()
    if (path === '/finder' || path === '/open' || path === '/share') return false
    return path.length > 1
  } catch {
    return false
  }
}

/** Video incorporati in una pagina JW.org, trovati dal server dell'app. */
export async function fetchPageVideos(
  pageUrl: string,
  language = 'I',
): Promise<{ pageTitle: string; pageUrl: string; language: string; videos: PageVideoChoice[] }> {
  const res = await fetchAppApi(
    `/api/jw-media?page=1&language=${encodeURIComponent(language)}&url=${encodeURIComponent(pageUrl.trim())}`,
  )
  if (!res.ok) {
    throw new Error(
      await apiErrorMessage(
        res,
        res.status >= 500
          ? MSG_SERVIZIO
          : 'In questa pagina JW.org non ho trovato un video. Incolla il link diretto del video da jw.org o JW Library.',
      ),
    )
  }
  const data = (await res.json()) as {
    pageTitle?: string
    url?: string
    language?: string
    videos?: PageVideoChoice[]
  }
  const videos = (data.videos || []).filter((v) => v?.lank)
  if (!videos.length) {
    throw new Error(
      'In questa pagina JW.org non ho trovato un video. Incolla il link diretto del video da jw.org o JW Library.',
    )
  }
  return {
    pageTitle: data.pageTitle || '',
    pageUrl: data.url || pageUrl.trim(),
    language:
      data.language && /^[A-Za-z]{1,3}$/.test(data.language)
        ? data.language.toUpperCase()
        : language,
    videos,
  }
}

async function transcriptByLank(
  lank: string,
  lang: string,
): Promise<VideoTranscriptResult> {
  const media = await fetchMediaByLank(lank, lang)
  if (!media.subtitleUrl) {
    throw new Error(
      'Questo video non ha sottotitoli disponibili su jw.org. Scegline un altro (molti cantici non li hanno).',
    )
  }
  // I sottotitoli li scarica il server dell'app: dal telefono il fetch
  // diretto all'host JW dei sottotitoli veniva bloccato e sembrava
  // un problema di connessione.
  const vttRes = await fetchAppApi(
    `/api/jw-media?subtitles=1&language=${encodeURIComponent(lang)}&lank=${encodeURIComponent(lank)}`,
  )
  if (!vttRes.ok) {
    throw new Error(await apiErrorMessage(vttRes, MSG_SERVIZIO))
  }
  const vtt = await vttRes.text()
  const { cues, text } = parseVtt(vtt)
  if (!text) {
    throw new Error(
      'Questo video non ha sottotitoli disponibili su jw.org. Scegline un altro (molti cantici non li hanno).',
    )
  }
  return {
    media,
    vtt,
    transcript: text,
    cues,
    timedText: formatTranscriptWithTimestamps(cues),
  }
}

/**
 * Risolve un link video in trascrizione, oppure in una scelta chiara
 * se è una pagina JW.org con più video distinti: mai il primo in silenzio.
 */
export async function resolveVideoLink(
  lankOrUrl: string,
  language = 'I',
): Promise<VideoLinkResolution> {
  const raw = lankOrUrl.trim()
  const refs = extractJwRefs(raw)
  const lank = refs.lank || (isMediaLank(raw) ? raw : '')
  if (lank) {
    // Link finder condivisi (srcid=jwlshare/share): la lingua è nel link.
    const lang =
      refs.wtlocale && /^[A-Za-z]{1,3}$/.test(refs.wtlocale)
        ? refs.wtlocale.toUpperCase()
        : language
    return { kind: 'transcript', ...(await transcriptByLank(lank, lang)) }
  }
  if (isJwPageLink(raw)) {
    const page = await fetchPageVideos(raw, language)
    if (page.videos.length === 1) {
      return {
        kind: 'transcript',
        ...(await transcriptByLank(page.videos[0].lank, page.language)),
      }
    }
    return {
      kind: 'choices',
      pageTitle: page.pageTitle,
      pageUrl: page.pageUrl,
      language: page.language,
      videos: page.videos,
    }
  }
  if (refs.docid || refs.bible || refs.pub) {
    throw new Error(
      'Questo link non è di un video. Incolla il link di un video di jw.org, oppure il link di una pagina JW.org che contiene un video.',
    )
  }
  throw new Error(
    'Non riconosco questo link. Incolla il link di un video di jw.org, oppure il link di una pagina JW.org che contiene un video.',
  )
}

export async function fetchVideoTranscript(
  lankOrUrl: string,
  language = 'I',
): Promise<VideoTranscriptResult> {
  const resolved = await resolveVideoLink(lankOrUrl, language)
  if (resolved.kind === 'choices') {
    throw new Error(
      `In questa pagina JW.org ci sono ${resolved.videos.length} video: scegli quale trascrivere.`,
    )
  }
  return resolved
}

export const SUGGESTED_TOPICS = [
  'preghiera',
  'fede',
  'amore',
  'pazienza',
  'decisioni',
  'amicizia con Geova',
  'studio della Bibbia',
  'ministero',
  'famiglia',
  'perdono',
  'ansia',
  'speranza',
  'congregazione e territorio',
  'adunanze',
]
