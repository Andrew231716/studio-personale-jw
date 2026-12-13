import { stepState } from '../lib/simpleFlows'

/**
 * Pezzi comuni delle semplificazioni medie 12–16, con gli stessi
 * pattern di Sessione (un passo alla volta) e Discorso (modi in alto):
 * schede grandi una alla volta, passi numerati, Avanti/Indietro chiari.
 */

/** Schede grandi in alto: una sola aperta alla volta. */
export function SimpleTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: Array<{ id: T; label: string }>
  value: T
  onChange: (id: T) => void
  ariaLabel: string
}) {
  return (
    <div className="simple-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          className="simple-tab-btn"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

/** Passi numerati in alto: si vede dove sei, si tocca per andare a un passo. */
export function StepFlow({
  steps,
  current,
  onSelect,
  canSelect,
  ariaLabel,
}: {
  steps: Array<{ id: string | number; label: string }>
  /** Numero del passo attuale, da 1. */
  current: number
  onSelect?: (step: number) => void
  canSelect?: (step: number) => boolean
  ariaLabel: string
}) {
  return (
    <ol className="simple-steps" aria-label={ariaLabel}>
      {steps.map((step, index) => {
        const number = index + 1
        const state = stepState(current, number)
        const enabled = Boolean(onSelect) && (canSelect ? canSelect(number) : true)
        const inner = (
          <>
            <span className="simple-step-num" aria-hidden>
              {state === 'done' ? '✓' : number}
            </span>
            <span className="simple-step-label">{step.label}</span>
          </>
        )
        return (
          <li key={step.id} className={`simple-step ${state}`}>
            {enabled ? (
              <button
                type="button"
                className="simple-step-btn"
                aria-current={state === 'current' ? 'step' : undefined}
                onClick={() => onSelect?.(number)}
              >
                {inner}
              </button>
            ) : (
              <span
                className="simple-step-btn is-static"
                aria-current={state === 'current' ? 'step' : undefined}
              >
                {inner}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** Indietro / Avanti sempre a portata di pollice, in basso. */
export function StepNav({
  canBack,
  onBack,
  canNext,
  onNext,
  nextLabel = 'Avanti',
  backLabel = 'Indietro',
}: {
  canBack: boolean
  onBack: () => void
  canNext: boolean
  onNext: () => void
  nextLabel?: string
  backLabel?: string
}) {
  return (
    <div className="step-nav-bar">
      <button
        type="button"
        className="btn discreto step-nav-back"
        disabled={!canBack}
        onClick={onBack}
      >
        ← {backLabel}
      </button>
      <button
        type="button"
        className="btn step-nav-next"
        disabled={!canNext}
        onClick={onNext}
      >
        {nextLabel} →
      </button>
    </div>
  )
}
