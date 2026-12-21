/**
 * Dichiarazione semplice, mostrata PRIMA dell'invio, ogni volta che
 * testi personali di Andrea vengono inviati al servizio AI
 * configurato in Impostazioni. Mai invii silenziosi.
 */
export function AiSendNotice({ what }: { what: string }) {
  return (
    <p className="muted" style={{ margin: '0.45rem 0 0' }}>
      Prima di toccare: {what} viene inviato al servizio AI che hai configurato in
      Impostazioni, solo per preparare la risposta. Se non hai configurato nessuna
      chiave AI, resta tutto su questo telefono.
    </p>
  )
}

/**
 * Casella di consenso per la revisione AI prima dell'export.
 * Di partenza è spenta: senza spunta il file viene preparato solo sul
 * telefono e nessun testo viene inviato al servizio AI.
 */
export function ExportAiConsent({
  id,
  checked,
  onChange,
  what,
}: {
  id: string
  checked: boolean
  onChange: (value: boolean) => void
  /** Cosa contiene il file, in parole semplici (es. «il riepilogo»). */
  what: string
}) {
  return (
    <div className="field" style={{ marginTop: '0.75rem' }}>
      <label
        htmlFor={id}
        style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }}
        />
        <span>
          <strong>Revisiona il file con l’AI (facoltativo)</strong>
          <br />
          <span className="muted">
            Se spunti questa casella, prima di creare il file {what} viene inviato al
            servizio AI che hai configurato in Impostazioni, per sistemare grammatica e
            parole solo nel file. Senza spunta, il file viene preparato solo su questo
            telefono e nessun testo viene inviato. In entrambi i casi i tuoi dati
            nell’app restano come hai scritto.
          </span>
        </span>
      </label>
    </div>
  )
}

/**
 * Scelte di privacy per salvare un argomento o una decisione come
 * file (PDF/EPUB dal menu «Altro»): di partenza le parti private
 * restano fuori dal file e la revisione AI è spenta. Entrambe le
 * inclusioni richiedono una spunta esplicita di Andrea.
 */
export function ExportPrivacyOptions({
  idPrefix,
  what,
  privateWhat,
  includePrivate,
  onIncludePrivate,
  aiConsent,
  onAiConsent,
}: {
  idPrefix: string
  /** Es. «l’argomento» / «la decisione». */
  what: string
  /** Parti private in parole semplici. */
  privateWhat: string
  includePrivate: boolean
  onIncludePrivate: (value: boolean) => void
  aiConsent: boolean
  onAiConsent: (value: boolean) => void
}) {
  return (
    <details className="home-more" style={{ marginTop: '0.75rem' }}>
      <summary>Salva come file: cosa contiene (privacy)</summary>
      <div className="home-more-body">
        <p className="muted" style={{ margin: 0 }}>
          Salvando {what} come PDF o EPUB dal menu «Altro», nel file vanno titolo,
          obiettivi e contenuti di studio. <strong>Restano fuori dal file</strong>{' '}
          {privateWhat}, a meno che tu li includa qui sotto. Senza la spunta AI il file
          viene preparato solo su questo telefono.
        </p>
        <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          <label
            htmlFor={`${idPrefix}-include-private`}
            style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}
          >
            <input
              id={`${idPrefix}-include-private`}
              type="checkbox"
              checked={includePrivate}
              onChange={(e) => onIncludePrivate(e.target.checked)}
              style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }}
            />
            <span>
              <strong>Includi anche le parti private nel file</strong>
              <br />
              <span className="muted">
                Solo se lo vuoi tu: {privateWhat} entreranno nel file, che poi potresti
                condividere. Di partenza è spento.
              </span>
            </span>
          </label>
        </div>
        <ExportAiConsent
          id={`${idPrefix}-export-ai`}
          checked={aiConsent}
          onChange={onAiConsent}
          what={includePrivate ? `${what}, parti private incluse,` : `${what} senza le parti private`}
        />
      </div>
    </details>
  )
}
