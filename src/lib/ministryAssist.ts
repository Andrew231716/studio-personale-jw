import { askAi } from './ai'
import { decodeHtmlEntities } from './htmlText'
import { toSimpleError } from './simpleError'
import { fetchMediaByLank, searchJw, searchJwDeep } from './jwApi'
import { uid } from './id'
import { extractJwRefs, isMediaLank } from './jwLibrary'
import {
  MINISTRY_CORE_SOURCES,
  isMinistryCoreResult,
  ministryCoreBoost,
  ministryCoreSourcesPromptBlock,
  ministrySourceQueries,
} from './ministrySources'
import {
  MinistryFlowError,
  classifyJwError,
  decideLinkSearchFallback,
  italianJwUrlFromDocid,
  jwLinkLanguage,
  parseMinistryCardAi,
  validateJwLink,
  type MinistryCardAiFields,
} from './ministryCards'
import type {
  JwResult,
  MinistryAssistKind,
  MinistryAssistNote,
  MinistryConversationCard,
  StudyResource,
} from '../types'

export { MINISTRY_CORE_SOURCES } from './ministrySources'

/** Etichette corte, chiare in UI. */
export const MINISTRY_KIND_LABELS: Record<MinistryAssistKind, string> = {
  schema: 'Conversazione',
  presentazione: 'Presentazione breve',
  riassunto: 'Riassunto',
  spunto: 'Idee per iniziare',
  scritture: 'Scritture utili',
}

/** Una riga: cosa ottieni e quando usarlo. */
export const MINISTRY_KIND_HELP: Record<MinistryAssistKind, string> = {
  schema:
    'Traccia di predicazione (territorio): saluto, domanda, 2-3 punti, obiezione, invito.',
  presentazione:
    'Testo da dire in 2–4 minuti a una persona interessata (ritorno / studio). Non è un PowerPoint.',
  riassunto: 'In sintesi: cosa dice l’articolo/tema + una domanda e un invito a leggere insieme.',
  spunto: 'Aperture, domande e illustrazioni per iniziare una conversazione di predicazione.',
  scritture: 'Scritture pronte con perché usarli nella predicazione e come collegarli.',
}

/** Ordine mostrato in Ministero (dal più usato). */
export const MINISTRY_KIND_ORDER: MinistryAssistKind[] = [
  'schema',
  'presentazione',
  'riassunto',
  'spunto',
  'scritture',
]

export const MINISTRY_SUGGESTIONS = [
  'Regno di Dio',
  'speranza della risurrezione',
  'perché esiste la sofferenza',
  'chi è Geova',
  'nome di Dio',
  'fine di questo sistema',
  'famiglia',
  'preghiera',
  'cosa succede quando si muore',
  'paradiso terrestre',
  'chi sono i Testimoni di Geova',
  'come si svolge uno studio biblico',
]

/**
 * Vocabolario predicazione pubblica (stile jw.org), non linguaggio interno di congregazione.
 * @see https://www.jw.org — ministero / predicazione / territorio
 */
const PREACHING_VOCAB = `Contesto obbligatorio — PREDICAZIONE / MINISTERO:
- Parli a PERSONE DEL TERRITORIO (pubblico, case, strade, ritorni, studi biblici), NON a fratelli o sorelle.
- Usa vocaboli tipici di jw.org: predicazione, ministero, territorio, conversazione nel ministero, persona interessata, ritorno, studio biblico, pubblicazione, opuscolo, articolo, video, Buona notizia, Regno di Dio, Geova.
- Rivolgiti così: «la persona», «chi ascolta», «lei/lui» — MAI «fratello», «sorella», «carissimo», tono da adunanza.
- Obiettivo: condividere la Buona notizia e, se opportuno, invitare a leggere/guardare insieme un materiale jw.org.`

