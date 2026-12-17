/**
 * Stato di elaborazione ed errori in pagina (Pacchetto 5): ogni tocco
 * che avvia un lavoro mostra «Sto preparando…» dove si trova Andrea,
 * e ogni errore è in italiano semplice con «Riprova».
 */

export function BusyStatus({ message }: { message: string }) {
  if (!message) return null
  return (
    <p className="muted work-status" role="status" aria-live="polite" style={{ margin: '0.5rem 0 0' }}>
      {message}
    </p>
  )
}

export function ErrorRetry({
  message,
  onRetry,
  retryLabel = 'Riprova',
  busy = false,
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
  busy?: boolean
}) {
  if (!message) return null
  return (
    <div className="stack work-error" style={{ gap: '0.5rem', marginTop: '0.5rem' }}>
      <p className="error-text" role="alert" style={{ margin: 0 }}>
        {message}
      </p>
      {onRetry && (
        <div>
          <button
            className="btn secondary small"
            type="button"
            disabled={busy}
            onClick={onRetry}
          >
            {busy ? 'Sto preparando…' : retryLabel}
          </button>
        </div>
      )}
    </div>
  )
}

/** Dichiarazione di salvataggio automatico, dove non serve un «Salva». */
export function SavedNote({ text = 'Salvato automaticamente mentre scrivi.' }: { text?: string }) {
  return (
    <p className="muted saved-note" role="status" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
      ✓ {text}
    </p>
  )
}
