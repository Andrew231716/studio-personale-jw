import { useEffect, useState } from 'react'
import { Cloud, RefreshCw } from 'lucide-react'
import {
  getICloudSyncState,
  isICloudConfigured,
  resolveICloudConfig,
  startICloudSync,
  subscribeICloudSync,
  syncICloudNow,
} from '../lib/icloud'
import { useAppStore } from '../store/useAppStore'
import { toSimpleError } from '../lib/simpleError'

function statusLabel(status: string): string {
  switch (status) {
    case 'ready':
      return 'Sincronizzato con iCloud'
    case 'syncing':
      return 'Sincronizzazione in corso…'
    case 'signed_out':
      return 'Accedi con il tuo Apple ID'
    case 'unconfigured':
      return 'Da configurare'
    case 'error':
      return 'Errore di sincronizzazione'
    default:
      return status
  }
}

export function ICloudSyncPanel() {
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const iCloud = settings.iCloud || {
    enabled: true,
    containerId: '',
    apiToken: '',
    environment: 'development' as const,
  }

  const [sync, setSync] = useState(getICloudSyncState)
  const [busy, setBusy] = useState(false)

  useEffect(() => subscribeICloudSync(() => setSync(getICloudSyncState())), [])

  const config = resolveICloudConfig(settings)
  const configured = isICloudConfigured(config)

  function patchICloud(patch: Partial<typeof iCloud>) {
    updateSettings({
      iCloud: { ...iCloud, ...patch },
    })
  }

  async function connect() {
    setBusy(true)
    try {
      await startICloudSync()
      setSync(getICloudSyncState())
    } finally {
      setBusy(false)
    }
  }

  async function syncNow() {
    setBusy(true)
    try {
      await syncICloudNow()
      setSync(getICloudSyncState())
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="section-head">
        <div>
          <p className="section-kicker">iCloud</p>
          <h2>Sincronizzazione</h2>
        </div>
        <span className="badge">{statusLabel(sync.status)}</span>
      </div>
      <p className="lede">
        Argomenti, sessioni, diario, decisioni e impostazioni restano nel tuo spazio privato
        iCloud (il servizio Apple si chiama CloudKit: i nomi qui sotto sono quelli che
        vedi nelle pagine Apple). Con lo stesso Apple ID puoi anche salvare le{' '}
        <strong>registrazioni audio del Discorso</strong> (spazio iCloud del tuo account).
      </p>

      <div className="field">
        <label className="row" style={{ gap: '0.5rem' }}>
          <input
            type="checkbox"
            checked={iCloud.enabled}
            onChange={(e) => patchICloud({ enabled: e.target.checked })}
          />
          Attiva la sincronizzazione iCloud
        </label>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="ck-container">Nome dello spazio iCloud (Container ID)</label>
          <input
            id="ck-container"
            placeholder="iCloud.com.tuodominio.jwstudio"
            value={iCloud.containerId}
            onChange={(e) => patchICloud({ containerId: e.target.value })}
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label htmlFor="ck-env">Ambiente</label>
          <select
            id="ck-env"
            value={iCloud.environment}
            onChange={(e) =>
              patchICloud({
                environment: e.target.value as 'development' | 'production',
              })
            }
          >
            <option value="development">Prova (Development)</option>
            <option value="production">Definitivo (Production)</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="ck-token">Codice di accesso iCloud (API Token)</label>
        <input
          id="ck-token"
          type="password"
          placeholder="Codice copiato dalla pagina Apple CloudKit"
          value={iCloud.apiToken}
          onChange={(e) => patchICloud({ apiToken: e.target.value })}
          autoComplete="off"
        />
      </div>

      <div className="list-item">
        <strong>Come attivarlo (una volta)</strong>
        <ol style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
          <li>
            Su{' '}
            <a href="https://icloud.developer.apple.com" target="_blank" rel="noreferrer">
              CloudKit Dashboard
            </a>{' '}
            crea un container (es. <code>iCloud.com.tuonome.jwstudio</code>).
          </li>
          <li>
            In Schema → Record Types crea <code>StudioData</code> con campi{' '}
            <code>payload</code> (String), <code>revision</code> (Int64),{' '}
            <code>updatedAt</code> (String).
          </li>
          <li>
            Per gli audio Discorso crea anche <code>DiscourseAudio</code> con:{' '}
            <code>localId</code>, <code>discourseId</code>, <code>createdAt</code>,{' '}
            <code>mimeType</code>, <code>title</code>, <code>label</code>,{' '}
            <code>sectionId</code>, <code>syncedAt</code> (String),{' '}
            <code>durationMs</code>, <code>byteLength</code> (Int64),{' '}
            <code>audio</code> (Asset). Poi Deploy Schema se usi Production.
          </li>
          <li>
            In API Access crea un API Token e autorizza il dominio{' '}
            <code>studio-personale-jw.vercel.app</code> (e <code>localhost</code> per prove).
          </li>
          <li>Incolla qui nome dello spazio e codice di accesso, poi accedi con Apple ID.</li>
        </ol>
      </div>

      <div className="row" style={{ marginTop: '0.5rem', alignItems: 'center' }}>
        <div id="apple-sign-in-button" />
        <div id="apple-sign-out-button" />
        <button
          className="btn"
          type="button"
          disabled={busy || !configured || !iCloud.enabled}
          onClick={() => void connect()}
        >
          <Cloud size={16} /> {busy ? 'Connetto…' : 'Collega iCloud'}
        </button>
        <button
          className="btn secondary"
          type="button"
          disabled={busy || sync.status === 'signed_out' || sync.status === 'unconfigured'}
          onClick={() => void syncNow()}
        >
          <RefreshCw size={16} /> Sincronizza ora
        </button>
      </div>

      {sync.userLabel && (
        <p className="muted" style={{ margin: '0.5rem 0 0' }}>
          Account: {sync.userLabel}
          {sync.lastSyncedAt
            ? ` · Ultima sincronizzazione: ${new Date(sync.lastSyncedAt).toLocaleString('it-IT')}`
            : ''}
        </p>
      )}
      {sync.lastError && (
        <p className="muted" style={{ margin: '0.35rem 0 0', color: 'var(--danger-text)' }}>
          {toSimpleError(new Error(sync.lastError), 'Sincronizzazione iCloud non riuscita. Controlla la connessione e riprova.')}
        </p>
      )}
      {!configured && (
        <p className="footnote" style={{ marginTop: '0.75rem' }}>
          Finché non inserisci nome dello spazio e codice di accesso, i dati restano solo su questo dispositivo.
        </p>
      )}
    </section>
  )
}
