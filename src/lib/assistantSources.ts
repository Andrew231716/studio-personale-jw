import type { AiSource } from '../types'

export const NO_SOURCE_WARNING =
  'Attenzione: non ho trovato materiale su jw.org per questa domanda. ' +
  'Quello che segue è solo un aiuto per riflettere, non è un insegnamento. ' +
  'Verifica sempre su jw.org o in JW Library.'

const JW_HOSTS = ['jw.org', 'wol.jw.org', 'www.jw.org']

export function isJwUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && JW_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.jw.org'))
  } catch {
    return false
  }
}

/** Solo fonti jw.org verificabili, senza doppioni, al massimo 8. */
export function cleanSources(
  items: Array<{ title?: unknown; url?: unknown }> | null | undefined,
): AiSource[] {
  const seen = new Set<string>()
  const out: AiSource[] = []
  for (const item of Array.isArray(items) ? items : []) {
    const url = typeof item?.url === 'string' ? item.url.trim() : ''
    const title = typeof item?.title === 'string' ? item.title.trim() : ''
    if (!title || !isJwUrl(url) || seen.has(url)) continue
    seen.add(url)
    out.push({ title, url })
    if (out.length >= 8) break
  }
  return out
}

export function withSourceWarning(answer: string, sources: AiSource[]): string {
  const text = String(answer || '').trim()
  if (sources.length > 0) return text
  if (text.startsWith('Attenzione: non ho trovato materiale')) return text
  return `${NO_SOURCE_WARNING}\n\n${text}`
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Una fonte è «citata» solo se la risposta la nomina davvero: il suo
 * link compare nel testo, oppure il suo titolo (intero o nelle parole
 * significative) compare nella risposta. Le altre sono risultati di
 * ricerca consultati per preparare la risposta: vanno dichiarate come
 * tali, mai presentate come citate (Pacchetto 8). Nessuna fonte viene
 * inventata: entrano solo quelle già ripulite da cleanSources.
 */
export function isSourceCited(answer: string, source: AiSource): boolean {
  const text = String(answer || '')
  if (!text.trim()) return false
  if (source.url && text.includes(source.url)) return true
  // Link senza protocollo o con barra finale diversa.
  const bare = source.url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (bare && text.includes(bare)) return true
  const haystack = ` ${normalizeForMatch(text)} `
  const title = normalizeForMatch(source.title || '')
  if (title.length >= 12 && haystack.includes(` ${title} `)) return true
  // Titoli lunghi spesso citati in parte: servono almeno 3 parole
  // significative consecutive del titolo presenti nella risposta.
  const words = title.split(' ').filter((w) => w.length >= 4)
  for (let i = 0; i + 2 < words.length; i += 1) {
    if (haystack.includes(` ${words.slice(i, i + 3).join(' ')} `)) return true
  }
  return false
}

/** Marca ogni fonte come citata o solo consultata, senza aggiungerne. */
export function markCitedSources(answer: string, sources: AiSource[]): AiSource[] {
  return sources.map((source) => ({ ...source, cited: isSourceCited(answer, source) }))
}

/** Divide le fonti in citate nella risposta e consultate in ricerca. */
export function splitSources(sources: AiSource[] | null | undefined): {
  cited: AiSource[]
  consulted: AiSource[]
} {
  const list = Array.isArray(sources) ? sources : []
  return {
    cited: list.filter((s) => s.cited === true),
    // Le fonti salvate prima di questo pacchetto non hanno la marca:
    // onestamente sono «consultate», non citate.
    consulted: list.filter((s) => s.cited !== true),
  }
}
