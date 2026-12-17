/**
 * Stati della ricerca su jw.org (Pacchetto 5): prima di cercare non si
 * dice «nessun risultato»; sto cercando, offline, errore e nessun
 * risultato sono quattro cose diverse, dette in italiano semplice.
 */

export const JW_SEARCH_MODES = [
  {
    id: 'deep',
    label: 'Ricerca approfondita (per sezioni)',
    help: 'Cerca il tema in più modi e raggruppa i risultati per sezione. È la scelta consigliata.',
  },
  {
    id: 'all',
    label: 'Tutto il sito',
    help: 'Cerca le parole così come le hai scritte, in tutto jw.org.',
  },
  {
    id: 'publications',
    label: 'Pubblicazioni',
    help: 'Solo articoli e pubblicazioni, niente video.',
  },
  {
    id: 'videos',
    label: 'Video',
    help: 'Solo video di jw.org.',
  },
  {
    id: 'indexes',
    label: 'Indici / guida',
    help: 'Voci degli indici e della guida alle ricerche: utile per trovare dove un tema è trattato.',
  },
  {
    id: 'audio',
    label: 'Audio',
    help: 'Solo registrazioni audio.',
  },
  {
    id: 'bible',
    label: 'Bibbia',
    help: 'Solo scritture e versetti della Bibbia.',
  },
] as const

export type JwSearchMode = (typeof JW_SEARCH_MODES)[number]['id']

export function jwSearchModeHelp(mode: string): string {
  return JW_SEARCH_MODES.find((item) => item.id === mode)?.help || ''
}

export function jwSearchModeLabel(mode: string): string {
  return JW_SEARCH_MODES.find((item) => item.id === mode)?.label || mode
}

export type JwSearchStateKind =
  | 'prima'
  | 'cercando'
  | 'offline'
  | 'errore'
  | 'vuoto'
  | 'risultati'
  | 'da-rilanciare'

export function describeJwSearchState(input: {
  hasSearched: boolean
  loading: boolean
  error: string
  errorCode?: string
  totalCount: number
  query: string
  lastQuery: string
  mode: string
  searchedMode: string
}): { kind: JwSearchStateKind; message: string } {
  if (input.loading) {
    return { kind: 'cercando', message: 'Sto cercando su jw.org… Aspetta un momento.' }
  }
  if (!input.hasSearched) {
    return {
      kind: 'prima',
      message: 'Non hai ancora cercato: scrivi un tema o una scrittura, poi tocca «Cerca».',
    }
  }
  if (input.error) {
    return input.errorCode === 'offline'
      ? { kind: 'offline', message: input.error }
      : { kind: 'errore', message: input.error }
  }
  const queryChanged = input.query.trim() !== input.lastQuery.trim()
  const modeChanged = input.mode !== input.searchedMode
  if (queryChanged || modeChanged) {
    return {
      kind: 'da-rilanciare',
      message: `Questi sono i risultati per «${input.lastQuery}» (${jwSearchModeLabel(input.searchedMode)}). Hai cambiato ${modeChanged && !queryChanged ? 'tipo di ricerca' : 'parole'}: tocca «Cerca» per i nuovi risultati.`,
    }
  }
  if (input.totalCount === 0) {
    return {
      kind: 'vuoto',
      message: `Nessun risultato su jw.org per «${input.lastQuery}». Prova con parole più semplici o un tema più preciso.`,
    }
  }
  return {
    kind: 'risultati',
    message: `${input.totalCount} ${input.totalCount === 1 ? 'risultato' : 'risultati'} per «${input.lastQuery}».`,
  }
}
