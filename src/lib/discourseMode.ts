/**
 * Discorso in 3 modi, uno alla volta (semplificazione Priorità 2):
 * Scrivi = blocchi e testo · Prova = timer e valutazione ·
 * Registra = registrazioni e trascrizione.
 * Il modo scelto resta ricordato su questo dispositivo.
 */

export type DiscourseMode = 'scrivi' | 'prova' | 'registra'

export const DISCOURSE_MODE_KEY = 'jw-discourse-mode'

export const DISCOURSE_MODES: Array<{
  id: DiscourseMode
  label: string
  hint: string
}> = [
  { id: 'scrivi', label: 'Scrivi', hint: 'Blocchi e testo del discorso.' },
  { id: 'prova', label: 'Prova', hint: 'Provalo a tempo e guarda come è andata.' },
  { id: 'registra', label: 'Registra', hint: 'Registrazioni e trascrizione.' },
]

/** Valore salvato sconosciuto o mancante → si riparte da Scrivi. */
export function normalizeDiscourseMode(value: unknown): DiscourseMode {
  return value === 'prova' || value === 'registra' ? value : 'scrivi'
}

export function loadDiscourseMode(): DiscourseMode {
  try {
    return normalizeDiscourseMode(localStorage.getItem(DISCOURSE_MODE_KEY))
  } catch {
    return 'scrivi'
  }
}

export function saveDiscourseMode(mode: DiscourseMode) {
  try {
    localStorage.setItem(DISCOURSE_MODE_KEY, mode)
  } catch {
    /* Il modo resta valido per questa apertura anche senza spazio locale. */
  }
}
