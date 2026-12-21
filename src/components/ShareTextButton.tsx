import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { shareTextWithFallback } from '../lib/ministryCardText'

/**
 * Pulsante «Condividi»: share sheet del dispositivo; se manca, ripiego
 * dichiarato su copia negli appunti o file di testo scaricato. L'esito
 * si legge sempre accanto al pulsante, in italiano semplice.
 */
export function ShareTextButton({
  label,
  text,
  title,
  filename,
  className = 'btn secondary',
}: {
  label: string
  text: string | (() => string)
  title?: string
  filename?: string
  className?: string
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleShare() {
    const value = typeof text === 'function' ? text() : text
    if (!value.trim() || busy) return
    setBusy(true)
    try {
      const outcome = await shareTextWithFallback(value, { title, filename })
      setMessage(outcome.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="copy-text">
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() => void handleShare()}
      >
        <Share2 size={16} /> {busy ? 'Sto condividendo…' : label}
      </button>
      <span className="copy-text-live" role="status" aria-live="polite">
        {message}
      </span>
      {message && (
        <small className="muted copy-text-reason">{message}</small>
      )}
    </span>
  )
}
