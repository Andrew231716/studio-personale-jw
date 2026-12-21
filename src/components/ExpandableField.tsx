import { useEffect, useId, useState } from 'react'
import { X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { NarrateButton } from './NarrateButton'

interface Props {
  label: string
  value: string
  onChange?: (value: string) => void
  placeholder?: string
  /** Anteprima multilinea (default true). */
  multiline?: boolean
  rows?: number
  readOnly?: boolean
  className?: string
  /** Mostra «Ascolta» con voce narrativa gratuita del browser. */
  narrate?: boolean
  /**
   * Anteprima con tetto di altezza, solo per testi molto lunghi
   * (trascrizioni, piano completo). Di default il testo si vede intero:
   * mai righe tagliate a metà nella casella.
   */
  previewCapped?: boolean
  /** Apre subito l'editor (es. voce appena aggiunta): fuoco nel testo. */
  autoOpen?: boolean
  /** Avvisa chi usa il campo quando l'editor si chiude (salvando o no). */
  onClose?: () => void
}

/**
 * Campo di testo con anteprima e popup a schermo intero (mobile-friendly)
 * per leggere e modificare frasi lunghe senza troncamenti.
 */
export function ExpandableField({
  label,
  value,
  onChange,
  placeholder = '',
  multiline = true,
  rows = 3,
  readOnly = false,
  className = '',
  narrate = false,
  previewCapped = false,
  autoOpen = false,
  onClose,
}: Props) {
  const [open, setOpen] = useState(autoOpen)
  const [askDiscard, setAskDiscard] = useState(false)
  const [draft, setDraft] = useState(value)
  const titleId = useId()
  const labelId = useId()
  const inputId = useId()

  useEffect(() => {
    if (open) {
      setDraft(value)
      setAskDiscard(false)
    }
  }, [open, value])

  const dirty = !readOnly && Boolean(onChange) && draft !== value

  function closeEditor() {
    setAskDiscard(false)
    setOpen(false)
    onClose?.()
  }

  // Chiusura unica e dichiarata: «Salva» salva, «Annulla»/X/Esc/tocco
  // fuori chiudono; se hai scritto qualcosa e non hai salvato, prima
  // chiede cosa farne. Mai testo perso in silenzio.
  function requestClose() {
    if (dirty) setAskDiscard(true)
    else closeEditor()
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
    // requestClose legge draft/value correnti: l'effetto si riaggancia a ogni modifica.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draft, value, readOnly, onChange])

  function commitAndClose() {
    if (!readOnly && onChange && draft !== value) onChange(draft)
    closeEditor()
  }

  const preview = value.trim() || placeholder

  return (
    <div className={`field expandable-field ${className}`.trim()}>
      <div className="expandable-field-head">
        <label id={labelId} htmlFor={inputId}>{label}</label>
        <div className="expandable-field-actions">
          {narrate && value.trim() ? <NarrateButton text={value} compact /> : null}
        </div>
      </div>

      <button
        type="button"
        className={`expandable-preview ${!value.trim() ? 'is-placeholder' : ''} ${previewCapped ? 'is-capped' : ''}`}
        onClick={() => setOpen(true)}
        aria-labelledby={labelId}
        aria-label={`Apri ${label}`}
      >
        {preview}
      </button>

      {open &&
        createPortal(
          <div
            className="expandable-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) requestClose()
            }}
          >
            <div
              className="expandable-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div className="expandable-modal-head">
                <h3 id={titleId}>{label}</h3>
                <button
                  type="button"
                  className="btn secondary small"
                  aria-label="Chiudi"
                  onClick={requestClose}
                >
                  <X size={16} />
                </button>
              </div>
              {readOnly || !onChange ? (
                <div className="expandable-modal-body readonly">{value || '—'}</div>
              ) : multiline ? (
                <textarea
                  id={inputId}
                  aria-label={label}
                  className="expandable-modal-input"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={placeholder}
                  rows={Math.max(rows, 8)}
                  autoFocus
                />
              ) : (
                <input
                  id={inputId}
                  aria-label={label}
                  className="expandable-modal-input"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={placeholder}
                  autoFocus
                />
              )}
              {!readOnly && onChange && (
                <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                  Tocca «Salva» per tenere il testo. Se chiudi senza salvare,
                  ti chiedo prima cosa farne: niente va perso in silenzio.
                </p>
              )}
              {askDiscard && (
                <div className="expandable-confirm" role="alertdialog" aria-label="Modifiche non salvate">
                  <p style={{ margin: 0 }}>
                    <strong>Hai modifiche non salvate.</strong> Vuoi salvarle
                    prima di chiudere, o scartarle?
                  </p>
                  <div className="expandable-modal-actions">
                    <button type="button" className="btn secondary" onClick={() => setAskDiscard(false)}>
                      Continua a scrivere
                    </button>
                    <button type="button" className="btn secondary" onClick={closeEditor}>
                      Scarta le modifiche
                    </button>
                    <button type="button" className="btn" onClick={commitAndClose} autoFocus>
                      Salva le modifiche
                    </button>
                  </div>
                </div>
              )}
              <div className="expandable-modal-actions">
                <button type="button" className="btn secondary" onClick={requestClose}>
                  Annulla
                </button>
                <button type="button" className="btn" onClick={commitAndClose}>
                  {readOnly || !onChange ? 'Chiudi' : 'Salva'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
