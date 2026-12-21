import { useEffect, useRef, useState } from 'react'
import { Bell, BookOpen, Download, Square, Upload } from 'lucide-react'
import { SyncSimplePanel } from '../components/SyncSimplePanel'
import { TrashPanel } from '../components/TrashPanel'
import {
  EMPTY_BACKUP_MESSAGE,
  applyBackup,
  backupItemCount,
  buildBackup,
  describeBackupContents,
  getLastBackupAt,
  mergeBackup,
  readBackupFile,
  shareOrDownloadBackup,
} from '../lib/backup'
import { APP_VERSION } from '../lib/appVersion'
import { confirmInApp } from '../components/confirmInApp'
import {
  TOTAL_BIBLE_CHAPTERS,
  clearOfflineBible,
  downloadFullOfflineBible,
  downloadOfflineBiblePack,
  getCachedChapterCount,
  getCachedVerseCount,
  getOfflineBibleStats,
} from '../lib/bibleText'
import { AI_PROVIDER_OPTIONS, GEMINI_MODEL_OPTIONS, probeAiEngine, supportedGeminiModel } from '../lib/ai'
import { parseKeysText } from '../lib/aiKeys'
import { clearAppState } from '../lib/appStorage'
import { clearAllLocalData } from '../lib/clearAllLocalData'
import { estimateTranscribeCapacity } from '../lib/transcribeCapacity'
import { NARRATION_VOICES, speechNarrationSupported, subscribeNarration } from '../lib/speechNarration'
import type {
  AiProviderPref,
  AiSettings,
  GeminiModelPref,
  NarrationEnginePref,
  NarrationVoicePref,
} from '../types'
import { NarrateButton } from '../components/NarrateButton'
import {
  notificationPermission,
  requestNotificationPermission,
} from '../lib/reminders'
import type { AppView, FeatureFlags } from '../types'
import { useAppStore, VIEW_LABELS } from '../store/useAppStore'
import { HowItWorks } from '../components/HowItWorks'
import { eveningLabel, resolveEvening } from '../lib/eveningMode'
import { CALM_THEMES, systemPrefersDark } from '../lib/calmThemes'
import { toSimpleError } from '../lib/simpleError'

const FEATURE_KEYS: Array<keyof FeatureFlags> = [
  'home',
  'argomenti',
  'sessione',
  'studio',
  'diario',
  'pdfJwpub',
  'videoStudio',
  'salvati',
  'lettureBibbia',
  'ministero',
  'discorso',
  'decisioni',
  'obiettiviDecisioni',
  'assistente',
  'impostazioni',
  'recentJwFeed',
  'schedule',
]

