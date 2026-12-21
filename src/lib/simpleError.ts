/**
 * Errori in italiano semplice (Pacchetto 5).
 *
 * I messaggi già scritti in italiano semplice restano come sono; quelli
 * tecnici (inglese, codici HTTP, nomi di eccezioni) diventano una frase
 * chiara con cosa fare. Mai mostrare `e.message` grezzo in pagina.
 */

const TECHNICAL =
  /\b(HTTP|fetch|network|TypeError|ReferenceError|SyntaxError|RangeError|AbortError|DOMException|QuotaExceeded|IndexedDB|undefined|null|NaN|stack|token|API|JSON|CORS|status code|failed|error|exception|timeout|offline:|lank|docid)\b/i

const ITALIAN_HINT =
  /\b(non|riprova|controlla|serve|impossibile|nessun|nessuna|connessione|rete|troppo|prima|quando|oppure|questo|questa|file|video|testo|salvat|scaric|apri|chiudi|scrivi|scegli|aggiungi|aspetta|momento|poco)\b/i

export function isSimpleItalianMessage(message: string): boolean {
  const text = message.trim()
  if (!text || text.length > 240) return false
  if (TECHNICAL.test(text)) return false
  // Frasi con molte parole inglesi non sono «italiano semplice».
  const english = text.match(/\b(the|and|with|from|this|that|please|try|again|unable|invalid|required|missing|unknown)\b/gi)
  if (english && english.length >= 2) return false
  return ITALIAN_HINT.test(text)
}

/**
 * Traduce un errore in una frase semplice. `fallback` dice cosa non è
 * riuscito, in italiano semplice (es. «Esportazione non riuscita.»).
 */
export function toSimpleError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message.trim() : ''
  if (!raw) return fallback
  if (/failed to fetch|network|load failed|internet|offline/i.test(raw)) {
    // «Failed to fetch» da solo non prova che manchi la rete: può essere
    // un blocco del browser o il servizio che non risponde (successo coi
    // sottotitoli video JW, 21 dicembre 2026). Parliamo di connessione
    // solo se il telefono dice davvero di essere senza rete.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'Connessione assente o debole. Controlla la rete e riprova.'
    }
    return 'Il servizio non risponde in questo momento. Riprova tra poco.'
  }
  if (/\b(429|quota|limite|rate limit|too many)\b/i.test(raw)) {
    return 'Il servizio è al limite in questo momento. Aspetta un po’ e riprova.'
  }
  if (/\bHTTP\s*5\d\d\b|\b50[0-9]\b/.test(raw)) {
    return 'Il servizio non risponde in questo momento. Riprova tra poco.'
  }
  if (isSimpleItalianMessage(raw)) return raw
  return fallback
}