const READY_RULES = `Regole obbligatorie:
- Scrivi UNA scheda PRONTA DA USARE nella predicazione (italiano chiaro, frasi brevi).
- Formato “Tu dici: …” per le frasi da pronunciare; niente discorsi meta (“ecco uno schema”, “mi dispiace”, “non ho il contenuto”).
- Ancorati alle fonti ufficiali del contesto (Ama le persone / Ragioniamo / Traete beneficio / Applicati / Efficaci nel ministero / video Ministero).
- Usa SOLO i materiali jw.org del contesto; cita titoli reali; non inventare link.
- Niente citazioni bibliche lunghe: solo riferimento (TNM italiana) + 1 frase di senso.
- Massimo ~120-150 parole.
${PREACHING_VOCAB}`

function resultsToResources(results: JwResult[]): StudyResource[] {
  return results.slice(0, 6).map((r) => ({
    id: uid('res'),
    title: r.title,
    url: r.url,
    kind: r.kind,
    notes: [r.context, r.snippet].filter(Boolean).join(' — '),
    lank: r.lank,
    docid: r.docid,
    wolUrl: r.wolUrl,
  }))
}

function promptForKind(kind: MinistryAssistKind, topic: string): string {
  switch (kind) {
    case 'riassunto':
      return `${READY_RULES}

Prepara un RIASSUNTO per la predicazione sul tema/articolo “${topic}”.

Usa esattamente queste intestazioni:
## In una frase
## Punti da ricordare
(3-5 bullet)
## Scrittura chiave
## Domanda alla persona
## Invito
(cita un titolo jw.org del contesto da leggere/guardare insieme)`
    case 'schema':
      return `${READY_RULES}

Prepara una CONVERSAZIONE DI PREDICAZIONE sul tema “${topic}” (circa 2 minuti, territorio / persona del pubblico).

Usa esattamente queste intestazioni:
## Saluto
Tu dici: …
## Domanda di interesse
Tu dici: …
## Due punti (con scrittura)
1. … (Scrittura)
2. … (Scrittura)
## Se la persona obietta
Persona: …
Tu dici: …
## Chiusura / invito
Tu dici: … + invito a un materiale jw.org del contesto`
    case 'presentazione':
      return `${READY_RULES}

Prepara una PRESENTAZIONE BREVE di predicazione da dire a voce (2–4 minuti) a una persona interessata sul tema “${topic}”.
È un testo da seguire, non slide.

Usa esattamente queste intestazioni:
## Titolo
## Obiettivo (1 frase)
## Apertura
Tu dici: … (gancio + scrittura)
## Corpo
1. … — Scrittura: …
2. … — Scrittura: …
3. … — Scrittura: …
## Illustrazione semplice
## Domanda
Tu dici: …
## Invito
Tu dici: … (titolo jw.org reale del contesto)`
    case 'spunto':
      return `${READY_RULES}

Prepara IDEE PRONTE per iniziare una conversazione di predicazione su “${topic}”.

Usa esattamente queste intestazioni:
## Aperture (scegline una)
1. Tu dici: …
2. Tu dici: …
3. Tu dici: …
4. Tu dici: …
## Domande
1-4
## Illustrazioni rapide
1-3
## Scritture utili
(3, con 1 frase ciascuna + titolo jw.org collegato se c’è)`
    case 'scritture':
      return `${READY_RULES}

Prepara SCRITTURE UTILI per la predicazione sul tema “${topic}”.

Per 4-5 scritture, usa questo formato ripetuto:
### [Riferimento TNM]
Perché (nella predicazione): …
Tu puoi dire alla persona: …
Collegamento: [titolo jw.org del contesto, se c’è]`
  }
}

function sourceBlockFromResults(results: JwResult[]): string {
  return results
    .slice(0, 6)
    .map((r) => {
      const snip = r.snippet ? ` — ${r.snippet.slice(0, 80)}` : ''
      return `- ${r.title}${r.context ? ` (${r.context})` : ''}${snip}\n  URL: ${r.url}`
    })
    .join('\n')
}

function resultKey(r: JwResult): string {
  return `${r.docid || ''}|${r.lank || ''}|${r.url}`
}

function mergeUniqueResults(batches: JwResult[][]): JwResult[] {
  const map = new Map<string, JwResult>()
  for (const batch of batches) {
    for (const r of batch) {
      const key = resultKey(r)
      if (!map.has(key)) map.set(key, r)
    }
  }
  return Array.from(map.values())
}

