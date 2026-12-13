import { useEffect, useRef, useState } from 'react'
import {
  BookOpenText,
  Compass,
  Ellipsis,
  Home,
  NotebookPen,
  Search,
  X,
} from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import {
  PROTOTYPE_SCREENS,
  prototypeScreen,
  type PrototypeScreenId,
} from '../lib/prototypeDesign'

const ICONS: Record<PrototypeScreenId, typeof Home> = {
  oggi: Home,
  studia: BookOpenText,
  quaderno: NotebookPen,
  prepara: Compass,
  altro: Ellipsis,
}

/**
 * Prototipo del nuovo aspetto (proposta 22): cinque schermate da
 * guardare e giudicare, dentro l'app vera ma senza toccare nulla.
 * Si apre da Impostazioni e si chiude con «Esci dal prototipo».
 */
export function DesignPrototype() {
  const setOpen = useAppStore((s) => s.setDesignPrototypeOpen)
  const [screenId, setScreenId] = useState<PrototypeScreenId>('oggi')
  const [opinion, setOpinion] = useState<'piace' | 'cambiare' | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const screen = prototypeScreen(screenId)

  useEffect(() => {
    closeRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [setOpen])

  return (
    <div className="proto-overlay" role="dialog" aria-modal="true" aria-label="Prototipo del nuovo aspetto">
      <div className="proto-frame">
        <header className="proto-top">
          <span className="proto-badge">Prototipo · solo da guardare</span>
          <button
            ref={closeRef}
            type="button"
            className="btn discreto proto-close"
            onClick={() => setOpen(false)}
          >
            <X size={17} aria-hidden /> Esci dal prototipo
          </button>
        </header>

        <div className="proto-body" key={screen.id}>
          <h2 className="proto-title">{screen.title}</h2>
          <p className="proto-subtitle">{screen.subtitle}</p>

          <div className="proto-search" aria-hidden="true">
            <Search size={17} />
            <span>Cerca in tutta l’app</span>
          </div>

          <section className="proto-hero" aria-label={screen.heroKicker}>
            <p className="proto-kicker">{screen.heroKicker}</p>
            <h3>{screen.heroTitle}</h3>
            <p>{screen.heroText}</p>
            <button type="button" className="btn proto-primary">
              {screen.primaryAction}
            </button>
            <p className="proto-example">Esempio: nel prototipo i pulsanti non aprono nulla.</p>
          </section>

          <ul className="proto-rows">
            {screen.rows.map((row) => (
              <li key={row.title}>
                <span>
                  <strong>{row.title}</strong>
                  <span className="proto-row-text">{row.text}</span>
                </span>
                <span aria-hidden="true">›</span>
              </li>
            ))}
          </ul>

          <section className="proto-opinion" aria-label="La tua opinione sul prototipo">
            <h3>Ti piace questo aspetto?</h3>
            <div className="proto-opinion-actions">
              <button
                type="button"
                className={`btn discreto${opinion === 'piace' ? ' proto-chosen' : ''}`}
                aria-pressed={opinion === 'piace'}
                onClick={() => setOpinion('piace')}
              >
                Mi piace
              </button>
              <button
                type="button"
                className={`btn discreto${opinion === 'cambiare' ? ' proto-chosen' : ''}`}
                aria-pressed={opinion === 'cambiare'}
                onClick={() => setOpinion('cambiare')}
              >
                Da cambiare
              </button>
            </div>
            {opinion && (
              <p role="status">
                {opinion === 'piace'
                  ? 'Grazie! Dillo a Cusco in chat: così lo rendiamo vero, un passo alla volta.'
                  : 'Grazie! Dillo a Cusco in chat e raccontagli cosa cambieresti.'}
              </p>
            )}
          </section>
        </div>

        <nav className="proto-nav" aria-label="Schermate del prototipo">
          {PROTOTYPE_SCREENS.map((item) => {
            const Icon = ICONS[item.id]
            const active = item.id === screenId
            return (
              <button
                key={item.id}
                type="button"
                className={active ? 'active' : ''}
                aria-current={active ? 'page' : undefined}
                onClick={() => setScreenId(item.id)}
              >
                <Icon size={20} aria-hidden />
                {item.label}
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
