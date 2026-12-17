/**
 * Liste lunghe su iPhone (Pacchetto 8): si mostra una pagina alla volta
 * con «Mostra altri», invece di disegnare centinaia di schede insieme.
 * I dati restano tutti: cambia solo quante schede sono a schermo.
 */

/** Schede mostrate per pagina nelle liste lunghe. */
export const LIST_PAGE_SIZE = 20

export function pageOf<T>(
  items: T[],
  visibleCount: number,
): { visible: T[]; remaining: number } {
  const count = Math.max(0, Math.floor(visibleCount) || 0)
  return {
    visible: items.slice(0, count),
    remaining: Math.max(0, items.length - count),
  }
}

export type MonthGroup<T> = {
  /** Chiave mese «2026-12» (ora locale del dispositivo). */
  key: string
  /** Etichetta italiana, es. «dicembre 2026». */
  label: string
  items: T[]
}

/**
 * Raggruppa per mese (dal più recente) usando il giorno locale:
 * una sessione delle 00:30 resta nel suo mese, non scivola in UTC.
 */
export function groupByMonth<T>(
  items: T[],
  dateOf: (item: T) => string,
): MonthGroup<T>[] {
  const groups = new Map<string, MonthGroup<T>>()
  for (const item of items) {
    const date = new Date(dateOf(item))
    const valid = Number.isFinite(date.getTime())
    const key = valid
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      : 'senza-data'
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        label: valid
          ? date.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
          : 'Senza data',
        items: [],
      }
      groups.set(key, group)
    }
    group.items.push(item)
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key))
}
