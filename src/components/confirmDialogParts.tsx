import { useEffect, useRef } from 'react'

export interface ConfirmOptions {
  message: string
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

export function ConfirmDialog({
  options,
  resolve,
}: {
  options: ConfirmOptions
  resolve: (value: boolean) => void
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    // Il fuoco parte sulla scelta sicura: così un tocco distratto non elimina.
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolve(false)
      if (e.key === 'Tab') {
        e.preventDefault()
        const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current
        next?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [resolve])

  return (
    <div className="confirm-backdrop" onClick={() => resolve(false)}>
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={options.title || 'Conferma'}
        onClick={(e) => e.stopPropagation()}
      >
        {options.title && <h2>{options.title}</h2>}
        <p>{options.message}</p>
        <div className="confirm-actions">
          <button ref={cancelRef} className="btn secondary" type="button" onClick={() => resolve(false)}>
            {options.cancelLabel || 'Annulla'}
          </button>
          <button
            ref={confirmRef}
            className={`btn ${options.danger ? 'danger' : 'accent'}`}
            type="button"
            onClick={() => resolve(true)}
          >
            {options.confirmLabel || 'Conferma'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function UndoToast({
  message,
  onUndo,
  dismiss,
  undoLabel = 'Annulla eliminazione',
}: {
  message: string
  onUndo: () => void
  dismiss: () => void
  undoLabel?: string
}) {
  useEffect(() => {
    const timer = window.setTimeout(dismiss, 8000)
    return () => window.clearTimeout(timer)
  }, [dismiss])
  return (
    <div className="undo-toast" role="status">
      <span>{message}</span>
      <button
        className="btn secondary"
        type="button"
        onClick={() => {
          onUndo()
          dismiss()
        }}
      >
        {undoLabel}
      </button>
      <button className="btn ghost" type="button" aria-label="Chiudi avviso" onClick={dismiss}>
        ✕
      </button>
    </div>
  )
}

