import { uid } from './id'
import { cleanGuideItem, cleanSavedGuideLines, isGuideHeadingFragment } from './guideText'
import type { MinistryConversationCard } from '../types'

/**
 * Schede conversazione per il ministero (proposta 18).
 *
 * Ogni scheda ha parti semplici:
 * - punti principali da ricordare;
 * - domande frequenti che una persona potrebbe fare;
 * - versetti collegati, solo come riferimenti (es. «Matteo 6:9, 10»),
 *   con un link per cercarli e leggerli su jw.org;
 * - appunti per la visita, scritti da Andrea.
 *
 * Nessun testo è copiato da jw.org: gli esempi qui sotto sono spunti
 * originali, da modificare liberamente. Tutto resta sul dispositivo
 * (con sync e backup come il resto dei dati).
 */

export interface MinistryCardTemplate {
  id: string
  title: string
  questions: string
  verses: string
  visitNotes: string
}

/** Esempi pronti da copiare e modificare. Testi originali, brevi. */
export const MINISTRY_CARD_TEMPLATES: MinistryCardTemplate[] = [
  {
    id: 'sofferenza',
    title: 'Perché c’è tanta sofferenza?',
    questions:
      'Se Dio è buono, perché permette la sofferenza?\nDio si interessa di me?\nLe cose andranno mai meglio?',
    verses: 'Salmo 34:18\nApocalisse 21:4\nIsaia 41:10',
    visitNotes:
      'Prima ascoltare con calma.\nNon minimizzare il dolore della persona.\nSe è il momento giusto, leggere insieme una Scrittura.',
  },
  {
    id: 'morte',
    title: 'Cosa succede quando si muore?',
    questions:
      'I morti possono vederci?\nRivedrò mai le persone che ho perso?\nPerché la morte fa così paura?',
    verses: 'Ecclesiaste 9:5\nGiovanni 5:28, 29\nAtti 24:15',
    visitNotes:
      'Tono dolce, senza fretta.\nLasciare spazio alle emozioni.\nOffrire di tornare per parlarne ancora.',
  },
  {
    id: 'regno',
    title: 'Che cos’è il Regno di Dio?',
    questions:
      'Il Regno di Dio è in cielo o sulla terra?\nCosa cambierà per noi?\nQuando arriverà?',
    verses: 'Matteo 6:9, 10\nDaniele 2:44\nSalmo 37:29',
    visitNotes:
      'Partire dalla preghiera del Padre nostro, che molti conoscono.\nCollegare il Regno a una speranza concreta per la famiglia.',
  },
  {
    id: 'nome-di-dio',
    title: 'Dio ha un nome?',
    questions:
      'Perché nella Bibbia Dio ha un nome?\nÈ importante usarlo?\nGesù usava il nome di Dio?',
    verses: 'Salmo 83:18\nEsodo 3:15\nGiovanni 17:26',
    visitNotes:
      'Mostrare il nome direttamente nella Bibbia della persona, se ne ha una.\nSpiegare con semplicità, senza insistere.',
  },
  {
    id: 'preghiera',
    title: 'Dio ascolta le preghiere?',
    questions:
      'Come devo pregare?\nPerché a volte sembra che Dio non risponda?\nPosso pregare per le cose di ogni giorno?',
    verses: 'Matteo 6:9-13\n1 Giovanni 5:14\nSalmo 65:2',
    visitNotes:
      'Invitare la persona a raccontare come prega di solito.\nSottolineare che Dio è vicino, non lontano.',
  },
  {
    id: 'futuro',
    title: 'Che futuro ci aspetta?',
    questions:
      'La terra sarà mai un posto sicuro?\nCi sarà ancora la guerra?\nVale la pena sperare?',
    verses: 'Isaia 65:21-23\nSalmo 46:9\nApocalisse 21:3, 4',
    visitNotes:
      'Collegare la speranza a cose concrete: casa, salute, pace.\nChiedere cosa desidera di più la persona.',
  },
]

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : ''
}

