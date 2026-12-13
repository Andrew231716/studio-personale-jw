/**
 * Snapshot in cache per useSyncExternalStore.
 *
 * React richiede che la funzione di lettura restituisca sempre lo stesso
 * oggetto finché i dati non cambiano: un oggetto nuovo a ogni chiamata
 * manda la pagina in loop («The result of getSnapshot should be cached»)
 * e fa scattare l'ErrorBoundary. Qui l'oggetto viene ricreato solo
 * quando almeno un campo cambia davvero.
 */
export function createSyncSnapshot<T extends Record<string, unknown>>(read: () => T) {
  let cached: T = read()
  return {
    /** Oggetto stabile: stessa identità finché nulla cambia. */
    get(): T {
      return cached
    },
    /** Da chiamare dopo ogni modifica dei campi: aggiorna solo se serve. */
    refresh(): T {
      const next = read()
      const changed = Object.keys(next).some((key) => !Object.is(next[key], cached[key]))
      if (changed) cached = next
      return cached
    },
  }
}
