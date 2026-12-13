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