function validIso(value: unknown, fallback: string): string {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) ? new Date(time).toISOString() : fallback
}

/**
 * Legge le schede salvate in modo difensivo: dati vecchi, mancanti o
 * strani non devono mai far cadere l'app.
 */
/**
 * Controlla un link jw.org incollato da Andrea (stesse regole del proxy):
 * solo https://www.jw.org e https://wol.jw.org; l'host nudo jw.org
 * diventa www.jw.org. Senza schema si accetta solo se inizia con uno di
 * quegli host esatti: «www.» qualsiasi o una stringa che contiene
 * «jw.org» altrove non bastano. Niente credenziali, porte strane, IP.
 */
export type JwLinkCheck =
  | { ok: true; url: string; docid?: string; lank?: string }
  | { ok: false; code: 'link-non-valido' | 'link-non-jw'; message: string }

export const JW_LINK_INVALID_MESSAGE =
  'Questo link non sembra valido. Incolla il link di un articolo o di un video da jw.org.'
export const JW_LINK_NOT_JW_MESSAGE =
  'Questo link non è di jw.org. Incolla un link che inizia con https://www.jw.org oppure https://wol.jw.org.'

export function validateJwLink(rawInput: string): JwLinkCheck {
  const raw = String(rawInput || '').trim()
  if (!raw || /\s/.test(raw)) {
    return { ok: false, code: 'link-non-valido', message: JW_LINK_INVALID_MESSAGE }
  }
  let candidate = raw
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    if (/^(www\.jw\.org|wol\.jw\.org|jw\.org)([/?#]|$)/i.test(raw)) {
      candidate = `https://${raw}`
    } else {
      const mentions = /jw\.org/i.test(raw)
      return {
        ok: false,
        code: mentions ? 'link-non-jw' : 'link-non-valido',
        message: mentions ? JW_LINK_NOT_JW_MESSAGE : JW_LINK_INVALID_MESSAGE,
      }
    }
  }
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return { ok: false, code: 'link-non-valido', message: JW_LINK_INVALID_MESSAGE }
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, code: 'link-non-valido', message: JW_LINK_INVALID_MESSAGE }
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, code: 'link-non-valido', message: JW_LINK_INVALID_MESSAGE }
  }
  parsed.port = ''
  const host = parsed.hostname.toLowerCase()
  if (host === 'jw.org') parsed.hostname = 'www.jw.org'
  else if (host !== 'www.jw.org' && host !== 'wol.jw.org') {
    return { ok: false, code: 'link-non-jw', message: JW_LINK_NOT_JW_MESSAGE }
  }
  const docidRaw = parsed.searchParams.get('docid') || ''
  const lankRaw = parsed.searchParams.get('lank') || parsed.searchParams.get('item') || ''
  return {
    ok: true,
    url: parsed.href,
    docid: /^\d{6,}$/.test(docidRaw) ? docidRaw : undefined,
    lank: /^[A-Za-z0-9._-]{3,200}$/.test(lankRaw) ? lankRaw : undefined,
  }
}

/** Lingua riconoscibile dal link: 'it', un'altra sigla, o null se non si sa. */
export function jwLinkLanguage(url: string): string | null {
  const check = validateJwLink(url)
  if (!check.ok) return null
  const parsed = new URL(check.url)
  const first = parsed.pathname.split('/').filter(Boolean)[0] || ''
  if (/^[a-z]{2}(-[a-z]{2})?$/i.test(first)) return first.toLowerCase().slice(0, 2)
  const wtlocale = (parsed.searchParams.get('wtlocale') || '').toUpperCase()
  if (wtlocale === 'I') return 'it'
  if (wtlocale === 'E') return 'en'
  if (/lp-i\b/i.test(parsed.pathname)) return 'it'
  if (/lp-e\b/i.test(parsed.pathname)) return 'en'
  return null
}

/** Link italiano dello stesso articolo, quando si conosce il suo codice. */
export function italianJwUrlFromDocid(docid?: string): string | undefined {
  if (!docid || !/^\d{6,}$/.test(docid)) return undefined
  return `https://www.jw.org/finder?wtlocale=I&docid=${encodeURIComponent(docid)}&srcid=share`
}

