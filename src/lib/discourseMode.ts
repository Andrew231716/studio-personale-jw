import type { DiscourseKind } from '../types'

/**
 * Discorso in modi, uno alla volta, ricordati per sezione su questo
 * dispositivo:
 * - I miei discorsi: Scrivi = blocchi e testo · Prova = timer e
 *   valutazione · Registra = dettatura, registrazioni e trascrizione.
 * - Discorsi ascoltati: Appunti = i miei appunti liberi · Registra =
 *   solo audio e trascrizione, senza dettare negli appunti.
 * «Appunti» è lo stesso modo interno di «Scrivi»: cambia solo il nome.
 */

export type DiscourseMode = 'scrivi' | 'prova' | 'registra'

export const DISCOURSE_MODE_KEY = 'jw-discourse-mode'
export const DISCOURSE_MODE_ASCOLTATO_KEY = 'jw-discourse-mode-ascoltato'

export interface DiscourseModeOption {
  id: DiscourseMode
  label: string
  hint: string
}

export const DISCOURSE_MODES: DiscourseModeOption[] = [
  { id: 'scrivi', label: 'Scrivi', hint: 'Blocchi e testo del discorso.' },
  { id: 'prova', label: 'Prova', hint: 'Provalo a tempo e guarda come è andata.' },
  { id: 'registra', label: 'Registra', hint: 'Registrazioni e trascrizione.' },
]

export const DISCOURSE_MODES_ASCOLTATO: DiscourseModeOption[] = [
  { id: 'scrivi', label: 'Appunti', hint: 'I tuoi appunti sul discorso ascoltato.' },
  {
    id: 'registra',
    label: 'Registra',
    hint: 'Solo audio e trascrizione: la registrazione non scrive negli appunti.',
  },
]

export function discourseModesFor(kind: DiscourseKind): DiscourseModeOption[] {
  return kind === 'ascoltato' ? DISCOURSE_MODES_ASCOLTATO : DISCOURSE_MODES
}

/** Valore salvato sconosciuto o mancante → si riparte da Scrivi/Appunti. */
export function normalizeDiscourseMode(
  value: unknown,
  kind: DiscourseKind = 'mio',
): DiscourseMode {
  if (value === 'registra') return 'registra'
  if (value === 'prova' && kind === 'mio') return 'prova'
  return 'scrivi'
}

function modeKey(kind: DiscourseKind): string {
  return kind === 'ascoltato' ? DISCOURSE_MODE_ASCOLTATO_KEY : DISCOURSE_MODE_KEY
}

export function loadDiscourseModeFor(kind: DiscourseKind): DiscourseMode {
  try {
    return normalizeDiscourseMode(localStorage.getItem(modeKey(kind)), kind)
  } catch {
    return 'scrivi'
  }
}

export function saveDiscourseModeFor(kind: DiscourseKind, mode: DiscourseMode) {
  try {
    localStorage.setItem(modeKey(kind), normalizeDiscourseMode(mode, kind))
  } catch {
    /* Il modo resta valido per questa apertura anche senza spazio locale. */
  }
}

export function loadDiscourseMode(): DiscourseMode {
  return loadDiscourseModeFor('mio')
}

export function saveDiscourseMode(mode: DiscourseMode) {
  saveDiscourseModeFor('mio', mode)
}
