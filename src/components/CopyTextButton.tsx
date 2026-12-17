import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { copyTextWithFallback, shareText } from '../lib/discourseCopy'

/**
 * Pulsante «Copia …» con conferma «Copiato ✓» per circa 2 secondi.
 * Se la copia automatica viene negata o non c'è (iPhone/Safari),
 * apre un pannello col testo già selezionato: «Tieni premuto e tocca
 * Copia», più «Condividi» se lo share sheet è disponibile.
 * Mai un errore tecnico.
 */
export function CopyTextButton({
  label,
  text,
  disabled = false,
  disabledReason,
  className = 'btn secondary small',
}: {
  label: string
  /** Testo da copiare, oppure una funzione che lo prepara al tocco. */
  text: string | (() => string)
  disabled?: boolean
  /** Motivo semplice mostrato accanto al pulsante disabilitato. */
  disabledReason?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const [fallback, setFallback] = useState<{ text: string; canShare: boolean } | null>(
    null,
  )
  const [shared, setShared] = useState(false)
  const fallbackRef = useRef<HTMLTextAreaElement | null>(null)
  const copiedTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!fallback) return
    const area = fallbackRef.current
    if (area) {
      area.focus()
      area.select()
      try {
        area.setSelectionRange(0, area.value.length)
      } catch {
        /* La selezione a mano resta possibile comunque. */
      }
    }
  }, [fallback])

  useEffect(
    () => () => {
      if (copiedTimer.current != null) window.clearTimeout(copiedTimer.current)
    },
    [],
  )

  async function handleCopy() {
    const value = typeof text === 'function' ? text() : text
    if (!value.trim()) return
    const result = await copyTextWithFallback(value)
    if (result.status === 'copied') {
      setFallback(null)
      setShared(false)
      setCopied(true)
      if (copiedTimer.current != null) window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2000)
    } else {
      setCopied(false)
      setShared(false)
      setFallback({ text: result.text, canShare: result.canShare })
    }
  }

  async function handleShare() {
    if (!fallback) return
    if (await shareText(fallback.text)) {
      setShared(true)
      setFallback(null)
    }
  }

  return (
    <span className="copy-text">
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => void handleCopy()}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}{' '}
        {copied ? 'Copiato ✓' : label}
      </button>
      {disabled && disabledReason && (
        <small className="muted copy-text-reason">{disabledReason}</small>
      )}
      <span className="copy-text-live" role="status" aria-live="polite">
        {copied ? 'Copiato ✓' : shared ? 'Condiviso ✓' : ''}
      </span>
      {fallback && (
        <span className="copy-text-fallback stack">
          <strong>Copia a mano</strong>
          <span>
            Il testo qui sotto è già selezionato. Tieni premuto e tocca Copia.
          </span>
          <textarea
            ref={fallbackRef}
            className="discourse-editor copy-text-area"
            readOnly
            rows={8}
            value={fallback.text}
            aria-label="Testo da copiare"
            onFocus={(event) => event.currentTarget.select()}
          />
          <span className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {fallback.canShare && (
              <button
                type="button"
                className="btn accent small"
                onClick={() => void handleShare()}
              >
                <Share2 size={14} /> Condividi
              </button>
            )}
            <button
              type="button"
              className="btn secondary small"
              onClick={() => setFallback(null)}
            >
              Chiudi
            </button>
          </span>
        </span>
      )}
    </span>
  )
}