function cleanPoints(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .filter((line): line is string => typeof line === 'string')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n')
      .slice(0, 4000)
  }
  return cleanText(value, 4000)
}

function cleanSourceUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const check = validateJwLink(value.trim())
  return check.ok ? check.url : undefined
}

export function normalizeMinistryCards(raw: unknown): MinistryConversationCard[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, MinistryConversationCard>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const id = typeof e.id === 'string' ? e.id.trim() : ''
    if (!id) continue
    const now = new Date().toISOString()
    const createdAt = validIso(e.createdAt, now)
    const sourceTitle = cleanText(e.sourceTitle, 200).trim()
    const sourceSnippet = cleanText(e.sourceSnippet, 500).trim()
    const sourceDocid =
      typeof e.sourceDocid === 'string' && /^\d{6,}$/.test(e.sourceDocid.trim())
        ? e.sourceDocid.trim()
        : undefined
    const sourceLank =
      typeof e.sourceLank === 'string' && /^[A-Za-z0-9._-]{3,200}$/.test(e.sourceLank.trim())
        ? e.sourceLank.trim()
        : undefined
    const card: MinistryConversationCard = {
      id,
      title: cleanText(e.title, 200).trim() || 'Scheda senza titolo',
      points: cleanSavedGuideLines(cleanPoints(e.points).split('\n')).lines.join('\n'),
      questions: cleanSavedGuideLines(cleanText(e.questions, 4000).split('\n')).lines.join('\n'),
      verses: cleanSavedGuideLines(cleanText(e.verses, 2000).split('\n')).lines.join('\n'),
      visitNotes: cleanText(e.visitNotes, 6000),
      ...(sourceTitle ? { sourceTitle } : {}),
      ...(cleanSourceUrl(e.sourceUrl) ? { sourceUrl: cleanSourceUrl(e.sourceUrl) } : {}),
      ...(sourceSnippet ? { sourceSnippet } : {}),
      ...(sourceDocid ? { sourceDocid } : {}),
      ...(sourceLank ? { sourceLank } : {}),
      ...(e.preparedWithAi === true ? { preparedWithAi: true } : {}),
      createdAt,
      updatedAt: validIso(e.updatedAt, createdAt),
    }
    const prev = byId.get(id)
    if (!prev || card.updatedAt >= prev.updatedAt) byId.set(id, card)
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/** Una scheda vuota, pronta da scrivere. */
export function emptyMinistryCard(now = new Date()): MinistryConversationCard {
  const iso = now.toISOString()
  return {
    id: uid('mincard'),
    title: 'Nuova scheda',
    points: '',
    questions: '',
    verses: '',
    visitNotes: '',
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Copia modificabile di un esempio. L'esempio resta com'è. */
export function ministryCardFromTemplate(
  template: MinistryCardTemplate,
  now = new Date(),
): MinistryConversationCard {
  const iso = now.toISOString()
  return {
    id: uid('mincard'),
    title: template.title,
    points: '',
    questions: template.questions,
    verses: template.verses,
    visitNotes: template.visitNotes,
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Righe non vuote di un campo «una cosa per riga». */
export function cardLines(value: string): string[] {
  return String(value || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * Link per cercare un riferimento o un tema su jw.org.
 * Solo ricerca/apertura: nessun contenuto viene copiato nell'app.
 */
export function jwSearchUrl(query: string, language: 'I' | 'E' = 'I'): string {
  const q = String(query || '').trim()
  return `https://www.jw.org/finder?prefer=lang&wtlocale=${language}&q=${encodeURIComponent(q)}`
}

/** Materiale jw.org scelto (da link risolto o da ricerca) per creare una scheda. */
export interface MinistryCardSource {
  title: string
  url: string
  snippet?: string
  docid?: string
  lank?: string
}

/**
 * Scheda conversazione da un articolo/video jw.org, senza AI:
 * titolo, link sorgente e anteprima breve attribuita. Punti, domande e
 * Scritture restano vuoti da compilare a mano (o con AI, se c'è la chiave).
 * Nessun testo integrale dell'articolo viene copiato.
 */
export function ministryCardFromSource(
  source: MinistryCardSource,
  now = new Date(),
): MinistryConversationCard {
  const iso = now.toISOString()
  const title = source.title.trim().slice(0, 200) || 'Articolo jw.org'
  const check = validateJwLink(source.url)
  return {
    id: uid('mincard'),
    title,
    points: '',
    questions: '',
    verses: '',
    visitNotes: '',
    sourceTitle: title,
    ...(check.ok ? { sourceUrl: check.url } : {}),
    ...(source.snippet?.trim()
      ? { sourceSnippet: source.snippet.trim().slice(0, 280) }
      : {}),
    ...(source.docid && /^\d{6,}$/.test(source.docid)
      ? { sourceDocid: source.docid }
      : check.ok && check.docid
        ? { sourceDocid: check.docid }
        : {}),
    ...(source.lank && /^[A-Za-z0-9._-]{3,200}$/.test(source.lank)
      ? { sourceLank: source.lank }
      : check.ok && check.lank
        ? { sourceLank: check.lank }
        : {}),
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Vero se un risultato di ricerca è proprio l'articolo del link incollato. */
export function isSameJwArticle(
  candidate: { url?: string; docid?: string; wolUrl?: string },
  linkUrl: string,
  docid?: string,
): boolean {
  if (docid && candidate.docid && candidate.docid === docid) return true
  const norm = (value?: string) => {
    if (!value) return ''
    const check = validateJwLink(value)
    return (check.ok ? check.url : value).replace(/\/+$/, '').toLowerCase()
  }
  const target = norm(linkUrl)
  return Boolean(target) && (norm(candidate.url) === target || norm(candidate.wolUrl) === target)
}

export interface MinistryCardAiFields {
  points: string
  questions: string
  verses: string
}

/**
 * Legge la risposta AI nei tre campi separati della scheda.
 * Formato chiesto all'AI: intestazioni PUNTI / DOMANDE / SCRITTURE,
 * una cosa per riga. Righe vuote e segnaposto vengono scartati.
 */
export function parseMinistryCardAi(text: string): MinistryCardAiFields {
  const fields: Record<keyof MinistryCardAiFields, string[]> = {
    points: [],
    questions: [],
    verses: [],
  }
  const headings: Array<[keyof MinistryCardAiFields, RegExp]> = [
    ['points', /^punti( principali| da ricordare)?$/],
    ['questions', /^domande( frequenti| da fare| per conversare)?$/],
    ['verses', /^(scritture( utili| collegate)?|versetti( collegati| utili)?)$/],
  ]
  let current: keyof MinistryCardAiFields | null = null
  const push = (value: string, isBullet: boolean) => {
    if (!current) return
    const clean = cleanGuideItem(value)
    if (!clean || isGuideHeadingFragment(clean)) return
    if (/^(nessun[oa]?|n\/a|-)$/i.test(clean)) return
    const list = fields[current]
    const prev = list[list.length - 1]
    // Riga a capo senza marcatore: continuazione della voce precedente,
    // mai una voce separata che inizia a metà frase.
    if (prev && !isBullet && (!/[.!?…»"')]\s*$/.test(prev) || /^[a-zà-ÿ]/.test(clean))) {
      list[list.length - 1] = `${prev} ${clean}`
      return
    }
    list.push(clean)
  }
  for (const rawLine of String(text || '').split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const plain = cleanGuideItem(line.replace(/^#{1,6}\s+/, ''))
    const colonAt = plain.indexOf(':')
    const head = (colonAt >= 0 ? plain.slice(0, colonAt) : plain).toLowerCase().trim()
    const heading = headings.find(([, re]) => re.test(head))
    if (heading && (colonAt >= 0 || head === plain.toLowerCase())) {
      current = heading[0]
      if (colonAt >= 0) push(plain.slice(colonAt + 1), true)
      continue
    }
    if (!current) continue
    const bullet = line.match(/^(?:[-•*–—+]|\d+[.)])\s+(.*)$/)
    push(bullet ? bullet[1] : line, Boolean(bullet))
  }
  return {
    points: fields.points.slice(0, 8).join('\n').slice(0, 4000),
    questions: fields.questions.slice(0, 8).join('\n').slice(0, 4000),
    verses: fields.verses.slice(0, 8).join('\n').slice(0, 2000),
  }
}

export type JwFlowErrorCode =
  | 'offline'
  | 'jw-non-risponde'
  | 'nessun-risultato'
  | 'link-non-valido'
  | 'link-non-jw'
  | 'link-non-italiano'
  | 'articolo-diverso'

export const JW_FLOW_MESSAGES: Record<JwFlowErrorCode, string> = {
  offline:
    'Sei senza connessione. Le schede già salvate restano leggibili: riprova quando torna internet.',
  'jw-non-risponde':
    'jw.org non risponde in questo momento. Riprova tra poco.',
  'nessun-risultato':
    'Nessun risultato su jw.org. Prova con parole più semplici o un tema più preciso.',
  'link-non-valido': JW_LINK_INVALID_MESSAGE,
  'link-non-jw': JW_LINK_NOT_JW_MESSAGE,
  'link-non-italiano':
    'Questo link non è in italiano e non ho trovato la versione italiana dello stesso articolo.',
  'articolo-diverso':
    'Non ho trovato proprio questo articolo su jw.org.',
}

/** Errore dei flussi Ministero con codice stabile e messaggio semplice. */
export class MinistryFlowError extends Error {
  code: JwFlowErrorCode
  constructor(code: JwFlowErrorCode, message?: string) {
    super(message || JW_FLOW_MESSAGES[code])
    this.name = 'MinistryFlowError'
    this.code = code
  }
}

/**
 * Traduce un errore di rete/servizio in un messaggio semplice,
 * distinguendo offline da «jw.org non risponde».
 */
export function classifyJwError(
  error: unknown,
  online: boolean | undefined =
    typeof navigator !== 'undefined' ? navigator.onLine : undefined,
): { code: JwFlowErrorCode; message: string } {
  if (error instanceof MinistryFlowError) {
    return { code: error.code, message: error.message }
  }
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && code in JW_FLOW_MESSAGES) {
    const known = code as JwFlowErrorCode
    return { code: known, message: JW_FLOW_MESSAGES[known] }
  }
  if (online === false) return { code: 'offline', message: JW_FLOW_MESSAGES.offline }
  const message = error instanceof Error ? error.message : ''
  if (/failed to fetch|network|load failed|offline|internet/i.test(message)) {
    return { code: 'offline', message: JW_FLOW_MESSAGES.offline }
  }
  // Messaggi già semplici in italiano restano; il resto diventa generico.
  if (/jw\.org|connessione|riprova/i.test(message) && !/[A-Za-z]{3,}Error|HTTP|fetch/i.test(message)) {
    return { code: 'jw-non-risponde', message }
  }
  return { code: 'jw-non-risponde', message: JW_FLOW_MESSAGES['jw-non-risponde'] }
}

/**
 * Se la lettura del link fallisce, la ricerca può aiutare solo se trova
 * proprio lo stesso articolo. Un articolo diverso non viene mai usato in
 * silenzio: va chiesto ad Andrea, mostrando il titolo trovato.
 */
export function decideLinkSearchFallback<
  T extends { url?: string; docid?: string; wolUrl?: string },
>(
  hits: T[],
  linkUrl: string,
  docid?: string,
): { kind: 'same'; hit: T } | { kind: 'different'; hit: T } | { kind: 'none' } {
  const same = hits.find((hit) => isSameJwArticle(hit, linkUrl, docid))
  if (same) return { kind: 'same', hit: same }
  if (hits.length) return { kind: 'different', hit: hits[0] }
  return { kind: 'none' }
}
