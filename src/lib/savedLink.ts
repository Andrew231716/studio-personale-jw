/**
 * Link salvati in «Da leggere» (Pacchetto 7).
 *
 * Un link non-JW deve dirlo: niente pulsanti «jw.org» / «JW Library»
 * che portano a un sito esterno. Qui stanno le regole pure: capire se
 * un link è JW, ricavare un titolo da un link incollato a mano,
 * riconoscere i duplicati e cercare anche nelle note.
 */
import { extractJwRefs } from './jwLibrary'
import type { ContentKind, SavedResource, StudyResource } from '../types'
import { uid } from './id'

/** True solo per jw.org (e sottodomini) o lo schema di JW Library. */
export function isJwUrl(url?: string | null): boolean {
  if (!url) return false
  const raw = url.trim()
  if (/^jwlibrary:/i.test(raw)) return true
  try {
    const host = new URL(raw).hostname.toLowerCase()
    return host === 'jw.org' || host.endsWith('.jw.org')
  } catch {
    return false
  }
}

/** Dominio leggibile di un link esterno (senza «www.»). */
export function linkHost(url?: string | null): string {
  if (!url) return ''
  try {
    return new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * Etichetta onesta del pulsante che apre un link:
 * «jw.org» solo per link JW veri, altrimenti «Apri il sito (dominio)».
 */
export function openLinkLabel(url?: string | null, compact = false): string {
  if (isJwUrl(url)) return compact ? 'jw.org' : 'Apri su jw.org'
  const host = linkHost(url)
  return host ? `Apri il sito (${host})` : 'Apri il sito'
}

/** Chiave per riconoscere lo stesso link anche con parametri di tracciamento. */
export function normalizedLinkKey(url: string): string {
  try {
    const parsed = new URL(url.trim())
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^utm_/i.test(key) || key === 'fbclid' || key === 'gclid') {
        parsed.searchParams.delete(key)
      }
    }
    parsed.hash = ''
    const path = parsed.pathname.replace(/\/+$/, '') || '/'
    const query = parsed.searchParams.toString()
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${path}${query ? `?${query}` : ''}`
  } catch {
    return url.trim().toLowerCase()
  }
}

function titleFromUrl(parsed: URL): string {
  const segments = parsed.pathname.split('/').filter(Boolean)
  const last = segments[segments.length - 1] || ''
  const cleaned = decodeURIComponent(last)
    .replace(/\.(html?|php|aspx)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Slug numerici o troppo corti non sono un titolo: meglio il dominio.
  if (cleaned.length >= 4 && /[a-zà-ÿ]/i.test(cleaned)) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  }
  return linkHost(parsed.href) || 'Link salvato'
}

function kindFromUrl(parsed: URL): ContentKind {
  const host = parsed.hostname.toLowerCase()
  if (parsed.searchParams.get('bible')) return 'bible'
  if (/youtube\.|youtu\.be|vimeo\./.test(host) || /\/video/i.test(parsed.pathname)) {
    return 'video'
  }
  if (/\.(mp3|m4a|ogg)$/i.test(parsed.pathname) || /\/audio/i.test(parsed.pathname)) {
    return 'audio'
  }
  return 'article'
}

export type PastedLinkResult =
  | { ok: true; resource: StudyResource }
  | { ok: false; message: string }

/**
 * Trasforma un link incollato a mano in un materiale salvabile.
 * Accetta link JW e non-JW; il titolo scritto dall'utente vince,
 * altrimenti si ricava dal link. Errori in italiano semplice.
 */
export function parsePastedLink(
  rawLink: string,
  rawTitle = '',
  rawNote = '',
): PastedLinkResult {
  const link = rawLink.trim()
  if (!link) {
    return { ok: false, message: 'Incolla prima il link da salvare.' }
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`
  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return {
      ok: false,
      message: 'Questo non sembra un link valido. Controlla di averlo copiato tutto e riprova.',
    }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      message: 'Si possono salvare solo link che iniziano con http:// o https://.',
    }
  }
  if (!parsed.hostname.includes('.')) {
    return {
      ok: false,
      message: 'Questo non sembra un link valido. Controlla di averlo copiato tutto e riprova.',
    }
  }
  const url = parsed.href
  const refs = isJwUrl(url) ? extractJwRefs(url) : {}
  return {
    ok: true,
    resource: {
      id: uid('saved'),
      title: rawTitle.trim() || titleFromUrl(parsed),
      url,
      kind: kindFromUrl(parsed),
      notes: rawNote.trim() || undefined,
      lank: refs.lank,
      docid: refs.docid,
      bible: refs.bible,
      pub: refs.pub,
    },
  }
}

/** Il materiale già salvato con lo stesso link, se c'è. */
export function findSavedDuplicate(
  saved: SavedResource[],
  candidate: Pick<StudyResource, 'url' | 'lank' | 'docid'>,
): SavedResource | undefined {
  const key = normalizedLinkKey(candidate.url)
  return saved.find(
    (item) =>
      normalizedLinkKey(item.url) === key ||
      (candidate.docid && item.docid === candidate.docid) ||
      (candidate.lank && item.lank === candidate.lank),
  )
}

/** Ricerca in «Da leggere»: titolo, nota/descrizione, ricerca di origine e sito. */
export function savedResourceMatches(
  resource: SavedResource,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLocaleLowerCase('it')
  if (!query) return true
  const haystack = [
    resource.title,
    resource.notes || '',
    resource.sourceQuery || '',
    linkHost(resource.url),
  ]
    .join(' ')
    .toLocaleLowerCase('it')
  return query.split(/\s+/).every((word) => haystack.includes(word))
}
