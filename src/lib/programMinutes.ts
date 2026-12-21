/**
 * Minuti del programma di studio: da 5 a 180, interi.
 * Mai correzioni in silenzio: vuoto o fuori limite danno un messaggio
 * semplice e il valore non viene salvato (prima 999 passava nonostante
 * max=180 e il vuoto tornava 25 senza dirlo).
 */

export const PROGRAM_MINUTES_MIN = 5
export const PROGRAM_MINUTES_MAX = 180

export type ProgramMinutesResult =
  | { ok: true; minutes: number }
  | { ok: false; message: string }

export function parseProgramMinutes(raw: string): ProgramMinutesResult {
  const text = raw.trim()
  if (!text) {
    return {
      ok: false,
      message: `Scrivi i minuti: un numero da ${PROGRAM_MINUTES_MIN} a ${PROGRAM_MINUTES_MAX}.`,
    }
  }
  const minutes = Number(text)
  if (!Number.isInteger(minutes) || minutes < PROGRAM_MINUTES_MIN || minutes > PROGRAM_MINUTES_MAX) {
    return {
      ok: false,
      message: `I minuti devono essere un numero intero da ${PROGRAM_MINUTES_MIN} a ${PROGRAM_MINUTES_MAX}: «${text}» non va bene e non l’ho salvato.`,
    }
  }
  return { ok: true, minutes }
}
