/**
 * Testo leggibile da titoli/anteprime jw.org: le entità HTML
 * («Romani&nbsp;9:2», «Fede &amp; speranza») vanno mostrate decodificate,
 * mai come codice. Funziona anche fuori dal browser (test, server).
 */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  agrave: 'à',
  egrave: 'è',
  eacute: 'é',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
  Agrave: 'À',
  Egrave: 'È',
  Eacute: 'É',
  Igrave: 'Ì',
  Ograve: 'Ò',
  Ugrave: 'Ù',
  copy: '©',
  reg: '®',
  deg: '°',
  middot: '·',
  bull: '•',
}

function decodeOnce(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' '
    })
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' '
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) =>
      name in NAMED_ENTITIES ? NAMED_ENTITIES[name] : match,
    )
}

/**
 * Decodifica le entità HTML, anche se codificate due volte
 * («&amp;nbsp;» → spazio). Lo spazio unificatore diventa spazio normale,
 * così i titoli si leggono e si cercano come testo comune.
 */
export function decodeHtmlEntities(value?: string | null): string {
  let text = String(value ?? '')
  for (let i = 0; i < 3; i++) {
    const next = decodeOnce(text)
    if (next === text) break
    text = next
  }
  return text.replace(/\u00a0/g, ' ')
}

/** Toglie i tag HTML e decodifica le entità: testo pulito da mostrare. */
export function stripHtmlText(value?: string | null): string {
  return decodeHtmlEntities(String(value ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}
