import { useEffect, useState } from 'react'
import { Check, Cloud, Copy, KeyRound, RefreshCw } from 'lucide-react'
import {
  adoptSyncKey,
  getCloudSyncState,
  isValidSyncKey,
  enableCloudSync,
  subscribeCloudSync,
  syncCloudNow,
  cloudSyncHonestLabel,
} from '../lib/cloudSync'
import { useAppStore } from '../store/useAppStore'
import { toSimpleError } from '../lib/simpleError'

function maskKey(key: string): string {
  if (key.length < 16) return key
  return `${key.slice(0, 8)}…${key.slice(-6)}`
}

/** Pannello sync: chiave salvata + un solo tocco «Sincronizza». */
export function CloudSyncPanel({ compact = false }: { compact?: boolean }) {
  const cloudSync = useAppStore((s) => s.settings.cloudSync)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const [sync, setSync] = useState(getCloudSyncState)
  const [adoptKey, setAdoptKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const [showChangeKey, setShowChangeKey] = useState(false)

  useEffect(() => subscribeCloudSync(() => setSync(getCloudSyncState())), [])

  const key = cloudSync?.syncKey || ''
  const hasSavedKey = isValidSyncKey(key)
  const enabled = cloudSync?.enabled === true && cloudSync.consent === true
  const pending = cloudSync?.pending === true && !enabled
  const honest = cloudSyncHonestLabel({
    enabled,
    pending,
    verifiedAt: cloudSync?.verifiedAt,
    status: sync.status,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
  })

  async function copyKey() {
    if (!key) return
    try {
      await navigator.clipboard.writeText(key)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setMessage('Copia non riuscita: seleziona la chiave manualmente.')
    }
  }

  async function runSync(activate = false) {
    setBusy(true)
    setMessage('')
    try {
      if (activate) await enableCloudSync()
      else await syncCloudNow()
      setMessage('Dati aggiornati tra i dispositivi.')
    } catch (e) {
      setMessage(
        activate
          ? 'Non è ancora attiva: la prima sincronizzazione non è riuscita. Controlla la connessione: riproverà da sola quando la rete torna, oppure tocca «Riprova ad attivare». I tuoi dati restano su questo dispositivo.'
          : toSimpleError(e, 'Sincronizzazione non riuscita. Controlla la connessione e riprova.'),
      )
    } finally {
      setBusy(false)
      setSync(getCloudSyncState())
    }
  }

  async function linkOtherDevice() {
    setBusy(true)
    setMessage('')
    try {
      await adoptSyncKey(adoptKey)
      setAdoptKey('')
      setShowChangeKey(false)
      setMessage('Dispositivo collegato e dati sincronizzati.')
    } catch (e) {
      setMessage(toSimpleError(e, 'Collegamento non riuscito. Controlla la chiave e riprova.'))
    } finally {
      setBusy(false)
      setSync(getCloudSyncState())
    }
  }

  if (compact) {
    return (
      <div className="sync-compact">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <strong>Sincronizzazione</strong>
            <p className="muted" style={{ margin: '0.15rem 0 0' }}>
              {enabled || pending ? honest : 'Disattivata · dati su questo dispositivo'}
            </p>
          </div>
          <button
            className="btn discreto"
            type="button"
            disabled={busy}
            onClick={() => enabled ? void runSync() : useAppStore.getState().setView('impostazioni')}
          >
            <RefreshCw size={16} />
            {busy ? 'Sincronizzo…' : enabled ? 'Sincronizza' : 'Impostazioni sincronizzazione'}
          </button>
        </div>
        {message && (
          <p className="muted" style={{ margin: '0.45rem 0 0' }}>
            {message}
          </p>
        )}
      </div>
    )
  }

  return (
    <section className="panel">
      <div className="section-head">
        <div>
          <p className="section-kicker">I tuoi dispositivi</p>
          <h2>Sincronizzazione tra dispositivi</h2>
        </div>
        <span className="badge">{enabled || pending ? honest : 'Disattivata'}</span>
      </div>
      <p className="lede">
        Se attivi la sincronizzazione, l’app salva in rete appunti, diario, chat AI,
        bozze, materiali e impostazioni di studio per ritrovarli sugli altri dispositivi.
        Conserva la chiave di sincronizzazione in un posto sicuro. Le chiavi AI
        (Gemini/Groq/…) si sincronizzano solo se le attivi in Impostazioni → Altre impostazioni.
      </p>

      {hasSavedKey ? (
        <>
          <div className="sync-saved">
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <KeyRound size={18} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>Chiave salvata su questo dispositivo</strong>
                <p
                  className="muted"
                  style={{
                    margin: '0.2rem 0 0',
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: '0.85rem',
                    wordBreak: 'break-all',
                  }}
                >
                  {maskKey(key)}
                </p>
              </div>
              <button className="btn secondary small" type="button" onClick={() => void copyKey()}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copiata' : 'Copia'}
              </button>
            </div>
          </div>

          <div className="row" style={{ marginTop: '0.85rem', flexWrap: 'wrap' }}>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => void runSync(!enabled)}
            >
              <RefreshCw size={16} />
              {busy ? 'Sincronizzazione…' : enabled ? 'Sincronizza' : pending ? 'Riprova ad attivare' : 'Attiva la sincronizzazione'}
            </button>
            {enabled && (
              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  updateSettings({ cloudSync: { enabled: false, consent: true, syncKey: key, pending: false, verifiedAt: cloudSync?.verifiedAt } })
                  setMessage('Sincronizzazione disattivata su questo dispositivo.')
                }}
              >
                Disattiva
              </button>
            )}
          </div>

          {sync.lastSyncedAt && (
            <p className="muted" style={{ margin: '0.55rem 0 0' }}>
              Ultima sincronizzazione: {new Date(sync.lastSyncedAt).toLocaleString('it-IT')}
            </p>
          )}

          <button
            className="btn ghost"
            type="button"
            style={{ marginTop: '0.75rem', color: 'inherit' }}
            onClick={() => setShowChangeKey((v) => !v)}
          >
            {showChangeKey ? 'Nascondi' : 'Cambia / collega un’altra chiave'}
          </button>
        </>
      ) : (
        <div className="sync-saved">
          <p style={{ margin: 0 }}>
            Puoi creare una nuova chiave oppure collegare quella di un altro dispositivo.
          </p>
          <button
            className="btn"
            type="button"
            style={{ marginTop: '0.75rem' }}
            disabled={busy}
            onClick={() => void runSync(true)}
          >
            <Cloud size={16} /> Attiva la sincronizzazione su questo dispositivo
          </button>
        </div>
      )}

      {(showChangeKey || !hasSavedKey) && (
        <div style={{ marginTop: '1rem' }}>
          <div className="field">
            <label htmlFor="adopt-key">Incolla la chiave di sincronizzazione (JWS-…)</label>
            <input
              id="adopt-key"
              type="password"
              placeholder="JWS-…"
              value={adoptKey}
              onChange={(e) => setAdoptKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button
            className="btn secondary"
            type="button"
            disabled={busy || !adoptKey.trim()}
            onClick={() => void linkOtherDevice()}
          >
            <Cloud size={16} /> Salva questa chiave e collega
          </button>
          <p className="muted" style={{ margin: '0.45rem 0 0' }}>
            Dopo il salvataggio non serve più reincollarla: userai solo «Sincronizza».
          </p>
        </div>
      )}

      {(message || sync.lastError) && (
        <p className="muted" style={{ margin: '0.65rem 0 0' }}>
          {message || toSimpleError(new Error(sync.lastError || ''), 'Sincronizzazione non riuscita. Controlla la connessione e riprova.')}
        </p>
      )}
    </section>
  )
}
