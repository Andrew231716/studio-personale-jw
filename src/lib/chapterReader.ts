/**
 * Lettore dei capitoli preparati senza rete (Pacchetto 7, Letture).
 *
 * I capitoli preparati con «Prepara per leggere senza rete» stanno in
 * IndexedDB come HTML JW: qui si trasformano in Scritture numerate da
 * leggere dentro la sezione, senza aprire JW Library o il sito.
 */

/** Da codice bible= (libro+capitolo+Scrittura) a libro e capitolo. */
export function chapterRefFromBibleCode(
  code?: string | null,
): { book: number; chapter: number } | null {
  if (!code || !/^\d{7,8}$/.test(code.trim())) return null
  const digits = code.trim()
  const book = Number(digits.slice(0, -6))
  const chapter = Number(digits.slice(-6, -3))
  if (!book || !chapter) return null
  return { book, chapter }
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[+*†‡]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface ChapterVerse {
  verse: number
  text: string
}

/**
 * Scritture numerate dall'HTML del capitolo JW salvato sul telefono.
 * L'HTML marca ogni Scrittura con id="v<libro>-<capitolo>-<numero>".
 */
export function versesFromChapterHtml(
  html: string,
  book: number,
  chapter: number,
): ChapterVerse[] {
  const byVerse = new Map<number, string[]>()
  const re = new RegExp(
    `<span[^>]*id="v${book}-${chapter}-(\\d+)(?:-\\d+)?"[^>]*>([\\s\\S]*?)</span>`,
    'gi',
  )
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) {
    const verse = Number(match[1])
    const text = stripHtml(match[2]).replace(/^\d+\s*/, '').trim()
    if (!verse || !text) continue
    const parts = byVerse.get(verse) || []
    if (!parts.includes(text)) parts.push(text)
    byVerse.set(verse, parts)
  }
  return [...byVerse.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([verse, parts]) => ({ verse, text: parts.join(' ') }))
}

/**
 * Messaggio gentile quando l'approfondimento non arriva: il percorso
 * è già salvato e si può leggere; niente errori tecnici sopra di esso.
 */
export function gentleEnrichmentMessage(offline = false): string {
  return offline
    ? 'Il percorso è salvato e puoi già leggerlo. L’approfondimento arriverà quando torna la connessione: riprova allora, se vuoi.'
    : 'Il percorso è salvato e puoi già leggerlo. L’approfondimento non è arrivato questa volta: riprova quando vuoi, senza fretta.'
}

/**
 * Capitolo da cui riprendere: quello dove eri rimasto (anche in
 * rilettura), non sempre il primo non letto.
 */
export function resumeChapterIndex(
  savedIndex: number | undefined,
  firstUnread: number,
  total: number,
): number {
  if (total <= 0) return 0
  if (
    typeof savedIndex === 'number' &&
    Number.isFinite(savedIndex) &&
    savedIndex >= 0 &&
    savedIndex < total
  ) {
    return Math.floor(savedIndex)
  }
  if (firstUnread === -1) return total - 1
  return Math.min(Math.max(firstUnread, 0), total - 1)
}