export function ImpostazioniView() {
  const settings = useAppStore((s) => s.settings)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const setWelcomeGuideForced = useAppStore((s) => s.setWelcomeGuideForced)
  const setDesignPrototypeOpen = useAppStore((s) => s.setDesignPrototypeOpen)
  const updateTheme = useAppStore((s) => s.updateTheme)
  const fileRef = useRef<HTMLInputElement>(null)
  const [now] = useState(() => new Date())
  const [section, setSection] = useState<null | 'aspetto' | 'dati' | 'sync' | 'altre'>(null)
  const [backupMsg, setBackupMsg] = useState('')
  const [lastBackup, setLastBackup] = useState(() => getLastBackupAt())
  const [backupBusy, setBackupBusy] = useState(false)
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')
  const [notifMsg, setNotifMsg] = useState('')
  const [notifPerm, setNotifPerm] = useState(() => notificationPermission())
  const [packBusy, setPackBusy] = useState(false)
  const [packMsg, setPackMsg] = useState('')
  const [fullBusy, setFullBusy] = useState(false)
  const [fullMsg, setFullMsg] = useState('')
  const [fullProgress, setFullProgress] = useState(0)
  const [aiProbeBusy, setAiProbeBusy] = useState(false)
  const [aiProbeMsg, setAiProbeMsg] = useState('')
  const [voiceMsg, setVoiceMsg] = useState('')
  const voiceTestingRef = useRef(false)
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark())

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    setSystemDark(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])

  // Esito visibile di «Prova la voce»: prima il tocco non diceva nulla.
  useEffect(
    () =>
      subscribeNarration((state) => {
        if (!voiceTestingRef.current) return
        if (state === 'loading') setVoiceMsg('Preparo la voce…')
        else if (state === 'speaking') setVoiceMsg('La voce sta parlando: se la senti, funziona.')
        else if (state === 'paused') setVoiceMsg('Voce in pausa. Tocca «Riprendi» per continuare la prova.')
        else if (state === 'idle') {
          voiceTestingRef.current = false
          setVoiceMsg((prev) =>
            prev.includes('sta parlando') || prev.includes('pausa')
              ? 'Prova finita. Se hai sentito la voce, è tutto a posto; se non hai sentito niente, controlla volume e connessione e riprova.'
              : 'La voce non è partita. Controlla volume e connessione, poi riprova.',
          )
        }
      }),
    [],
  )
  const [bibleStats, setBibleStats] = useState({
    chaptersIndexed: 0,
    chaptersLocal: 0,
    versesCached: 0,
    totalChapters: TOTAL_BIBLE_CHAPTERS,
    complete: false,
  })
  const fullAbortRef = useRef<AbortController | null>(null)
  const language = settings.language

  function patchAi(partial: Partial<AiSettings>) {
    updateSettings({
      ai: {
        provider: settings.ai?.provider || 'free',
        geminiApiKey: settings.ai?.geminiApiKey || '',
        geminiApiKeys: settings.ai?.geminiApiKeys || [],
        geminiModel: settings.ai?.geminiModel || 'gemini-3.1-flash-lite',
        groqApiKey: settings.ai?.groqApiKey || '',
        groqApiKeys: settings.ai?.groqApiKeys || [],
        openRouterApiKey: settings.ai?.openRouterApiKey || '',
        openRouterApiKeys: settings.ai?.openRouterApiKeys || [],
        syncAcrossDevices: settings.ai?.syncAcrossDevices === true,
        ...partial,
      },
      openAi: undefined,
    })
  }

  async function refreshBibleStats() {
    const stats = await getOfflineBibleStats(language)
    setBibleStats(stats)
  }

  useEffect(() => {
    void refreshBibleStats()
  }, [language])

  function moveNav(view: AppView, dir: -1 | 1) {
    const order = [...settings.navOrder]
    const idx = order.indexOf(view)
    const next = idx + dir
    if (idx < 0 || next < 0 || next >= order.length) return
    ;[order[idx], order[next]] = [order[next], order[idx]]
    updateSettings({ navOrder: order })
  }

  async function exportBackup() {
    setBackupMsg('')
    try {
      const result = await shareOrDownloadBackup()
      if (result.cancelled) {
        setBackupMsg('Salvataggio annullato: nessun file creato.')
        return
      }
      setLastBackup(getLastBackupAt())
      setBackupMsg(
        result.shared
          ? `Copia di sicurezza pronta: ${result.filename}. L’hai salvata dove hai scelto nel foglio di condivisione (per esempio in File).`
          : `Copia di sicurezza scaricata: ${result.filename}. Su iPhone la trovi in File, nella cartella Download.`,
      )
    } catch (e) {
      setBackupMsg(toSimpleError(e, 'Copia di sicurezza non riuscita. Riprova tra poco.'))
    }
  }

  async function importBackup(file: File | null) {
    if (!file) return
    setBackupBusy(true)
    setBackupMsg('')
    try {
      const backup = await readBackupFile(file)
      const when = backup.exportedAt
        ? new Date(backup.exportedAt).toLocaleString('it-IT')
        : 'data sconosciuta'
      // Una copia vuota non sostituisce (e non unisce) niente: prima
      // azzerava tutto senza dire che conteneva 0 elementi.
      if (backupItemCount(backup) === 0) {
        setBackupMsg(EMPTY_BACKUP_MESSAGE)
        return
      }
      const contents = describeBackupContents(backup)
      if (importMode === 'replace') {
        const current = buildBackup()
        const currentCount = backupItemCount(current)
        const currentText =
          currentCount === 0
            ? 'Su questo dispositivo ora non ci sono elementi salvati.'
            : `Su questo dispositivo ora ci sono ${currentCount} elementi: ${describeBackupContents(current).replace(/^Contiene \d+ elementi?: /, '')} Verranno cancellati e sostituiti con quelli della copia.`
        const ok = await confirmInApp({
          title: 'Sostituire tutti i dati?',
          message: `Copia di sicurezza del ${when}. ${contents} ${currentText} Questa azione non si può annullare.`,
          confirmLabel: 'Sostituisci',
          danger: true,
        })
        if (!ok) {
          setBackupMsg('Importazione annullata.')
          return
        }
        applyBackup(backup)
        setBackupMsg('Copia di sicurezza importata. I dati sono stati sostituiti.')
      } else {
        const ok = await confirmInApp({
          title: 'Unire la copia di sicurezza ai tuoi dati?',
          message: `Copia di sicurezza del ${when}. ${contents} Verrà unita ai dati di questo dispositivo, senza cancellare niente. Se un elemento è presente in entrambi, resta la versione più recente.`,
          confirmLabel: 'Unisci',
        })
        if (!ok) {
          setBackupMsg('Importazione annullata.')
          return
        }
        mergeBackup(backup)
        setBackupMsg('Copia di sicurezza unita. I dati locali e quelli del file sono stati combinati.')
      }
    } catch (e) {
      setBackupMsg(toSimpleError(e, 'Importazione non riuscita. Controlla di aver scelto la copia di sicurezza di questa app.'))
    } finally {
      setBackupBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function enableNotifications() {
    setNotifMsg('')
    const perm = await requestNotificationPermission()
    setNotifPerm(perm)
    if (perm === 'granted') {
      setNotifMsg('Promemoria di sistema attivati per studi e obiettivi in scadenza.')
    } else if (perm === 'denied') {
      setNotifMsg('Permesso negato dal browser. Puoi riattivarlo nelle impostazioni del sito.')
    } else if (perm === 'unsupported') {
      setNotifMsg('Questo browser non supporta le notifiche.')
    } else {
      setNotifMsg('Permesso non ancora concesso.')
    }
  }

  return (
    <div className="stack settings-simple">
      <div className="page-head">
        <h1 className="page-title">Impostazioni</h1>
      </div>
      {section === null ? (
        <>
          <section className="panel" aria-label="Guida di benvenuto">
            <h2>Guida di benvenuto</h2>
            <p className="muted">
              Tre schermate semplici: Studia, Prepara, Ritrova. Da lì puoi anche
              scegliere quali sezioni tenere accese.
            </p>
            <button
              type="button"
              className="btn discreto"
              onClick={() => setWelcomeGuideForced(true)}
            >
              Rivedi la guida
            </button>
          </section>
          <nav className="settings-list" aria-label="Categorie delle impostazioni">
            <button type="button" className="settings-entry" onClick={() => setSection('aspetto')}>
              <span>
                <strong>Aspetto</strong>
                <span className="muted">Tema, grandezza del testo, lettura serale</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="settings-entry" onClick={() => setSection('dati')}>
              <span>
                <strong>I tuoi dati</strong>
                <span className="muted">Copia di sicurezza, Cestino, versioni salvate</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="settings-entry" onClick={() => setSection('sync')}>
              <span>
                <strong>Sincronizzazione</strong>
                <span className="muted">I tuoi dati su tutti i dispositivi</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="settings-entry" onClick={() => setSection('altre')}>
              <span>
                <strong>Altre impostazioni</strong>
                <span className="muted">Di solito non serve toccarle: motore AI e chiavi, funzioni, lingua</span>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          </nav>
          <HowItWorks
            steps={[
              'Qui cambi solo come si comporta l’app. I tuoi studi non si toccano.',
              'Ogni scelta si salva da sola su questo dispositivo.',
              'Se qualcosa non ti convince, puoi sempre tornare indietro da qui.',
            ]}
          />
        </>
      ) : (
        <>
          <div>
            <button type="button" className="btn discreto settings-back" onClick={() => setSection(null)}>
              ‹ Tutte le impostazioni
            </button>
            <h2 className="settings-section-title">
              {section === 'aspetto'
                ? 'Aspetto'
                : section === 'dati'
                  ? 'I tuoi dati'
                  : section === 'sync'
                    ? 'Sincronizzazione'
                    : 'Altre impostazioni'}
            </h2>
          </div>
          {section === 'aspetto' && (
            <section className="panel">
          <section className="study-settings-section">
            <div className="section-head">
              <div>
                <h2 id="settings-look">Tema</h2>
                <p className="muted">Temi curati, sempre leggibili. «Automatico» segue Chiaro/Scuro del telefono. Tocca per provare.</p>
                {resolveEvening(settings.theme.eveningMode, now) && (
                  <p className="muted" role="status">
                    Ora è attiva la <strong>lettura serale</strong>, che copre i
                    colori del tema. Tocca un tema per usarlo subito: la lettura
                    serale si spegne e i colori cambiano a schermo. Puoi
                    riaccenderla qui sotto, in «Lettura serale».
                  </p>
                )}
              </div>
            </div>
            <div className="theme-cards" role="radiogroup" aria-label="Tema">
              {(() => {
                const active = settings.theme.preset === 'automatico'
                const resolved = systemDark ? CALM_THEMES[2] : CALM_THEMES[0]
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`theme-card${active ? ' active' : ''}`}
                    onClick={() =>
                      updateTheme({
                        preset: 'automatico',
                        ...(resolveEvening(settings.theme.eveningMode, now)
                          ? { eveningMode: 'mai' as const }
                          : {}),
                        primary: resolved.palette.primary,
                        secondary: resolved.palette.secondary,
                        accent: resolved.palette.accent,
                        background: resolved.palette.background,
                        surface: resolved.palette.surface,
                        text: resolved.palette.text,
                        muted: resolved.palette.muted,
                      })
                    }
                  >
                    <span className="theme-preview theme-preview-auto" aria-hidden="true">
                      <span className="theme-preview-half" style={{ background: CALM_THEMES[0].palette.background }} />
                      <span className="theme-preview-half" style={{ background: CALM_THEMES[2].palette.background }} />
                    </span>
                    <span className="theme-card-name">Automatico{active ? ' · attivo' : ''}</span>
                    <span className="theme-card-desc">
                      Segue Chiaro/Scuro del telefono. Ora il telefono è in {systemDark ? 'Scuro' : 'Chiaro'}, quindi l’app è in {systemDark ? 'Scuro' : 'Chiaro'}.
                    </span>
                  </button>
                )
              })()}
              {CALM_THEMES.map((theme) => {
                const active = settings.theme.preset === theme.id
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`theme-card${active ? ' active' : ''}`}
                    onClick={() =>
                      updateTheme({
                        preset: theme.id,
                        // Se la lettura serale è attiva copre i colori del
                        // tema: toccare un tema deve cambiarli subito a
                        // schermo, quindi la lettura serale si spegne
                        // (l'avviso sopra lo dice prima del tocco).
                        ...(resolveEvening(settings.theme.eveningMode, now)
                          ? { eveningMode: 'mai' as const }
                          : {}),
                        primary: theme.palette.primary,
                        secondary: theme.palette.secondary,
                        accent: theme.palette.accent,
                        background: theme.palette.background,
                        surface: theme.palette.surface,
                        text: theme.palette.text,
                        muted: theme.palette.muted,
                      })
                    }
                  >
                    <span
                      className="theme-preview"
                      style={{ background: theme.palette.background }}
                      aria-hidden="true"
                    >
                      <span
                        className="theme-preview-card"
                        style={{ background: theme.palette.surface }}
                      >
                        <span
                          className="theme-preview-line"
                          style={{ background: theme.palette.text }}
                        />
                        <span
                          className="theme-preview-line short"
                          style={{ background: theme.palette.muted }}
                        />
                        <span
                          className="theme-preview-btn"
                          style={{
                            background: theme.palette.accent,
                            color: theme.palette.onAccent,
                          }}
                        >
                          Avanti
                        </span>
                      </span>
                    </span>
                    <span className="theme-card-name">
                      {theme.label}
                      {active ? ' · attivo' : ''}
                    </span>
                    <span className="theme-card-desc">{theme.description}</span>
                  </button>
                )
              })}
            </div>
            <div className="grid-3" style={{ marginTop: '0.5rem' }}>
              <div className="field">
                <label htmlFor="settings-density">Spazio tra le schede</label>
                <select
                  id="settings-density"
                  value={settings.theme.density}
                  onChange={(e) =>
                    updateTheme({ density: e.target.value as typeof settings.theme.density })
                  }
                >
                  <option value="comoda">Tanto spazio</option>
                  <option value="media">Normale</option>
                  <option value="compatta">Poco spazio</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="settings-text-scale">Grandezza del testo</label>
                <select
                  id="settings-text-scale"
                  value={settings.theme.textScale || 'normale'}
                  onChange={(e) =>
                    updateTheme({ textScale: e.target.value as NonNullable<typeof settings.theme.textScale> })
                  }
                >
                  <option value="normale">Normale</option>
                  <option value="grande">Grande</option>
                  <option value="molto-grande">Molto grande</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="settings-evening">Lettura serale</label>
                <select
                  id="settings-evening"
                  value={settings.theme.eveningMode || 'automatico'}
                  onChange={(e) =>
                    updateTheme({
                      eveningMode: e.target.value as NonNullable<typeof settings.theme.eveningMode>,
                    })
                  }
                >
                  <option value="automatico">Automatico (dalle 20:00)</option>
                  <option value="mai">Mai</option>
                  <option value="sempre">Sempre</option>
                </select>
                <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
                  {eveningLabel(
                    settings.theme.eveningMode,
                    resolveEvening(settings.theme.eveningMode, now),
                  )}{' '}
                  Colori scuri e caldi, testo più grande e sessione senza distrazioni.
                </p>
              </div>
            </div>
          </section>
            </section>
          )}
          {section === 'dati' && (
            <>
      <details className="panel study-options settings-sub">
        <summary>Copia di sicurezza (backup)</summary>
        <div className="stack settings-sub-body">
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <h2 id="settings-data">Copia di sicurezza degli studi</h2>
        </div>
        {lastBackup && <p className="muted">Ultima copia salvata · {new Date(lastBackup).toLocaleString('it-IT')}</p>}
        <p className="lede">
          Salva una copia di sicurezza (backup) di studi, diario, decisioni e
          impostazioni, in un unico file. Tienila al sicuro: ti serve se cambi
          telefono o se qualcosa va storto.
        </p>
        <p className="muted">
          <strong>Le chiavi AI, la chiave di sincronizzazione e il token iCloud non
          sono nella copia</strong>: restano solo su questo dispositivo. Se ripristini
          la copia su un telefono nuovo, dovrai reinserirli in Impostazioni. Se la
          ripristini su questo telefono, le chiavi già presenti restano come sono.
          Le copie vecchie che contenevano le chiavi si possono ancora importare.
        </p>
        <div className="field">
          <label htmlFor="settings-import-mode">Modalità importazione</label>
          <select
            id="settings-import-mode"
            value={importMode}
            onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
          >
            <option value="merge">Unisci (consigliato): aggiunge senza cancellare niente</option>
            <option value="replace">Sostituisci: cancella tutto e mette la copia salvata</option>
          </select>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn accent" type="button" onClick={() => void exportBackup()}>
            <Download size={16} /> Salva / condividi copia di sicurezza
          </button>
          <button
            className="btn secondary"
            type="button"
            disabled={backupBusy}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} />{' '}
            {backupBusy
              ? 'Importo…'
              : importMode === 'merge'
                ? 'Importa e unisci'
                : 'Importa e sostituisci'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => void importBackup(e.target.files?.[0] || null)}
          />
        </div>
        {backupMsg && (
          <p className="muted" style={{ margin: '0.65rem 0 0' }}>
            {backupMsg}
          </p>
        )}
      </section>

        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Cestino</summary>
        <div className="stack settings-sub-body">
      <TrashPanel />
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Versioni salvate</summary>
        <div className="stack settings-sub-body">
      <SyncSimplePanel part="versions" />
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Bibbia senza rete</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2 id="settings-offline">Bibbia senza rete</h2>
            <p className="lede">
              Scarica la Bibbia su questo dispositivo.
              Così le Scritture si aprono anche senza rete.
              Puoi scaricarla tutta, oppure solo i libri più usati.
            </p>
            <p className="muted">
              Salvati: {bibleStats.chaptersIndexed} / {bibleStats.totalChapters} capitoli
              {bibleStats.complete ? ' (Bibbia completa)' : ''}. Capitoli aperti di recente:{' '}
              {getCachedChapterCount()}. Scritture aperte di recente: {getCachedVerseCount()}.
            </p>
            {fullBusy && (
              <div className="bible-download-progress" aria-live="polite">
                <div className="bible-download-bar">
                  <span style={{ width: `${Math.round(fullProgress * 100)}%` }} />
                </div>
                <p className="muted" style={{ margin: '0.45rem 0 0' }}>
                  {fullMsg || 'Scarico…'}
                </p>
              </div>
            )}
            <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.75rem' }}>
              <button
                className="btn accent"
                type="button"
                disabled={fullBusy || packBusy || !navigator.onLine}
                onClick={() => {
                  void (async () => {
                    const ctrl = new AbortController()
                    fullAbortRef.current = ctrl
                    setFullBusy(true)
                    setFullProgress(0)
                    setFullMsg('Collegamento a wol.jw.org…')
                    try {
                      const result = await downloadFullOfflineBible({
                        language,
                        concurrency: 2,
                        signal: ctrl.signal,
                        onProgress: (info) => {
                          setFullProgress(info.ratio)
                          setFullMsg(
                            `${Math.round(info.ratio * 100)}% · ${info.done}/${info.total} · ${info.label}`,
                          )
                        },
                      })
                      await refreshBibleStats()
                      if (ctrl.signal.aborted) {
                        setFullMsg(
                          `Interrotto: ${result.chapters} nuovi, ${result.skipped} già presenti, ${result.failed} errori.`,
                        )
                      } else {
                        setFullMsg(
                          `Bibbia salvata: ${result.chapters} nuovi capitoli · ${result.skipped} già presenti · ${result.failed} errori · obiettivo ${TOTAL_BIBLE_CHAPTERS} capitoli.`,
                        )
                      }
                    } catch (e) {
                      setFullMsg(toSimpleError(e, 'Scaricamento non riuscito. Controlla la connessione e riprova.'))
                    } finally {
                      fullAbortRef.current = null
                      setFullBusy(false)
                      void refreshBibleStats()
                    }
                  })()
                }}
              >
                <Download size={16} />{' '}
                {fullBusy
                  ? 'Scarico tutta la Bibbia…'
                  : bibleStats.complete
                    ? 'Aggiorna tutta la Bibbia'
                    : 'Scarica tutta la Bibbia'}
              </button>
              {fullBusy && (
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => fullAbortRef.current?.abort()}
                >
                  <Square size={16} /> Interrompi
                </button>
              )}
              <button
                className="btn secondary"
                type="button"
                disabled={packBusy || fullBusy || !navigator.onLine}
                onClick={() => {
                  void (async () => {
                    setPackBusy(true)
                    setPackMsg('Scarico…')
                    try {
                      const { chapters } = await downloadOfflineBiblePack({
                        language,
                        maxChaptersPerBook: 8,
                        onProgress: (r, label) =>
                          setPackMsg(`${Math.round(r * 100)}% · ${label}`),
                      })
                      setPackMsg(`Pacchetto frequente: ${chapters} capitoli salvati.`)
                      await refreshBibleStats()
                    } catch (e) {
                      setPackMsg(toSimpleError(e, 'Scaricamento non riuscito. Controlla la connessione e riprova.'))
                    } finally {
                      setPackBusy(false)
                    }
                  })()
                }}
              >
                <BookOpen size={16} /> {packBusy ? 'Scarico…' : 'Solo pacchetto frequente'}
              </button>
              <button
                className="btn ghost"
                type="button"
                disabled={fullBusy || packBusy || bibleStats.chaptersIndexed === 0}
                onClick={async () => {
                  const ok = await confirmInApp({
                    title: 'Eliminare la Bibbia senza rete?',
                    message: 'La copia salvata su questo dispositivo verrà eliminata. Per leggere le Scritture servirà di nuovo la rete, finché non la scarichi ancora.',
                    confirmLabel: 'Elimina',
                    danger: true,
                  })
                  if (!ok) return
                  void (async () => {
                    await clearOfflineBible(language)
                    setFullMsg('Bibbia senza rete eliminata.')
                    setPackMsg('')
                    await refreshBibleStats()
                  })()
                }}
              >
                Elimina Bibbia senza rete
              </button>
            </div>
            {!navigator.onLine && (
              <p className="network-need-hint" style={{ marginTop: '0.65rem' }}>
                Serve connessione per scaricare da wol.jw.org / jw.org.
              </p>
            )}
            {!fullBusy && fullMsg && (
              <p className="muted" style={{ margin: '0.65rem 0 0' }}>
                {fullMsg}
              </p>
            )}
            {packMsg && (
              <p className="muted" style={{ margin: '0.65rem 0 0' }}>
                {packMsg}
              </p>
            )}
            <p className="muted" style={{ margin: '0.75rem 0 0', fontSize: '0.85rem' }}>
              Fonte: wol.jw.org (Traduzione del Nuovo Mondo, edizione per lo studio). Circa{' '}
              {TOTAL_BIBLE_CHAPTERS} capitoli; il download completo può richiedere alcuni minuti.
            </p>
          </section>
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Dati locali</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2>Dati locali</h2>
            <p className="muted">
              I tuoi dati restano su questo dispositivo, in uno spazio grande e sicuro. Non serve nessun account.
            </p>
            <button
              className="btn danger"
              type="button"
              onClick={async () => {
                const ok = await confirmInApp({
                  title: 'Cancellare tutti i dati locali?',
                  message: 'Verrà cancellato tutto ciò che l’app tiene su questo dispositivo: studi, Quaderno, diario, decisioni, Cestino, versioni salvate, registrazioni audio dei discorsi, Bibbia scaricata, impostazioni e chiavi inserite. Non si può annullare: se ti serve, prima salva una copia di sicurezza in un file. Le copie già sincronizzate su altri dispositivi o iCloud non vengono toccate.',
                  confirmLabel: 'Cancella tutto',
                  danger: true,
                })
                if (!ok) return
                void (async () => {
                  await clearOfflineBible().catch(() => undefined)
                  await clearAllLocalData({
                    clearMainState: () => clearAppState('studio-personale-jw-v1'),
                  })
                  window.location.reload()
                })()
              }}
            >
              Cancella tutti i dati locali
            </button>
            <p className="muted" style={{ margin: '0.55rem 0 0' }}>
              Cancella anche il Cestino, le versioni salvate, le registrazioni
              audio dei discorsi e la Bibbia scaricata su questo dispositivo.
            </p>
          </section>
        </div>
      </details>
            </>
          )}
          {section === 'sync' && <SyncSimplePanel part="sync" />}
          {section === 'altre' && (
            <>
      <details className="panel study-options settings-sub">
        <summary>Motore AI, chiavi e voce</summary>
        <div className="stack">
          <section className="study-settings-section">
            <h2 id="settings-ai">Motore AI</h2>
            <p className="lede">
              Qui scegli l’aiuto intelligente dell’app.
              Serve per riassunti, domande e trascrizioni.
              Senza chiavi, l’app prova comunque i servizi gratuiti.
            </p>
            <div className="field">
              <label htmlFor="ai-provider">Servizio AI preferito</label>
              <select
                id="ai-provider"
                value={settings.ai?.provider || 'free'}
                onChange={(e) => patchAi({ provider: e.target.value as AiProviderPref })}
              >
                {AI_PROVIDER_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="gemini-key">Gemini — chiave principale</label>
              <input
                id="gemini-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="AIza…"
                value={settings.ai?.geminiApiKey || ''}
                onChange={(e) => patchAi({ geminiApiKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="gemini-keys-extra">Gemini — altre chiavi</label>
              <textarea
                id="gemini-keys-extra"
                rows={2}
                autoComplete="off"
                spellCheck={false}
                placeholder="Una AIza… per riga"
                value={(settings.ai?.geminiApiKeys || []).join('\n')}
                onChange={(e) => patchAi({ geminiApiKeys: parseKeysText(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="gemini-model">Modello Gemini</label>
              <select
                id="gemini-model"
                value={supportedGeminiModel(settings.ai?.geminiModel)}
                onChange={(e) => patchAi({ geminiModel: e.target.value as GeminiModelPref })}
              >
                {GEMINI_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="groq-key">Groq — chiave (testo e trascrizione audio)</label>
              <input
                id="groq-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="gsk_…"
                value={settings.ai?.groqApiKey || ''}
                onChange={(e) => patchAi({ groqApiKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="groq-keys-extra">Groq — altre chiavi</label>
              <textarea
                id="groq-keys-extra"
                rows={2}
                autoComplete="off"
                spellCheck={false}
                placeholder="Una gsk_… per riga"
                value={(settings.ai?.groqApiKeys || []).join('\n')}
                onChange={(e) => patchAi({ groqApiKeys: parseKeysText(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="openrouter-key">OpenRouter — chiave (modelli :free)</label>
              <input
                id="openrouter-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-or-…"
                value={settings.ai?.openRouterApiKey || ''}
                onChange={(e) => patchAi({ openRouterApiKey: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="openrouter-keys-extra">OpenRouter — altre chiavi</label>
              <textarea
                id="openrouter-keys-extra"
                rows={2}
                autoComplete="off"
                spellCheck={false}
                placeholder="Una sk-or-… per riga"
                value={(settings.ai?.openRouterApiKeys || []).join('\n')}
                onChange={(e) => patchAi({ openRouterApiKeys: parseKeysText(e.target.value) })}
              />
            </div>
            <label className="row list-item" style={{ cursor: 'pointer', marginTop: '0.5rem' }}>
              <input
                type="checkbox"
                checked={settings.ai?.syncAcrossDevices === true}
                onChange={(e) => patchAi({ syncAcrossDevices: e.target.checked })}
              />
              <span>
                Sincronizza chiavi AI tra dispositivi (iPhone, iPad, …)
                <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>
                  Di solito le chiavi restano solo su questo dispositivo, dentro il browser.
                  Se accendi questa opzione, le chiavi viaggiano con la sincronizzazione e
                  arrivano sugli altri tuoi dispositivi: comodo, ma chi ha la tua chiave di
                  sincronizzazione o un tuo dispositivo sbloccato potrebbe usarle. Lasciala
                  spenta se preferisci tenerle solo qui.
                </span>
              </span>
            </label>
            {(() => {
              const cap = estimateTranscribeCapacity(settings.ai)
              return (
                <div style={{ marginTop: '0.75rem' }}>
                  <p className="muted" style={{ margin: '0 0 0.35rem' }}>
                    Obiettivo trascrizione: <strong>{cap.target} min</strong>/giorno · stima attuale{' '}
                    <strong>~{cap.minutes} min</strong>
                    {cap.geminiKeys || cap.groqKeys
                      ? ` (Gemini ×${cap.geminiKeys}, Groq ×${cap.groqKeys})`
                      : ''}
                  </p>
                  <div
                    className="bible-download-bar"
                    aria-label={`Capacità trascrizione ${Math.round(cap.ratio * 100)}%`}
                    style={{ maxWidth: 420 }}
                  >
                    <span style={{ width: `${Math.round(cap.ratio * 100)}%` }} />
                  </div>
                  <p className="muted" style={{ margin: '0.45rem 0 0' }}>
                    {cap.tip}
                  </p>
                </div>
              )
            })()}
            <p className="muted" style={{ margin: '0.65rem 0 0' }}>
              Per i testi l’app prova in ordine: Gemini, Groq, OpenRouter, poi il servizio gratuito. Trascrizione lunga (fino a{' '}
              {estimateTranscribeCapacity(settings.ai).target} min): prima Groq, poi Gemini, con
              ripresa automatica. Chiavi:{' '}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                Gemini
              </a>
              {' · '}
              <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">
                Groq
              </a>
              {' · '}
              <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
                OpenRouter
              </a>
              .
            </p>
            <div className="row" style={{ marginTop: '0.75rem', flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn secondary"
                type="button"
                disabled={aiProbeBusy}
                onClick={() => {
                  setAiProbeBusy(true)
                  setAiProbeMsg('')
                  void probeAiEngine()
                    .then((r) => {
                      setAiProbeMsg(
                        r.ok
                          ? `Funziona — motore «${r.engine}»: ${r.text.slice(0, 80)}`
                          : `Non funziona ancora: ${r.text.slice(0, 220)}`,
                      )
                    })
                    .catch((e) => {
                      setAiProbeMsg(toSimpleError(e, 'Prova AI non riuscita. Controlla le chiavi e riprova.'))
                    })
                    .finally(() => setAiProbeBusy(false))
                }}
              >
                {aiProbeBusy ? 'Verifica…' : 'Prova AI'}
              </button>
            </div>
            {aiProbeMsg ? (
              <p className="muted" style={{ margin: '0.5rem 0 0' }}>
                {aiProbeMsg}
              </p>
            ) : null}
          </section>

          <section className="study-settings-section">
            <h2>Voce narrativa</h2>
            <p className="lede">
              Ascolta riassunti e riflessioni con una voce calda.
              Con la rete usa la voce migliore.
              Senza rete usa la voce del telefono.
            </p>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="narration-engine">Motore</label>
                <select
                  id="narration-engine"
                  value={settings.narrationEngine || 'neural'}
                  onChange={(e) =>
                    updateSettings({
                      narrationEngine: e.target.value as NarrationEnginePref,
                    })
                  }
                >
                  <option value="neural">Narrativa neurale (consigliata)</option>
                  <option value="device">Solo voce del dispositivo</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="narration-voice">Voce</label>
                <select
                  id="narration-voice"
                  value={settings.narrationVoice || 'isabella'}
                  onChange={(e) =>
                    updateSettings({
                      narrationVoice: e.target.value as NarrationVoicePref,
                    })
                  }
                  disabled={(settings.narrationEngine || 'neural') === 'device'}
                >
                  {NARRATION_VOICES.filter((v) =>
                    settings.language === 'E' ? v.language === 'E' : v.language === 'I',
                  ).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div
              className="row"
              style={{ marginTop: '0.75rem', flexWrap: 'wrap', gap: 8 }}
              onClick={() => {
                if (!speechNarrationSupported()) {
                  setVoiceMsg('Voce non disponibile su questo dispositivo/browser.')
                  return
                }
                voiceTestingRef.current = true
                setVoiceMsg('Preparo la voce…')
              }}
            >
              <NarrateButton
                text={
                  settings.language === 'E'
                    ? 'This is a warm narrative voice for personal Bible study summaries and reflections.'
                    : 'Questa è una voce narrativa calda e chiara, pensata per ascoltare riassunti e riflessioni dello studio personale.'
                }
                label="Prova la voce"
              />
            </div>
            <p className="muted" role="status" aria-live="polite" style={{ margin: '0.5rem 0 0' }}>
              {voiceMsg || (speechNarrationSupported() ? 'Tocca «Prova la voce»: qui sotto ti dico se parte.' : 'Voce non disponibile su questo dispositivo/browser.')}
            </p>
          </section>

        </div>
      </details>

      <details className="panel study-options settings-sub">
        <summary>Funzioni attive</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2>Funzionalità attive</h2>
            <div className="grid-2">
              {FEATURE_KEYS.map((key) => (
                <label
                  key={key}
                  className="row list-item"
                  style={{ cursor: key === 'impostazioni' ? 'default' : 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={key === 'impostazioni' ? true : settings.features[key]}
                    disabled={key === 'impostazioni'}
                    onChange={(e) => {
                      if (key === 'impostazioni') return
                      updateSettings({
                        features: { ...settings.features, [key]: e.target.checked },
                      })
                    }}
                  />
                  <span>
                    {featureLabel(key)}
                    {key === 'impostazioni' ? ' (sempre attiva)' : ''}
                  </span>
                </label>
              ))}
            </div>
          </section>
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Ordine del menu</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2>Ordine delle sezioni</h2>
            <p className="muted">Il menu ha 5 voci uguali ovunque: Oggi, Studia, Quaderno, Prepara e Altro. L’ordine vale all’interno dei gruppi.</p>
            <p className="muted">Riordina le sezioni dell’app</p>
            <div className="list">
              {settings.navOrder.map((view, index) => (
                <div className="list-item row" key={view} style={{ justifyContent: 'space-between' }}>
                  <strong>{VIEW_LABELS[view]}</strong>
                  <div className="row">
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={index === 0}
                      aria-label={`Sposta ${VIEW_LABELS[view]} su${index === 0 ? ' (già prima)' : ''}`}
                      onClick={() => moveNav(view, -1)}
                    >
                      Su
                    </button>
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={index === settings.navOrder.length - 1}
                      aria-label={`Sposta ${VIEW_LABELS[view]} giù${index === settings.navOrder.length - 1 ? ' (già ultima)' : ''}`}
                      onClick={() => moveNav(view, 1)}
                    >
                      Giù
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Personalizzazione</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2>Identità dell’app</h2>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="settings-brand">Nome dell’app</label>
                <input
                  id="settings-brand"
                  value={settings.brandName}
                  onChange={(e) => updateSettings({ brandName: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="settings-language">Lingua jw.org</label>
                <select
                  id="settings-language"
                  value={settings.language}
                  onChange={(e) => updateSettings({ language: e.target.value as 'I' | 'E' })}
                >
                  <option value="I">Italiano</option>
                  <option value="E">English</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="settings-tagline">Frase sotto il nome</label>
              <input
                id="settings-tagline"
                value={settings.tagline}
                onChange={(e) => updateSettings({ tagline: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="settings-method-notes">Note sul metodo di studio</label>
              <textarea
                id="settings-method-notes"
                value={settings.studyMethodNotes}
                onChange={(e) => updateSettings({ studyMethodNotes: e.target.value })}
              />
            </div>
          </section>
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Promemoria</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section">
            <h2 id="settings-notifications">Promemoria</h2>
            <p className="lede">
              L’app ti avvisa già qui dentro per studi e obiettivi in scadenza.
              Se vuoi, attiva anche gli avvisi del telefono.
              Funzionano mentre l’app è aperta.
            </p>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn accent"
                type="button"
                disabled={notifPerm === 'granted' || notifPerm === 'unsupported'}
                onClick={() => void enableNotifications()}
              >
                <Bell size={16} />{' '}
                {notifPerm === 'granted' ? 'Notifiche attive' : 'Attiva notifiche di sistema'}
              </button>
            </div>
            {notifMsg && (
              <p className="muted" style={{ margin: '0.65rem 0 0' }}>
                {notifMsg}
              </p>
            )}
          </section>
        </div>
      </details>
      <details className="panel study-options settings-sub">
        <summary>Prototipo del nuovo aspetto</summary>
        <div className="stack settings-sub-body">
          <section className="study-settings-section" aria-label="Prototipo del nuovo aspetto">
            <h2>Prototipo del nuovo aspetto</h2>
            <p className="muted">
              Cinque schermate nuove da guardare e giudicare: Oggi, Studia,
              Quaderno, Prepara e Altro. È solo un’anteprima: non cambia
              nulla nei tuoi studi e si esce quando vuoi.
            </p>
            <button
              type="button"
              className="btn discreto"
              onClick={() => setDesignPrototypeOpen(true)}
            >
              Guarda il prototipo
            </button>
          </section>
        </div>
      </details>
            </>
          )}
        </>
      )}
      <p className="muted" style={{ textAlign: 'center', margin: '0.5rem 0 0' }}>
        Studio Personale JW · Versione {APP_VERSION}
      </p>
    </div>
  )
}

function featureLabel(key: keyof FeatureFlags) {
  switch (key) {
    case 'home':
      return 'Oggi'
    case 'argomenti':
      return 'Argomenti'
    case 'sessione':
      return 'Sessione'
    case 'studio':
      return 'Quaderno'
    case 'diario':
      return 'Diario'
    case 'pdfJwpub':
      return 'PDF → EPUB'
    case 'videoStudio':
      return 'Video → studio'
    case 'salvati':
      return 'Da leggere'
    case 'lettureBibbia':
      return 'Letture Bibbia'
    case 'ministero':
      return 'Ministero'
    case 'discorso':
      return 'Discorso'
    case 'decisioni':
      return 'Decisioni'
    case 'obiettiviDecisioni':
      return 'Obiettivi'
    case 'assistente':
      return 'Assistente'
    case 'impostazioni':
      return 'Impostazioni'
    case 'recentJwFeed':
      return 'Video recenti jw.org'
    case 'schedule':
      return 'Programma di studio'
  }
}
