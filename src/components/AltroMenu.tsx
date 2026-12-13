import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Ellipsis } from 'lucide-react'

/**
 * «Altro» in alto a destra (semplificazione, priorità 4): le azioni
 * secondarie di una schermata — esporta, condividi, stampa, aiuto AI,
 * importa, elimina — stanno qui dentro, chiuse. In pagina resta un solo
 * pulsante principale evidente. Niente viene rimosso: si sposta.
 *
 * I figli sono normali <button>: il menu si chiude da solo dopo il tocco,
 * con Esc o toccando fuori. Tocchi alti almeno 44px.
 */
export function AltroMenu({
  children,
  label = 'Altro',
  ariaLabel,
  advancedOnly = false,
}: {
  children: ReactNode
  label?: string
  ariaLabel?: string
  /** Solo in modalità Completa: in Semplice il menu sparisce. */
  advancedOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={`altro-menu${advancedOnly ? ' advanced-only' : ''}`} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="altro-menu-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={panelId}
        aria-label={ariaLabel || `${label}: altre azioni`}
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis size={18} aria-hidden /> {label}
      </button>
      {open && (
        <div
          id={panelId}
          className="altro-menu-panel"
          role="menu"
          onClick={(event) => {
            // Dopo aver scelto un’azione il menu si chiude da solo.
            if ((event.target as HTMLElement).closest('button')) setOpen(false)
          }}
        >
          {children}
        </div>
      )}
    </div>
  )
}
