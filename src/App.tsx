import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { ViewIndex } from './components/ViewIndex'
import {
  BookMarked,
  BookOpenText,
  Bookmark,
  Captions,
  Compass,
  Ellipsis,
  FileUp,
  History,
  Home,
  ArrowLeft,
  ListChecks,
  MessageSquareText,
  MessagesSquare,
  Mic,
  NotebookPen,
  PlayCircle,
  Settings2,
  X,
} from 'lucide-react'
import { startCloudSync } from './lib/cloudSync'
import type { AppView } from './types'
import { useAppStore, VIEW_LABELS } from './store/useAppStore'
import { HomeView } from './views/HomeView'
import { OnlineStatus } from './components/OnlineStatus'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateNotice } from './components/UpdateNotice'
import { PwaInstallHint } from './components/PwaInstallHint'
import { BrandLogo } from './components/BrandLogo'
import { InAppReminders } from './components/InAppReminders'
import { StudySearch } from './components/StudySearch'
import { SessionStartDialog } from './components/SessionStartDialog'
import {
  decisionStepFor,
  landingForResult,
  landingMessage,
  notebookLandingFor,
  readingTabFor,
} from './lib/searchLanding'
import type { StudySearchResult } from './lib/studySearch'
import { resolveEvening } from './lib/eveningMode'
import { calmTheme, resolveCalmThemeId, systemPrefersDark, EVENING_PALETTE } from './lib/calmThemes'
import { navGroupForView, visibleNavGroups, type NavGroup, type NavGroupId } from './lib/navGroups'
import { WelcomeGuide } from './components/WelcomeGuide'
import { DesignPrototype } from './components/DesignPrototype'
import { hasUserData, shouldShowWelcomeGuide } from './lib/onboarding'

// Le sezioni diverse dalla Home si caricano solo quando servono: l'apertura
// dell'app su iPhone scarica molto meno. Dopo la prima visita online il
// service worker le tiene in cache, quindi funzionano anche offline; se una
// sezione non è mai stata aperta e manca la rete, mostriamo un messaggio
// chiaro invece di una schermata vuota.
function lazyView(
  label: string,
  load: () => Promise<Record<string, ComponentType>>,
  exportName: string,
) {
  // Pacchetto 8: se la sezione non si scarica senza rete, al ritorno
  // della connessione si riprova da sola (niente ricarica pagina).
  // Prima restava in errore finché non si ricaricava a mano.
  return function LazySection() {
    const [attempt, setAttempt] = useState(0)
    const failedRef = useRef(false)
    useEffect(() => {
      const onOnline = () => {
        if (!failedRef.current) return
        failedRef.current = false
        setAttempt((value) => value + 1)
      }
      window.addEventListener('online', onOnline)
      return () => window.removeEventListener('online', onOnline)
    }, [])
    const retry = () => {
      failedRef.current = false
      setAttempt((value) => value + 1)
    }
    const View = useMemo(
      () =>
        lazy(() =>
          load()
            .then((module) => ({ default: module[exportName] }))
            .catch(() => {
              failedRef.current = true
              const online = typeof navigator === 'undefined' || navigator.onLine
              return {
                default: () => (
                  <section className="panel" role="status">
                    <h2 style={{ marginTop: 0 }}>Sezione «{label}» non ancora scaricata</h2>
                    <p className="muted">
                      {online
                        ? 'La connessione c’è, ma la sezione non si è scaricata. Tocca «Riprova»: dopo la prima apertura funzionerà anche senza rete.'
                        : 'Senza rete non posso scaricarla la prima volta. Appena la connessione torna, si apre da sola: dopo funzionerà anche senza rete.'}
                    </p>
                    <button type="button" className="btn" onClick={retry}>
                      Riprova ad aprire «{label}»
                    </button>
                  </section>
                ),
              }
            }),
        ),
      // attempt: ogni nuovo tentativo ricrea il caricamento.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [attempt],
    )
    return (
      <Suspense fallback={<p className="panel" role="status">Apro «{label}»…</p>}>
        <View />
      </Suspense>
    )
  }
}