function mergeRankedMinistryCoreResults(batches: JwResult[][]): JwResult[] {
  const map = new Map<string, JwResult>()
  for (const batch of batches) {
    for (const r of batch) {
      const key = resultKey(r)
      const prev = map.get(key)
      if (!prev || ministryCoreBoost(r) > ministryCoreBoost(prev)) {
        map.set(key, r)
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => ministryCoreBoost(b) - ministryCoreBoost(a))
}

function focusAsResult(
  focus: Pick<JwResult, 'title' | 'url' | 'snippet' | 'context' | 'lank' | 'docid' | 'kind' | 'section'>,
): JwResult {
  return {
    id: focus.docid || focus.lank || uid('focus'),
    title: focus.title,
    snippet: focus.snippet || '',
    kind: focus.kind || 'article',
    section: focus.section || (focus.kind === 'video' ? 'video' : 'articoli'),
    url: focus.url,
    lank: focus.lank,
    docid: focus.docid,
    context: focus.context,
  }
}

/**
 * Solo fonti ufficiali Ministero (Ragioniamo, LMD, Guida, video ministero…).
 * Usato per analisi / preparazione schede — non per la ricerca materiale libera.
 */
async function gatherMinistryCoreResults(params: {
  topic: string
  language: string
  focus?: Pick<JwResult, 'title' | 'url' | 'snippet' | 'context' | 'lank' | 'docid' | 'kind' | 'section'>
}): Promise<JwResult[]> {
  const { topic, language, focus } = params
  const batches: JwResult[][] = []

  if (focus?.url) batches.push([focusAsResult(focus)])

  const targeted = ministrySourceQueries(topic).slice(0, 6)
  const targetedHits = await Promise.all(
    targeted.map((q) =>
      searchJw(q, { language, filter: 'publications' }).catch(() => [] as JwResult[]),
    ),
  )
  batches.push(...targetedHits)

  const videoHits = await searchJw(`${topic} ministero`, {
    language,
    filter: 'videos',
  }).catch(() => [] as JwResult[])
  if (videoHits.length) batches.push(videoHits)

  const deep = await searchJwDeep(`${topic} ministero`, {
    language,
    filters: ['publications', 'videos'],
    maxQueries: 3,
    perSection: 5,
  }).catch(() => null)
  if (deep?.flat.length) batches.push(deep.flat)

  const focusKey = focus?.url ? resultKey(focusAsResult(focus)) : ''
  const ranked = mergeRankedMinistryCoreResults(batches).filter(
    (r) => (focusKey && resultKey(r) === focusKey) || isMinistryCoreResult(r),
  )
  return ranked.slice(0, 14)
}

/**
 * Ricerca materiale su tutto jw.org (pubblicazioni, video, indici, audio, Bibbia).
 * Non limita alle sole fonti ufficiali del Ministero.
 */
export async function searchMinistryArticles(params: {
  query: string
  language?: string
}): Promise<JwResult[]> {
  const language = params.language || 'I'
  const query = params.query.trim()
  if (!query) return []

  // Offline o jw.org giù deve dirlo: non deve sembrare «nessun risultato».
  // Se almeno una ricerca risponde, i suoi risultati valgono; se falliscono
  // tutte, l'errore sale e viene mostrato in parole semplici con Riprova.
  const attempts: Array<Promise<JwResult[]>> = [
    searchJwDeep(query, {
      language,
      filters: ['publications', 'videos', 'indexes', 'audio', 'bible'],
      maxQueries: 5,
      perSection: 8,
    }).then((deep) => deep.flat),
    searchJw(query, { language, filter: 'all' }),
    searchJw(query, { language, filter: 'publications' }),
    searchJw(query, { language, filter: 'videos' }),
  ]
  const settled = await Promise.allSettled(attempts)
  const batches = settled
    .filter((r): r is PromiseFulfilledResult<JwResult[]> => r.status === 'fulfilled')
    .map((r) => r.value)
  if (!batches.length) {
    const firstError = settled.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    )?.reason
    const classified = classifyJwError(firstError)
    throw new MinistryFlowError(classified.code, classified.message)
  }
  const merged = mergeUniqueResults(batches)
  // Ordine: punteggio tematico se presente, altrimenti come arrivano
  merged.sort((a, b) => (b.themeScore || 0) - (a.themeScore || 0))
  return merged.slice(0, 28)
}

const GENERIC_SLUGS = new Set([
  'finder',
  'open',
  'share',
  'index',
  'home',
  'it',
  'en',
  'es',
  'fr',
  'de',
  'biblioteca',
  'biblioteca-digitale',
  'library',
  'articoli',
  'articles',
  'video',
  'videos',
  'media',
])

function looksLikeUrl(s: string): boolean {
  return /^https?:\/\//i.test(s) || /jw\.org/i.test(s) || /^www\./i.test(s)
}

function humanizeUrlSlug(raw: string): string {
  try {
    const u = new URL(raw, 'https://www.jw.org')
    const parts = u.pathname.split('/').filter(Boolean)
    for (let i = parts.length - 1; i >= 0; i--) {
      const cleaned = decodeURIComponent(parts[i])
        .replace(/\.(html?|xhtml)$/i, '')
        .replace(/[-_+]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (cleaned.length < 4) continue
      if (GENERIC_SLUGS.has(cleaned.toLowerCase())) continue
      if (/^\d+$/.test(cleaned)) continue
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    }
  } catch {
    /* ignore */
  }
  return ''
}

/** Titolo sicuro per schede: mai URL grezzi o «Finder». */
export function ministryDisplayTitle(raw?: string | null, fallback = 'Materiale jw.org'): string {
  // Titoli jw.org con entità HTML («Romani&nbsp;9:2») si mostrano puliti.
  let t = decodeHtmlEntities(raw || '').trim()
  if (!t || looksLikeUrl(t)) return fallback
  if (/^(finder|open|share)$/i.test(t)) return fallback
  // Titoli vecchi: «Schema / conversazione: …» → etichetta attuale
  t = t
    .replace(/^Schema\s*\/\s*conversazione\s*:\s*/i, 'Conversazione: ')
    .replace(/^Schema presentazione\s*:\s*/i, 'Presentazione breve: ')
    .replace(/^Riassunto articolo\s*:\s*/i, 'Riassunto: ')
    .replace(/^Spunti per conversare\s*:\s*/i, 'Idee per iniziare: ')
    .replace(/^Scritture e spiegazioni\s*:\s*/i, 'Scritture utili: ')
  return t.slice(0, 140)
}

/** Riduce indirizzi da congregazione in schede di predicazione. */
function polishPreachingVoice(text: string): string {
  return text
    .replace(/\bCaro(?:\s+fratello|\s+sorella)\b/gi, 'Buongiorno')
    .replace(/\b(?:Fratello|Sorella)\s+[A-ZÀ-Ü][\wÀ-ÿ'-]*/g, 'la persona')
    .replace(/\bai fratelli e (?:alle )?sorelle\b/gi, 'alle persone del territorio')
    .replace(/\bfratelli e sorelle\b/gi, 'persone del territorio')
    .replace(/\b(?:il |un |questo )?fratello\b/gi, 'la persona')
    .replace(/\b(?:la |una |questa )?sorella\b/gi, 'la persona')
}

/** Materiale risolto da un link, con la lingua se riconoscibile. */
export type ResolvedMinistrySource = JwResult & { language?: string }

type ResolvePageOutcome =
  | { ok: true; source: ResolvedMinistrySource }
  | { ok: false; error: MinistryFlowError }

async function resolveViaPageApi(
  input: string,
  language: string,
  docid?: string,
): Promise<ResolvePageOutcome> {
  const params = new URLSearchParams({ language })
  if (docid) params.set('docid', docid)
  else params.set('url', input)
  let res: Response
  try {
    res = await fetch(`/api/jw-resolve?${params.toString()}`, {
      signal: AbortSignal.timeout(12_000),
    })
  } catch (error) {
    const classified = classifyJwError(error)
    return { ok: false, error: new MinistryFlowError(classified.code, classified.message) }
  }
  const data = (await res.json().catch(() => null)) as {
    title?: string
    snippet?: string
    url?: string
    docid?: string
    lank?: string
    language?: string
    kind?: string
    error?: string
    code?: string
  } | null
  if (!res.ok || !data?.title) {
    const code = data?.code
    if (code === 'link-non-valido' || code === 'link-non-jw') {
      return { ok: false, error: new MinistryFlowError(code, data?.error) }
    }
    if (code === 'titolo-non-trovato') {
      return {
        ok: false,
        error: new MinistryFlowError(
          'articolo-diverso',
          'Non ho trovato il titolo di questo articolo. Controlla il link e riprova.',
        ),
      }
    }
    return { ok: false, error: new MinistryFlowError('jw-non-risponde') }
  }
  const title = ministryDisplayTitle(data.title)
  if (!title || title === 'Materiale jw.org') {
    return {
      ok: false,
      error: new MinistryFlowError(
        'articolo-diverso',
        'Non ho trovato il titolo di questo articolo. Controlla il link e riprova.',
      ),
    }
  }
  const isVideo = data.kind === 'video'
  return {
    ok: true,
    source: {
      id: data.docid || docid || uid('link'),
      title,
      snippet: data.snippet || '',
      kind: isVideo ? 'video' : 'article',
      section: isVideo ? 'video' : 'articoli',
      url:
        data.url ||
        (docid
          ? `https://www.jw.org/finder?wtlocale=${encodeURIComponent(language)}&docid=${encodeURIComponent(docid)}&srcid=share`
          : input),
      docid: data.docid || docid,
      lank: data.lank,
      language: data.language,
    },
  }
}

export { decideLinkSearchFallback } from './ministryCards'

export type MinistryLinkOutcome =
  | { status: 'ok'; source: ResolvedMinistrySource; usedItalianVersion?: boolean }
  | { status: 'confirm-different'; candidate: ResolvedMinistrySource; originalUrl: string }
  | { status: 'confirm-non-italian'; source: ResolvedMinistrySource }

/**
 * Risolve un link jw.org per creare una scheda conversazione.
 * - Link non valido o non jw.org: errore semplice, nessuna chiamata.
 * - Link non italiano: prova la versione italiana dello stesso articolo
 *   (se si conosce il suo codice); se non riesce, chiede conferma.
 * - Lettura fallita ma ricerca con un altro articolo: chiede conferma
 *   mostrando il titolo trovato, mai sostituzione in silenzio.
 */
export async function resolveMinistryLinkForCard(
  raw: string,
  language = 'I',
): Promise<MinistryLinkOutcome> {
  const input = raw.trim()
  if (!input) {
    throw new MinistryFlowError(
      'link-non-valido',
      'Incolla il link di un articolo o di un video da jw.org.',
    )
  }

  // Codice video incollato da solo (senza link): accettato senza gergo.
  const refs = extractJwRefs(input)
  const lankCandidate = refs.lank || (isMediaLank(input) ? input.trim() : '')
  if (!/^https?:/i.test(input) && lankCandidate && isMediaLank(lankCandidate)) {
    try {
      const media = await fetchMediaByLank(lankCandidate, language)
      return {
        status: 'ok',
        source: {
          id: media.lank || lankCandidate,
          title: media.title || 'Video jw.org',
          snippet: media.description || '',
          kind: 'video',
          section: 'video',
          url: media.url,
          lank: media.lank || lankCandidate,
          duration: media.duration,
          image: media.image,
        },
      }
    } catch (error) {
      const classified = classifyJwError(error)
      throw new MinistryFlowError(classified.code, classified.message)
    }
  }

  const check = validateJwLink(input)
  if (!check.ok) throw new MinistryFlowError(check.code, check.message)
  const url = check.url
  const docid = check.docid || refs.docid

  const fromPage = await resolveViaPageApi(url, language, docid)
  if (fromPage.ok) {
    return withItalianVersion(fromPage.source, language)
  }
  if (fromPage.error.code === 'link-non-valido' || fromPage.error.code === 'link-non-jw') {
    throw fromPage.error
  }
  if (fromPage.error.code === 'offline') throw fromPage.error

  // La lettura diretta è fallita: cerca, ma usa solo lo stesso articolo.
  const titleHint = humanizeUrlSlug(url)
  const queries = [titleHint, docid || ''].filter(
    (q) => Boolean(q) && !/^(finder|open)$/i.test(q),
  )
  let hits: JwResult[] = []
  let searchError: unknown = null
  for (const q of queries.slice(0, 2)) {
    try {
      hits = await searchJw(q, { language, filter: 'publications' })
    } catch (error) {
      searchError = error
      hits = []
    }
    if (hits.length) break
  }
  const decision = decideLinkSearchFallback(hits, url, docid)
  if (decision.kind === 'same') {
    return withItalianVersion(
      {
        ...decision.hit,
        title: ministryDisplayTitle(decision.hit.title, titleHint || 'Articolo jw.org'),
        docid: decision.hit.docid || docid,
      },
      language,
    )
  }
  if (decision.kind === 'different') {
    return {
      status: 'confirm-different',
      candidate: decision.hit,
      originalUrl: url,
    }
  }
  if (searchError) {
    const classified = classifyJwError(searchError)
    if (classified.code === 'offline') {
      throw new MinistryFlowError('offline', classified.message)
    }
  }
  throw fromPage.error
}

/** Link non italiano: versione italiana se possibile, altrimenti conferma. */
async function withItalianVersion(
  source: ResolvedMinistrySource,
  language: string,
): Promise<MinistryLinkOutcome> {
  if (language !== 'I') return { status: 'ok', source }
  const sourceLanguage = source.language || jwLinkLanguage(source.url) || undefined
  if (!sourceLanguage || sourceLanguage === 'it') return { status: 'ok', source }
  const italianUrl = italianJwUrlFromDocid(source.docid)
  if (italianUrl) {
    const italian = await resolveViaPageApi(italianUrl, 'I', source.docid)
    if (italian.ok) {
      return { status: 'ok', source: italian.source, usedItalianVersion: true }
    }
  }
  return { status: 'confirm-non-italian', source }
}

/**
 * Risolve un link jw.org in un materiale usabile per le note visita.
 * Se servirebbe una conferma (articolo diverso o non italiano) si ferma
 * con un messaggio chiaro: mai un articolo sbagliato in silenzio.
 */
export async function resolveMinistryLink(
  raw: string,
  language = 'I',
): Promise<JwResult> {
  const outcome = await resolveMinistryLinkForCard(raw, language)
  if (outcome.status === 'ok') return outcome.source
  if (outcome.status === 'confirm-different') {
    throw new MinistryFlowError(
      'articolo-diverso',
      `Non ho trovato proprio questo articolo. Il più vicino su jw.org è «${outcome.candidate.title}»: crealo da Conversazioni, dove puoi confermarlo.`,
    )
  }
  throw new MinistryFlowError('link-non-italiano')
}

/**
 * Prepara punti, domande e Scritture di una scheda con l'AI, partendo
 * solo da titolo e anteprima breve: niente copia integrale dell'articolo.
 * I tre campi restano separati e modificabili; vanno verificati.
 */
export async function prepareMinistryCardWithAi(
  card: MinistryConversationCard,
): Promise<MinistryCardAiFields> {
  const title = card.sourceTitle || card.title
  const snippet = (card.sourceSnippet || '').slice(0, 280)
  let text: string
  try {
    text = await askAi({
      prompt: `Prepara una scheda conversazione per il ministero sull'articolo jw.org «${title}».
Usa esattamente queste tre intestazioni, una cosa per riga, in italiano semplice:
PUNTI
(2-3 punti brevi, con parole tue, senza copiare l'articolo)
DOMANDE
(2-3 domande gentili da fare alla persona)
SCRITTURE
(2-3 riferimenti biblici, uno per riga, solo il riferimento)
${PREACHING_VOCAB}`,
      context: `Articolo scelto: ${title}
Link: ${card.sourceUrl || ''}
${
        snippet ? `Anteprima da jw.org: ${snippet}
` : ''
      }Prepara i campi solo da titolo e anteprima: non inventare il contenuto dell'articolo e non copiarlo.`,
      allowedUrls: card.sourceUrl ? [card.sourceUrl] : [],
    })
  } catch (error) {
    const classified = classifyJwError(error)
    throw new MinistryFlowError(
      classified.code === 'offline' ? 'offline' : 'jw-non-risponde',
      classified.code === 'offline'
        ? classified.message
        : 'La preparazione con AI non è riuscita. La scheda resta salvata: riprova tra poco oppure scrivi i punti a mano.',
    )
  }
  const fields = parseMinistryCardAi(text)
  if (!fields.points && !fields.questions && !fields.verses) {
    throw new MinistryFlowError(
      'jw-non-risponde',
      'La preparazione con AI non ha dato un risultato chiaro. La scheda resta salvata: riprova oppure scrivi i punti a mano.',
    )
  }
  return fields
}

export async function buildMinistryAssist(params: {
  kind: MinistryAssistKind
  topic: string
  language?: string
  /** Se presente, centra il riassunto/schema su questo materiale */
  focus?: Pick<JwResult, 'title' | 'url' | 'snippet' | 'context' | 'lank' | 'docid' | 'kind' | 'section'>
}): Promise<MinistryAssistNote> {
  const language = params.language || 'I'
  const focusTitle = ministryDisplayTitle(params.focus?.title, '')
  const topicRaw = params.topic.trim()
  const topic = ministryDisplayTitle(
    looksLikeUrl(topicRaw) ? '' : topicRaw,
    focusTitle || 'Tema ministero',
  )

  // Analisi / preparazione: solo fonti ufficiali (+ eventuale materiale scelto come focus)
  const results = await gatherMinistryCoreResults({
    topic: focusTitle || topic,
    language,
    focus: params.focus
      ? {
          ...params.focus,
          title: focusTitle || params.focus.title,
        }
      : undefined,
  })

  const focusResource = params.focus?.url
    ? resultsToResources([focusAsResult({ ...params.focus, title: focusTitle || params.focus.title })])
    : []
  const resources = [
    ...focusResource,
    ...resultsToResources(results).filter(
      (r) => !focusResource.some((f) => f.url === r.url),
    ),
  ].slice(0, 6)
  const sourceBlock = sourceBlockFromResults(results)
  const labelTopic = focusTitle || topic

  let content = ''
  try {
    content = polishPreachingVoice(
      await askAi({
        prompt: promptForKind(params.kind, labelTopic),
        context: `Sezione: Ministero / predicazione (persone del territorio, non fratelli/sorelle).\nTema: ${labelTopic}\nTipo scheda: ${MINISTRY_KIND_LABELS[params.kind]}\n${
          params.focus
            ? `Materiale principale scelto dall’utente: ${focusTitle || params.focus.title}\nURL: ${params.focus.url}\n${
                params.focus.snippet
                  ? `Anteprima: ${params.focus.snippet.slice(0, 180)}\n`
                  : ''
              }`
            : ''
        }\n${ministryCoreSourcesPromptBlock()}

## Fonti per preparazione (solo ufficiali Ministero${params.focus ? ' + scelto' : ''})
${sourceBlock || 'Nessuna voce ufficiale: usa metodo Ragioniamo / Ama le persone / Efficaci nel ministero senza inventare titoli.'}

${PREACHING_VOCAB}
Rispondi breve.`,
        allowedUrls: resources.map((r) => r.url),
      }),
    )
  } catch (error) {
    content = [
      `Bozza locale. ${toSimpleError(error, 'Motore AI non disponibile in questo momento.')}`,
      "",
      `Tema: ${labelTopic}`,
      '',
      'Consulta su jw.org / JW Library:',
      ...MINISTRY_CORE_SOURCES.map((s) => `- ${s.title}`),
      '',
      'Prepara: 1 scrittura, 1 punto principale, 1 domanda gentile, 1 invito a leggere insieme.',
    ].join('\n')
  }

  return {
    id: uid('min'),
    title: `${MINISTRY_KIND_LABELS[params.kind]}: ${labelTopic}`.slice(0, 120),
    kind: params.kind,
    topic: labelTopic,
    content,
    resources,
    sourceTitle: focusTitle || undefined,
    sourceUrl: params.focus?.url,
    createdAt: new Date().toISOString(),
  }
}
