/**
 * Date degli obiettivi (Pacchetto 8): giorno locale del dispositivo,
 * mai UTC — a mezzanotte e mezza «oggi» è già il nuovo giorno.
 * Le scadenze sono chiavi «YYYY-MM-DD» (come le salva il campo data).
 */

/** Chiave giorno locale «YYYY-MM-DD» di una data. */
export function localDateKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Chiave giorno spostata di n giorni (calcolo sul calendario, niente fusi). */
export function addDaysToKey(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

/**
 * «In scadenza»: già scaduto, oggi, oppure entro i prossimi 7 giorni.
 * Oltre la settimana non è ancora in scadenza.
 */
export function isDueSoon(
  dueDate: string | undefined,
  todayKey: string,
  windowDays = 7,
): boolean {
  if (!dueDate) return false
  return dueDate <= addDaysToKey(todayKey, windowDays)
}

/** Data italiana leggibile: «5 gennaio 2027». Chiave strana: torna com’è. */
export function formatItalianDate(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '')
  if (!match) return key || ''
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  if (!Number.isFinite(date.getTime())) return key
  return date.toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