const ArgomentiView = lazyView('Argomenti', () => import('./views/ArgomentiView'), 'ArgomentiView')
const SessioneView = lazyView('Sessione', () => import('./views/SessioneView'), 'SessioneView')
const StudioView = lazyView('Quaderno', () => import('./views/StudioView'), 'StudioView')
const DiarioView = lazyView('Diario', () => import('./views/DiarioView'), 'DiarioView')
const VideoStudioView = lazyView('Video → studio', () => import('./views/VideoStudioView'), 'VideoStudioView')
const SalvatiView = lazyView('Da leggere', () => import('./views/SalvatiView'), 'SalvatiView')
const LettureBibbiaView = lazyView('Letture Bibbia', () => import('./views/LettureBibbiaView'), 'LettureBibbiaView')
const MinisteroView = lazyView('Ministero', () => import('./views/MinisteroView'), 'MinisteroView')
const DiscorsoView = lazyView('Discorso', () => import('./views/DiscorsoView'), 'DiscorsoView')
const DecisioniView = lazyView('Decisioni', () => import('./views/DecisioniView'), 'DecisioniView')
const ObiettiviDecisioniView = lazyView('Obiettivi', () => import('./views/ObiettiviDecisioniView'), 'ObiettiviDecisioniView')
const AssistenteView = lazyView('Assistente', () => import('./views/AssistenteView'), 'AssistenteView')
const ImpostazioniView = lazyView('Impostazioni', () => import('./views/ImpostazioniView'), 'ImpostazioniView')
const PdfJwpubView = lazyView('PDF → EPUB', () => import('./views/PdfJwpubView'), 'PdfJwpubView')

const ICONS: Record<AppView, typeof Home> = {
  home: Home,
  argomenti: BookOpenText,
  sessione: PlayCircle,
  studio: NotebookPen,
  diario: History,
  pdfJwpub: FileUp,
  videoStudio: Captions,
  salvati: Bookmark,
  lettureBibbia: BookMarked,
  ministero: MessagesSquare,
  discorso: Mic,
  decisioni: Compass,
  obiettiviDecisioni: ListChecks,
  assistente: MessageSquareText,
  impostazioni: Settings2,
}

// Le 5 voci del menu, uguali ovunque: Oggi · Studia · Quaderno · Prepara · Altro
const GROUP_ICONS: Record<NavGroupId, typeof Home> = {
  oggi: Home,
  studia: BookOpenText,
  quaderno: NotebookPen,
  prepara: Compass,
  altro: Ellipsis,
}

function applyTheme(
  theme: ReturnType<typeof useAppStore.getState>['settings']['theme'],
  evening: boolean,
  systemDark: boolean = systemPrefersDark(),
) {
  const root = document.documentElement
  // Tre temi curati (Chiaro, Caldo, Scuro): i vecchi colori liberi
  // vengono migrati con garbo, la lettura serale sta sopra tutto.
  const colors = evening
    ? EVENING_PALETTE
    : calmTheme(resolveCalmThemeId(theme, systemDark)).palette
  root.style.setProperty('--primary', colors.primary)
  root.style.setProperty('--secondary', colors.secondary)
  root.style.setProperty('--accent', colors.accent)
  root.style.setProperty('--bg', colors.background)
  root.style.setProperty('--surface', colors.surface)
  root.style.setProperty('--text', colors.text)
  root.style.setProperty('--muted', colors.muted)
  root.style.setProperty('--on-primary', colors.onPrimary)
  root.style.setProperty('--on-accent', colors.onAccent)
  root.style.setProperty('--primary-text', colors.primaryText)
  root.style.setProperty('--danger-text', colors.dangerText)
  root.style.setProperty('--warning-text', colors.warningText)
  // Controlli nativi (menu select, calendari, barre) coerenti col tema:
  // in Scuro/serale il telefono non deve mostrare superfici chiare.
  root.style.colorScheme =
    evening || resolveCalmThemeId(theme, systemDark) === 'scuro' ? 'dark' : 'light'
  document.body.classList.toggle('evening-mode', evening)
  root.style.setProperty('--radius', '18px')
  root.style.setProperty('--font-display', theme.fontDisplay)
  root.style.setProperty('--font-body', theme.fontBody)
  document.body.classList.remove('density-comoda', 'density-media', 'density-compatta')
  document.body.classList.add(`density-${theme.density}`)
  const scale = theme.textScale === 'molto-grande' ? '125%' : theme.textScale === 'grande' ? '112.5%' : '100%'
  root.style.fontSize = scale
}

