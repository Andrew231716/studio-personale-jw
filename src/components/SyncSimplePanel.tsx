import { useState } from 'react'
import { CloudSyncPanel } from './CloudSyncPanel'
import { ICloudSyncPanel } from './ICloudSyncPanel'
import { confirmInApp } from './confirmInApp'
import { isICloudConfigured, resolveICloudConfig } from '../lib/icloud'
import { SYNC_CONFLICT_EXPLANATION, isAppleDevice, recommendSyncRoute } from '../lib/syncChoice'
import {
  deleteVersion,
  listVersions,
  MAX_SAVED_VERSIONS,
  restoreVersion,
  saveVersion,
  type SavedVersion,
} from '../lib/versionHistory'
import { useAppStore } from '../store/useAppStore'

/**
 * Sincronizzazione unica semplificata: una strada consigliata in grande,
 * l'altra in un pannello chiuso. Non spegne niente di già attivo.
 * In più: cronologia versioni locale ripristinabile.
 */
export function SyncSimplePanel({ part = 'all' }: { part?: 'all' | 'sync' | 'versions' } = {}) {
  const settings = useAppStore((s) => s.settings)
  const [versions, setVersions] = useState<SavedVersion[]>(() => listVersions())
  const [message, setMessage] = useState('')

  const config = resolveICloudConfig(settings)
  const recommendation = recommendSyncRoute({
    iCloudEnabled: settings.iCloud?.enabled !== false,
    iCloudConfigured: isICloudConfigured(config),
    cloudKeyEnabled: settings.cloudSync?.enabled === true && settings.cloudSync?.consent === true,
    isAppleDevice: typeof navigator !== 'undefined' && isAppleDevice(navigator.userAgent),
  })

  const recommendedPanel =
    recommendation.recommended === 'icloud' ? <ICloudSyncPanel /> : <CloudSyncPanel />
  const otherPanel =
    recommendation.recommended === 'icloud' ? <CloudSyncPanel /> : <ICloudSyncPanel />
  const otherLabel =
    recommendation.recommended === 'icloud'
      ? 'Altra strada: chiave di sincronizzazione'
      : 'Altra strada: iCloud'

  async function handleRestore(version: SavedVersion) {
    const full = versions.length >= MAX_SAVED_VERSIONS
    const ok = await confirmInApp({
      title: 'Ripristinare questa versione?',
      message:
        'I dati tornano come erano in questa copia. Prima salvo da sola una copia di quelli attuali, così puoi tornare indietro.' +
        (full
          ? ` Qui restano al massimo ${MAX_SAVED_VERSIONS} copie: per fare posto, la copia più vecchia verrà eliminata.`
          : ''),
      confirmLabel: 'Sì, ripristina',
    })
    if (!ok) return
    const result = await restoreVersion(version.id)
    setVersions(listVersions())
    setMessage(result.message)
  }

  return (
    <div className="stack">
      {part !== 'versions' && (
        <>
      <section className="panel" aria-label="Sincronizzazione consigliata">
        <p className="section-kicker">Sincronizzazione</p>
        <h2 style={{ marginTop: 0 }}>I tuoi dati su tutti i dispositivi</h2>
        <p className="lede">{recommendation.sentence}</p>
        <ul className="muted">
          {SYNC_CONFLICT_EXPLANATION.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      {recommendedPanel}

      <details className="panel study-options">
        <summary>{otherLabel}</summary>
        <p className="muted">
          Serve solo in casi particolari. Se l’hai già attiva, continua a funzionare: qui non si
          spegne niente.
        </p>
        {otherPanel}
      </details>
        </>
      )}

      {part !== 'sync' && (
      <section className="panel" aria-label="Versioni salvate">
        <h2 style={{ marginTop: 0 }}>Versioni salvate su questo dispositivo</h2>
        <p className="lede">
          Copie complete dei tuoi dati, solo qui. Se qualcosa va storto, torni a una versione
          precedente con un tocco. Qui restano al massimo {MAX_SAVED_VERSIONS} copie: prima di
          salvare oltre questo numero, l’app ti avvisa che la copia più vecchia verrà eliminata.
        </p>
        <button
          className="btn discreto"
          type="button"
          onClick={async () => {
            if (versions.length >= MAX_SAVED_VERSIONS) {
              const oldest = versions[versions.length - 1]
              const ok = await confirmInApp({
                title: 'Salvare una nuova copia?',
                message: `Qui restano al massimo ${MAX_SAVED_VERSIONS} copie. Salvando questa, la copia più vecchia («${oldest.label}») verrà eliminata.`,
                confirmLabel: 'Sì, salva e elimina la più vecchia',
              })
              if (!ok) return
            }
            const result = await saveVersion()
            setVersions(result.versions)
            // «Copia salvata» solo se la scrittura è stata verificata:
            // a spazio pieno arriva il messaggio onesto di errore.
            setMessage(result.message)
          }}
        >
          Salva una copia adesso
        </button>
        {versions.length === 0 ? (
          <p className="muted">Nessuna copia salvata per ora.</p>
        ) : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {versions.map((version) => (
              <li key={version.id} className="list-item">
                <strong>{version.label}</strong>
                <span className="muted">
                  {version.savedAt
                    ? new Date(version.savedAt).toLocaleString('it-IT')
                    : 'Data non nota'}
                </span>
                <span className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button
                    className="btn discreto small"
                    type="button"
                    onClick={() => void handleRestore(version)}
                  >
                    Ripristina
                  </button>
                  <button
                    className="btn discreto danger small"
                    type="button"
                    aria-label={`Elimina la copia ${version.label}`}
                    onClick={async () => {
                      const ok = await confirmInApp({
                        title: 'Eliminare questa copia?',
                        message: `La copia «${version.label}» verrà eliminata da questo dispositivo. I tuoi dati attuali non si toccano, ma non potrai più tornare a questa copia.`,
                        confirmLabel: 'Sì, elimina la copia',
                        danger: true,
                      })
                      if (!ok) return
                      const next = deleteVersion(version.id)
                      setVersions(next)
                      setMessage(
                        next.some((saved) => saved.id === version.id)
                          ? 'Non sono riuscito a eliminare questa copia: è ancora in lista. Riprova tra poco.'
                          : 'Copia eliminata.',
                      )
                    }}
                  >
                    Elimina copia
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted" role="status" aria-live="polite" style={{ marginBottom: 0 }}>
          {message}
        </p>
      </section>
      )}
    </div>
  )
}
