import { useEffect, useRef, useState } from 'react'
import { BookOpenText, Compass, NotebookPen, X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { WELCOME_OPTIONAL_SECTIONS, WELCOME_STEPS } from '../lib/onboarding'
import type { FeatureFlags } from '../types'

const STEP_ICONS = [BookOpenText, Compass, NotebookPen]

/** Guida gentile al primo avvio: tre schermate, saltabile in ogni
 * momento, con la scelta delle sezioni facoltative nell'ultima.
 * Si richiama da Impostazioni; non cancella e non blocca nulla. */
export function WelcomeGuide() {
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const setWelcomeGuideForced = useAppStore((s) => s.setWelcomeGuideForced)
  const [step, setStep] = useState(0)
  const [chosen, setChosen] = useState<Partial<FeatureFlags>>(() => {
    const initial: Partial<FeatureFlags> = {}
    for (const section of WELCOME_OPTIONAL_SECTIONS) {
      initial[section.key] = settings.features[section.key] !== false
    }
    return initial
  })
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    titleRef.current?.focus()
  }, [step])

  const isLast = step === WELCOME_STEPS.length - 1
  const Icon = STEP_ICONS[step]

  function close(applyChoices: boolean) {
    updateSettings({
      welcomeGuideDone: true,
      ...(applyChoices
        ? { features: { ...settings.features, ...chosen, impostazioni: true } }
        : {}),
    })
    setWelcomeGuideForced(false)
  }

  return (
    <div className="welcome-overlay">
      <div
        className="welcome-card"
        role="dialog"
        aria-modal="true"
        aria-label="Guida di benvenuto"
      >
        <button
          type="button"
          className="btn discreto welcome-skip"
          onClick={() => close(false)}
        >
          <X size={16} aria-hidden /> Salta la guida
        </button>
        <p className="welcome-step-label">
          Passo {step + 1} di {WELCOME_STEPS.length}
        </p>
        <Icon size={40} strokeWidth={1.8} aria-hidden className="welcome-icon" />
        <h2 ref={titleRef} tabIndex={-1}>
          {WELCOME_STEPS[step].title}
        </h2>
        <p className="welcome-text">{WELCOME_STEPS[step].text}</p>

        {isLast && (
          <fieldset className="welcome-sections">
            <legend>Quali sezioni vuoi tenere?</legend>
            <p className="muted">
              Tieni solo quelle che usi: le altre si spengono e non si perdono.
              Puoi cambiarle quando vuoi rivedendo questa guida da Impostazioni.
            </p>
            {WELCOME_OPTIONAL_SECTIONS.map((section) => (
              <label key={section.key} className="welcome-section-choice">
                <input
                  type="checkbox"
                  checked={chosen[section.key] !== false}
                  onChange={(event) =>
                    setChosen((current) => ({
                      ...current,
                      [section.key]: event.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>{section.label}</strong>
                  <span className="muted"> · {section.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <div className="welcome-dots" aria-hidden="true">
          {WELCOME_STEPS.map((item, index) => (
            <span key={item.title} className={index === step ? 'active' : ''} />
          ))}
        </div>

        <div className="welcome-actions">
          {step > 0 && (
            <button type="button" className="btn discreto" onClick={() => setStep(step - 1)}>
              Indietro
            </button>
          )}
          {isLast ? (
            <button type="button" className="btn welcome-main" onClick={() => close(true)}>
              Inizia
            </button>
          ) : (
            <button type="button" className="btn welcome-main" onClick={() => setStep(step + 1)}>
              Avanti
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