export default function App() {
  const viewContentRef = useRef<HTMLDivElement>(null)
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const settings = useAppStore((s) => s.settings)
  const welcomeGuideForced = useAppStore((s) => s.welcomeGuideForced)
  const designPrototypeOpen = useAppStore((s) => s.designPrototypeOpen)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const hasData = useAppStore((s) =>
    hasUserData({
      topics: s.topics.length,
      decisions: s.decisions.length,
      sessionLogs: s.sessionLogs.length,
      schedules: s.schedules.length,
      savedResources: s.savedResources.length,
      bibleReadingPlans: s.bibleReadingPlans.length,
      ministryNotes: s.ministryNotes.length,
      ministryCards: s.ministryCards.length,
      studyPaths: s.studyPaths.length,
      discourseNotes: s.discourseNotes.length,
      savedVideoTranscripts: s.savedVideoTranscripts.length,
      aiMessages: s.aiMessages.length,
      hasSessionDraft: s.sessionDraft !== null,
    }),
  )
  const [hydrated, setHydrated] = useState(() => useAppStore.persist.hasHydrated())
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(null)
  const searchLanding = useAppStore((s) => s.searchLanding)
  const setSearchLanding = useAppStore((s) => s.setSearchLanding)
  const [landingFound, setLandingFound] = useState<boolean | null>(null)
  const [handledLandingRequest, setHandledLandingRequest] = useState<string | null>(null)
  if ((searchLanding?.request ?? null) !== handledLandingRequest) {
    setHandledLandingRequest(searchLanding?.request ?? null)
    setLandingFound(null)
  }
  const [now, setNow] = useState(() => new Date())
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark())
  const evening = resolveEvening(settings.theme.eveningMode, now)

  // Tema Automatico: se il telefono passa a Scuro/Chiaro, l'app segue
  // subito a schermo, senza riaprirla.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    setSystemDark(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  const quietSession = evening && view === 'sessione'

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!searchLanding || view !== searchLanding.view) return
    // La sezione potrebbe stare ancora caricando (chunk lazy) o il
    // risultato stare in un elenco chiuso: riprova per qualche secondo,
    // apri i contenitori chiusi, poi evidenzia e porta in vista.
    let tries = 0
    const timer = window.setInterval(() => {
      const element = document.getElementById(searchLanding.targetId)
      tries += 1
      if (!element && tries < 30) return
      window.clearInterval(timer)
      if (!element) {
        setLandingFound(false)
        return
      }
      let node: HTMLElement | null = element
      while (node) {
        if (node instanceof HTMLDetailsElement) node.open = true
        node = node.parentElement
      }
      document
        .querySelectorAll('.search-landing-highlight')
        .forEach((item) => item.classList.remove('search-landing-highlight'))
      element.classList.add('search-landing-highlight')
      if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1')
      element.focus({ preventScroll: true })
      element.scrollIntoView?.({ block: 'center' })
      setLandingFound(true)
    }, 100)
    return () => window.clearInterval(timer)
  }, [searchLanding, view])

  function openStudyResult(result: StudySearchResult) {
    // Ogni risultato si apre nella sua sezione, evidenziato e in vista,
    // con il messaggio «Aperto in …» qui sopra.
    const landing = landingForResult(
      result,
      `landing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    )
    const state = useAppStore.getState()
    if (result.kind === 'quaderno') {
      const topic = state.topics.find((item) => item.id === result.id)
      if (topic && topic.status !== 'completato') {
        // Scheda giusta e voce evidenziata: il contenuto cercato si vede,
        // non resta nascosto nella scheda ricordata.
        const spot = notebookLandingFor(topic, result.matchedText)
        landing.notebookTab = spot.tab
        landing.targetId = spot.targetId
        landing.viewLabel = `Quaderno · ${spot.tabLabel}`
        state.openNotebookTopic(result.id, spot.tab)
      } else {
        state.openNotebookTopic(result.id)
      }
    } else if (result.kind === 'decisione') {
      const decision = state.decisions.find((item) => item.id === result.id)
      if (decision) {
        const spot = decisionStepFor(decision, result.matchedText)
        landing.decisionStep = spot.step
        landing.viewLabel = `Decisioni · ${spot.stepLabel}`
      }
      state.setActiveDecision(result.id)
    } else if (result.kind === 'lettura') {
      const plan = state.bibleReadingPlans.find((item) => item.id === result.id)
      if (plan) {
        landing.readingTab = readingTabFor(plan, result.matchedText)
        landing.viewLabel =
          landing.readingTab === 'piano' ? 'Letture Bibbia · Piano' : 'Letture Bibbia · Leggi'
      }
    }
    else if (result.kind === 'obiettivo' && result.decisionId) {
      state.setActiveDecision(result.decisionId)
    } else if (result.kind === 'discorso') state.setActiveDiscourse(result.id)
    if (result.kind !== 'quaderno') setView(landing.view)
    setSearchLanding(landing)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    applyTheme(settings.theme, evening, systemDark)
    document.title = settings.brandName
  }, [settings.theme, settings.brandName, evening, systemDark])


  useEffect(() => {
    const boot = () => {
      void startCloudSync()
    }
    const persistor = useAppStore.persist
    if (persistor.hasHydrated()) boot()
    else return persistor.onFinishHydration(boot)
  }, [])

  // Guida di benvenuto: si decide solo dopo il caricamento dei dati,
  // così chi ha già studi non la vede mai comparire per sbaglio.
  useEffect(() => {
    const persistor = useAppStore.persist
    if (persistor.hasHydrated()) return
    return persistor.onFinishHydration(() => setHydrated(true))
  }, [])

  // Chi ha già dati: la guida conta come vista, in silenzio.
  useEffect(() => {
    if (hydrated && hasData && settings.welcomeGuideDone !== true) {
      updateSettings({ welcomeGuideDone: true })
    }
  }, [hydrated, hasData, settings.welcomeGuideDone, updateSettings])

  const showWelcomeGuide = shouldShowWelcomeGuide({
    done: settings.welcomeGuideDone,
    hasData,
    forced: welcomeGuideForced,
    hydrated,
  })

  useEffect(() => {
    setOpenGroup(null)
  }, [view])

  // Focus trap leggero sul pannello del gruppo aperto
  useEffect(() => {
    if (!openGroup) return
    const panel = document.getElementById('nav-more-panel')
    if (!panel) return
    const focusables = panel.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    )
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    first?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenGroup(null)
        document.getElementById(`nav-group-${openGroup}`)?.focus()
        return
      }
      if (e.key !== 'Tab' || focusables.length === 0) return
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [openGroup])

  const navItems = useMemo(
    () =>
      settings.navOrder.filter((key) => {
        if (key === 'home') return settings.features.home
        if (key === 'argomenti') return settings.features.argomenti
        if (key === 'sessione') return settings.features.sessione !== false
        if (key === 'studio') return settings.features.studio
        if (key === 'diario') return settings.features.diario !== false
        if (key === 'pdfJwpub') return settings.features.pdfJwpub !== false
        if (key === 'videoStudio') return settings.features.videoStudio !== false
        if (key === 'salvati') return settings.features.salvati !== false
        if (key === 'lettureBibbia') return settings.features.lettureBibbia !== false
        if (key === 'ministero') return settings.features.ministero !== false
        if (key === 'discorso') return settings.features.discorso !== false
        if (key === 'decisioni') return settings.features.decisioni
        if (key === 'obiettiviDecisioni') return settings.features.obiettiviDecisioni !== false
        if (key === 'assistente') return settings.features.assistente
        // Sempre visibile: altrimenti si può restare chiusi fuori dalle Impostazioni
        if (key === 'impostazioni') return true
        return true
      }),
    [settings.navOrder, settings.features],
  )

  const navGroups = visibleNavGroups(navItems)

  useEffect(() => {
    if (!navItems.includes(view) && navItems[0] && searchLanding?.view !== view) setView(navItems[0])
  }, [navItems, view, setView, searchLanding])

  function renderNavButton(key: AppView) {
    const Icon = ICONS[key]
    return (
      <button
        key={key}
        type="button"
        className={view === key ? 'active' : ''}
        aria-current={view === key ? 'page' : undefined}
        onClick={() => {
          setSearchLanding(null)
          setOpenGroup(null)
          setView(key)
          window.scrollTo(0, 0)
        }}
      >
        <Icon size={17} strokeWidth={2.1} aria-hidden />
        {VIEW_LABELS[key]}
      </button>
    )
  }

  function renderGroup(group: NavGroup) {
    const Icon = GROUP_ICONS[group.id]
    const isCurrent = navGroupForView(view) === group.id
    // Oggi e Quaderno hanno una sola sezione: si aprono subito.
    if (group.views.length === 1) {
      const key = group.views[0]
      return (
        <button
          key={group.id}
          type="button"
          id={`nav-group-${group.id}`}
          className={isCurrent ? 'active' : ''}
          aria-current={isCurrent ? 'page' : undefined}
          onClick={() => {
            setSearchLanding(null)
            setOpenGroup(null)
            setView(key)
            window.scrollTo(0, 0)
          }}
        >
          <Icon size={19} strokeWidth={2.1} aria-hidden />
          {group.label}
        </button>
      )
    }
    const isOpen = openGroup === group.id
    return (
      <div key={group.id} className="nav-group">
        <button
          type="button"
          id={`nav-group-${group.id}`}
          className={isCurrent || isOpen ? 'active' : ''}
          aria-expanded={isOpen}
          aria-haspopup="true"
          aria-controls={isOpen ? 'nav-more-panel' : undefined}
          onClick={() => setOpenGroup((current) => (current === group.id ? null : group.id))}
        >
          {isOpen ? (
            <X size={19} strokeWidth={2.1} aria-hidden />
          ) : (
            <Icon size={19} strokeWidth={2.1} aria-hidden />
          )}
          {group.label}
        </button>
        {isOpen && (
          <div id="nav-more-panel" className="nav-more-panel" role="dialog" aria-label={group.label}>
            <p className="nav-more-title">{group.label}</p>
            <div className="nav-more-grid">{group.views.map(renderNavButton)}</div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="app-shell">
      {showWelcomeGuide && <WelcomeGuide />}
      <SessionStartDialog />
      {designPrototypeOpen && <DesignPrototype />}
      <a className="skip-link" href="#contenuto">Salta al contenuto</a>
      <aside className="sidebar">
        <div className="brand">
          <BrandLogo size={44} withWordmark brandName={settings.brandName} />
          <div className="brand-tag">{settings.tagline}</div>
        </div>

        {/* 5 voci uguali ovunque: barra laterale su iPad/computer,
            barra in basso su iPhone (vedi CSS) */}
        <nav className="nav nav-main" aria-label="Sezioni principali">
          {navGroups.map(renderGroup)}
        </nav>
        {openGroup && (
          <button
            type="button"
            className="nav-backdrop"
            aria-label="Chiudi il menu"
            onClick={() => setOpenGroup(null)}
          />
        )}

        <div className="sidebar-foot">Contenuti da jw.org · {settings.cloudSync?.enabled && settings.cloudSync.consent ? 'salvataggio sul dispositivo e in rete' : 'salvataggio locale'}</div>
      </aside>
      <main className="main" id="contenuto" tabIndex={-1}>
        <div className="main-inner">
          <OnlineStatus />
          <UpdateNotice />
          {!quietSession && <PwaInstallHint />}
          {!quietSession && <InAppReminders />}
          {!quietSession && view !== 'home' && (
            <div className="back-to-today">
              <button
                type="button"
                className="btn discreto"
                onClick={() => { setSearchLanding(null); setView('home'); window.scrollTo(0, 0) }}
              >
                <ArrowLeft size={16} /> Torna a Oggi
              </button>
              <span className="muted">Sei in: {VIEW_LABELS[view]}</span>
            </div>
          )}
          {!quietSession && <StudySearch onOpenResult={openStudyResult} />}
          {!quietSession && searchLanding && view === searchLanding.view && (
            <div className="search-landing-banner" role="status" aria-live="polite">
              <span>{landingMessage(searchLanding, landingFound !== false)}</span>
              <button
                type="button"
                className="btn discreto small"
                onClick={() => setSearchLanding(null)}
              >
                Chiudi avviso
              </button>
            </div>
          )}
          {!quietSession && <ViewIndex area={view} scope={viewContentRef} />}
          <div className="jw-view-content" ref={viewContentRef}>
          <ErrorBoundary resetKey={view}>
          <Suspense fallback={<p className="panel" role="status">Caricamento della sezione…</p>}>
          {view === 'home' && <HomeView />}
          {view === 'argomenti' && <ArgomentiView />}
          {view === 'sessione' && <SessioneView />}
          {view === 'studio' && <StudioView />}
          {view === 'diario' && <DiarioView />}
          {view === 'pdfJwpub' && <PdfJwpubView />}
          {view === 'videoStudio' && <VideoStudioView />}
          {view === 'salvati' && <SalvatiView />}
          {view === 'lettureBibbia' && <LettureBibbiaView />}
          {view === 'ministero' && <MinisteroView />}
          {view === 'discorso' && <DiscorsoView />}
          {view === 'decisioni' && <DecisioniView />}
          {view === 'obiettiviDecisioni' && <ObiettiviDecisioniView />}
          {view === 'assistente' && <AssistenteView />}
          {view === 'impostazioni' && <ImpostazioniView />}
          </Suspense>
          </ErrorBoundary>
          </div>
        </div>
      </main>
    </div>
  )
}
