/**
 * Pulizia deterministica dei testi guida (risposte AI e guide già salvate).
 * Toglie solo la formattazione markdown e i frammenti di intestazione:
 * nessuna parola viene riscritta e nessun appunto dell'utente viene cancellato.
 */

/** Toglie **grassetto**, __grassetto__, *corsivo*, `codice` e link markdown, tenendo le parole. */
export function stripGuideMarkdown(text: string): string {
  return String(text || '')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|jwlibrary:\/\/)[^)]+\)/gi, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(«"'])\*([^*\n]+)\*(?=$|[\s).,;:!?%»"'])/g, '$1$2')
    .replace(/(^|[\s(«"'])_([^_\n]+)_(?=$|[\s).,;:!?%»"'])/g, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
}

const HEADING_FRAGMENTS = new Set([
  'titolo',
  'riassunto',
  'riassunto breve',
  'sintesi',
  'in sintesi',
  'obiettivi',
  'obiettivo',
  'obiettivi di studio',
  'obiettivo di studio',
  'di studio',
  'riflessioni',
  'riflessione',
  'domande',
  'domande di studio',
  'domande di riflessione',
  'pratiche',
  'pratica',
  'applicazioni',
  'applicazioni pratiche',
  'azioni pratiche',
  'punti',
  'punti principali',
  'scritture',
  'scritture utili',
  'versetti',
])

function normalizedFragment(text: string): string {
  return stripGuideMarkdown(text)
    .toLowerCase()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-•*–—+\d.)\s]+/, '')
    .replace(/[:：.\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** True per residui di intestazione diventati voce («di studio», «Obiettivi:»…). */
export function isGuideHeadingFragment(text: string): boolean {
  return HEADING_FRAGMENTS.has(normalizedFragment(text))
}

/** Una voce guida pulita: niente markdown, spazi normalizzati. */
export function cleanGuideItem(text: string): string {
  return stripGuideMarkdown(text).replace(/\s+/g, ' ').trim()
}

function endsComplete(text: string): boolean {
  return /[.!?…»"')\]]\s*$/.test(text.trim())
}

function startsLowercase(text: string): boolean {
  return /^[a-zà-ÿ]/.test(text.trim())
}

/**
 * Pulisce un elenco già salvato: scarta i frammenti di intestazione,
 * toglie il markdown e riunisce le continuazioni evidenti (voce precedente
 * senza punteggiatura finale + voce successiva che inizia minuscola).
 * Restituisce anche gli indici originali confluiti in ogni voce, così le
 * liste parallele (es. obiettivi fatti) restano allineate.
 */
/**
 * Come cleanSavedGuideLines, ma le righe vuote restano al loro posto:
 * una riga vuota aggiunta a mano (es. «Aggiungi obiettivo» non ancora
 * scritto, o un obiettivo svuotato) non sparisce in silenzio al
 * salvataggio o alla riapertura. Per toglierla serve «Elimina».
 */
export function cleanSavedGuideLinesPreservingEmpty(lines: string[]): {
  lines: string[]
  sources: number[][]
} {
  const out: string[] = []
  const sources: number[][] = []
  let run: string[] = []
  let runStart = 0
  const flushRun = () => {
    if (!run.length) return
    const cleaned = cleanSavedGuideLines(run)
    cleaned.lines.forEach((line, i) => {
      out.push(line)
      sources.push(cleaned.sources[i].map((index) => runStart + index))
    })
    run = []
  }
  lines.forEach((raw, index) => {
    if (!String(raw || '').trim()) {
      flushRun()
      out.push('')
      sources.push([index])
      return
    }
    if (!run.length) runStart = index
    run.push(raw)
  })
  flushRun()
  return { lines: out, sources }
}

export function cleanSavedGuideLines(lines: string[]): { lines: string[]; sources: number[][] } {
  const out: string[] = []
  const sources: number[][] = []
  lines.forEach((raw, index) => {
    const item = cleanGuideItem(raw || '')
    if (!item || isGuideHeadingFragment(item)) return
    const prev = out[out.length - 1]
    if (prev && !endsComplete(prev) && startsLowercase(item)) {
      out[out.length - 1] = `${prev} ${item}`.replace(/\s+/g, ' ')
      sources[sources.length - 1].push(index)
      return
    }
    out.push(item)
    sources.push([index])
  })
  return { lines: out, sources }
}
