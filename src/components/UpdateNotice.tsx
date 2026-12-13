import { useEffect, useRef, useState } from 'react'
import { Sparkles, X } from 'lucide-react'

/**
 * Avviso "nuova versione disponibile".
 * La nuova versione resta in attesa finché l'utente non tocca «Aggiorna ora»:
 * niente ricaricamenti a sorpresa mentre studia.
 */
export function UpdateNotice() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const reloading = useRef(false)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let registration: ServiceWorkerRegistration | undefined
    let interval: number | undefined

    const trackInstalling = (worker: ServiceWorker | null) => {
      if (!worker) return
      worker.addEventListener('statechange', () => {
        // Nuova versione pronta e app già controllata da una versione precedente:
        // è un aggiornamento vero, non la prima installazione.
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          setWaiting(worker)
          setDismissed(false)
        }
      })
    }

    const onUpdateFound = () => trackInstalling(registration?.installing ?? null)

    const checkForUpdate = () => {
      registration?.update().catch(() => {
        /* offline o rete lenta: riproveremo */
      })
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') checkForUpdate()
    }

    const onControllerChange = () => {
      if (reloading.current) return
      reloading.current = true
      window.location.reload()
    }

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return
        registration = reg
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaiting(reg.waiting)
        }
        trackInstalling(reg.installing)
        reg.addEventListener('updatefound', onUpdateFound)
        interval = window.setInterval(checkForUpdate, 60 * 60 * 1000)
        document.addEventListener('visibilitychange', onVisible)
      })
      .catch(() => {
        /* service worker non disponibile: l'app funziona lo stesso */
      })

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    return () => {
      if (interval) window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      registration?.removeEventListener('updatefound', onUpdateFound)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  if (!waiting || dismissed) return null

  return (
    <div className="update-banner" role="status">
      <Sparkles size={16} aria-hidden />
      <span className="update-banner-text">
        È disponibile una nuova versione dell'app. I tuoi dati restano come sono.
      </span>
      <button
        type="button"
        className="btn update-banner-btn"
        onClick={() => waiting.postMessage('SKIP_WAITING')}
      >
        Aggiorna ora
      </button>
      <button
        type="button"
        className="btn ghost update-banner-btn"
        aria-label="Aggiorna più tardi"
        onClick={() => setDismissed(true)}
      >
        <X size={16} /> Più tardi
      </button>
    </div>
  )
}
