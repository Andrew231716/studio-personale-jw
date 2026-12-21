/**
 * Controlli onesti per PDF → EPUB (Pacchetto 7).
 *
 * - Niente EPUB vuoto con messaggio di successo: se nel PDF non c'è
 *   testo da prendere (scansione solo immagini), si blocca con una
 *   spiegazione semplice e nessun file viene creato.
 * - Primo uso senza rete: lo strumento PDF si prepara con la prima
 *   apertura con connessione (poi è precaricato e funziona offline);
 *   il messaggio deve dirlo, non «Connessione assente o debole» per
 *   un file che è già sul telefono.
 */

export const EMPTY_PDF_MESSAGE =
  'Non ho creato l’EPUB: in questo PDF non c’è testo da prendere. ' +
  'Probabilmente è una scansione solo immagini: prima serve riconoscere ' +
  'il testo nelle immagini con un’altra app, poi riprova qui.'

/** True se il testo estratto è troppo poco per un libro leggibile. */
export function isExtractEmpty(fullText: string): boolean {
  const meaningful = fullText.replace(/[^\p{L}\p{N}]/gu, '')
  return meaningful.length < 10
}

/** Blocca la creazione dell'EPUB quando non c'è testo: nessun file vuoto. */
export function assertExtractHasText(fullText: string): void {
  if (isExtractEmpty(fullText)) throw new Error(EMPTY_PDF_MESSAGE)
}

export const PDF_TOOL_OFFLINE_MESSAGE =
  'Per preparare lo strumento PDF serve una prima apertura con connessione. ' +
  'Apri questa sezione una volta con la rete: poi la conversione funziona ' +
  'anche senza rete, perché il file resta sul telefono.'

/** Errore di caricamento di un pezzo dell'app (chunk/worker non in cache). */
export function isToolLoadError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error || '')
  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk|chunkloaderror|dynamically imported|module script/i.test(
    raw,
  )
}

/**
 * Messaggio giusto quando lo strumento PDF non si carica: se manca la
 * rete è la prima preparazione da fare, non un guasto del file locale.
 * Restituisce null quando l'errore non riguarda il caricamento.
 */
export function pdfToolErrorMessage(
  error: unknown,
  online: boolean,
): string | null {
  if (!isToolLoadError(error)) return null
  if (!online) return PDF_TOOL_OFFLINE_MESSAGE
  return 'Lo strumento PDF non si è preparato questa volta. Riprova tra poco, con la connessione attiva.'
}
