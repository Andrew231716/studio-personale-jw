import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'

/**
 * «Riprendi [X] o ricomincia con [Y]?» (Pacchetto 5).
 * Compare quando Andrea tocca una sessione su un altro argomento mentre
 * esiste già una bozza: niente apertura silenziosa della bozza vecchia,
 * niente sostituzione silenziosa. La bozza cambia solo con «Ricomincia».
 */
export function SessionStartDialog() {
  const pending = useAppStore((s) => s.pendingSessionStart)
  const resolve = useAppStore((s) => s.resolvePendingSessionStart)
  const resumeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!pending) return
    const previous = document.activeElement as HTMLElement | null
    // Il fuoco parte sulla scelta sicura: riprendere non perde niente.
    resumeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolve('annulla')
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [pending, resolve])

  if (!pending) return null

  return (
    <div className="confirm-backdrop" onClick={() => resolve('annulla')}>
      <div
        className="confirm-dialog session-start-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="Sessione già in corso"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Hai già una sessione in corso</h2>
        <p>
          Riprendi «{pending.draftTitle}» o ricomincia con «{pending.requestedTitle}»?
        </p>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          Se ricominci, la bozza di «{pending.draftTitle}» viene sostituita e i suoi
          appunti non ancora salvati nel Quaderno o nel Diario vanno persi. L’argomento,
          il Quaderno e le sessioni già finite nel Diario restano come sono.
        </p>
        <div className="session-start-actions">
          <button
            ref={resumeRef}
            className="btn accent"
            type="button"
            onClick={() => resolve('riprendi')}
          >
            Riprendi «{pending.draftTitle}»
          </button>
          <button
            className="btn secondary"
            type="button"
            onClick={() => resolve('ricomincia')}
          >
            Ricomincia con «{pending.requestedTitle}»
          </button>
          <button
            className="btn discreto"
            type="button"
            onClick={() => resolve('annulla')}
          >
            Non ora, resta qui
          </button>
        </div>
      </div>
    </div>
  )
}
