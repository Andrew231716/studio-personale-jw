/** Modalità globale dell'app (proposta 19): Semplice nasconde i pannelli
 * avanzati in ogni sezione, Completa li mostra tutti. Niente viene
 * rimosso: in Semplice le cose secondarie spariscono dalla vista e
 * tornano con un tocco in Impostazioni. Default: Semplice. */
export type DisplayMode = 'semplice' | 'completa'

export const DISPLAY_MODE_OPTIONS: Array<{
  id: DisplayMode
  label: string
  description: string
}> = [
  {
    id: 'semplice',
    label: 'Semplice',
    description: 'Vedi solo le cose principali. I pannelli avanzati sono nascosti.',
  },
  {
    id: 'completa',
    label: 'Completa',
    description: 'Vedi tutto: anche statistiche, esportazioni e opzioni avanzate.',
  },
]

/** Valori vecchi o sconosciuti (backup, sincronizzazione) → Semplice. */
export function normalizeDisplayMode(value: unknown): DisplayMode {
  return value === 'completa' ? 'completa' : 'semplice'
}

export function isSimpleMode(value: unknown): boolean {
  return normalizeDisplayMode(value) === 'semplice'
}
