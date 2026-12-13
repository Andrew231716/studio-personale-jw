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
import type { StudySearchResult } from './lib/studySearch'
import { resolveEvening } from './lib/eveningMode'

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
  return lazy(() =>
    load()
      .then((module) => ({ default: module[exportName] }))
      .catch(() => ({
        default: () => (
          <p className="panel" role="status">
            La sezione «{label}» non è ancora stata scaricata. Quando sei online,
            ricarica la pagina per aprirla: dopo funzionerà anche senza rete.
          </p>
        ),
      })),
  )
}

const ArgomentiView = lazyView('Argomenti', () => import('./views/ArgomentiView'), 'ArgomentiView')
const SessioneView = lazyView('Sessione guidata', () => import('./views/SessioneView'), 'SessioneView')
const StudioView = lazyView('Studio', () => import('./views/StudioView'), 'StudioView')
const DiarioView = lazyView('Diario', () => import('./views/DiarioView'), 'DiarioView')
const VideoStudioView = lazyView('Video', () => import('./views/VideoStudioView'), 'VideoStudioView')
const SalvatiView = lazyView('Salvati', () => import('./views/SalvatiView'), 'SalvatiView')
const LettureBibbiaView = lazyView('Letture Bibbia', () => import('./views/LettureBibbiaView'), 'LettureBibbiaView')
const MinisteroView = lazyView('Ministero', () => import('./views/MinisteroView'), 'MinisteroView')
const DiscorsoView = lazyView('Discorso', () => import('./views/DiscorsoView'), 'DiscorsoView')
const DecisioniView = lazyView('Decisioni', () => import('./views/DecisioniView'), 'DecisioniView')
const ObiettiviDecisioniView = lazyView('Obiettivi e decisioni', () => import('./views/ObiettiviDecisioniView'), 'ObiettiviDecisioniView')
const AssistenteView = lazyView('Assistente', () => import('./views/AssistenteView'), 'AssistenteView')
const ImpostazioniView = lazyView('Impostazioni', () => import('./views/ImpostazioniView'), 'ImpostazioniView')
const PdfJwpubView = lazyView('Convertitore PDF', () => import('./views/PdfJwpubView'), 'PdfJwpubView')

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

const STUDY_NAV: AppView[] = ['sessione', 'lettureBibbia', 'argomenti']
const TOOL_GROUPS: { label: string; views: AppView[] }[] = [
  { label: 'I tuoi studi', views: ['diario', 'salvati'] },
  { label: 'Preparazione', views: ['ministero', 'discorso', 'decisioni', 'obiettiviDecisioni'] },
  { label: 'Strumenti', views: ['videoStudio', 'pdfJwpub', 'assistente', 'impostazioni'] },
]

const EVENING_COLORS = {
  primary: '#3E5C50',
  secondary: '#58796B',
  accent: '#D9B36C',
  background: '#171512',
  surface: '#24211C',
  text: '#F3EAD8',
  muted: '#C4B79E',
}

function applyTheme(
  theme: ReturnType<typeof useAppStore.getState>['settings']['theme'],
  evening: boolean,
) {
  const root = document.documentElement
  const colors = evening ? EVENING_COLORS : theme
  root.style.setProperty('--primary', colors.primary)
  root.style.setProperty('--secondary', colors.secondary)
  root.style.setProperty('--accent', colors.accent)
  root.style.setProperty('--bg', colors.background)
  root.style.setProperty('--surface', colors.surface)
  root.style.setProperty('--text', colors.text)
  root.style.setProperty('--muted', colors.muted)
  document.body.classList.toggle('evening-mode', evening)
  root.style.setProperty('--radius', `${theme.radius}px`)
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
  const [mobileMenu, setMobileMenu] = useState<'study' | 'more' | null>(null)
  const openBibleReadingPlan = useAppStore((s) => s.openBibleReadingPlan)
  const [searchTarget, setSearchTarget] = useState<{ id: string; view: AppView } | null>(null)
  const [now, setNow] = useState(() => new Date())
  const evening = resolveEvening(settings.theme.eveningMode, now)
  const quietSession = evening && view === 'sessione'

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!searchTarget || view !== searchTarget.view || view === 'lettureBibbia') return
    // La sezione potrebbe stare ancora caricando (chunk lazy): riprova
    // per qualche secondo finché l'elemento compare.
    let tries = 0
    const timer = window.setInterval(() => {
      const element = document.getElementById(searchTarget.id)
      tries += 1
      if (!element && tries < 30) return
      window.clearInterval(timer)
      if (element instanceof HTMLDetailsElement) element.open = true
      element?.focus()
      element?.scrollIntoView({ block: 'start' })
    }, 100)
    return () => window.clearInterval(timer)
  }, [searchTarget, view])

  function openStudyResult(result: StudySearchResult) {
    if (result.kind === 'lettura') {
      setSearchTarget({ view: 'lettureBibbia', id: 'reading-plan' })
      openBibleReadingPlan(result.id)
      return
    }
    const nextView = result.kind === 'quaderno' ? 'studio' : result.kind === 'sessione' ? 'diario' : 'salvati'
    if (result.kind === 'quaderno') {
      const state = useAppStore.getState()
      const topic = state.topics.find((item) => item.id === result.id)
      if (topic && topic.status !== 'completato') state.setActiveTopic(topic.id)
    }
    setView(nextView)
    setSearchTarget({ view: nextView, id: `studio-search-${result.kind}-${result.id}` })
  }

  useEffect(() => {
    applyTheme(settings.theme, evening)
    document.title = settings.brandName
  }, [settings.theme, settings.brandName, evening])

  useEffect(() => {
    const boot = () => {
      void startCloudSync()
    }
    const persistor = useAppStore.persist
    if (persistor.hasHydrated()) boot()
    else return persistor.onFinishHydration(boot)
  }, [])

  useEffect(() => {
    setMobileMenu(null)
  }, [view])

  // Focus trap leggero sul pannello «Altro» (mobile)
  useEffect(() => {
    if (!mobileMenu) return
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
        setMobileMenu(null)
        document.getElementById(mobileMenu === 'study' ? 'mobile-nav-study' : 'mobile-nav-more')?.focus()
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
  }, [mobileMenu])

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

  const studyItems = navItems.filter((key) => STUDY_NAV.includes(key))
  const moreGroups = TOOL_GROUPS.map(({ label, views }) => ({
    label,
    views: navItems.filter((key) => views.includes(key)),
  })).filter((group) => group.views.length)
  const activeGroups = mobileMenu === 'study'
    ? [{ label: 'Studia', views: studyItems }]
    : moreGroups

  useEffect(() => {
    if (!navItems.includes(view) && navItems[0] && searchTarget?.view !== view) setView(navItems[0])
  }, [navItems, view, setView, searchTarget])

  function renderNavButton(key: AppView) {
    const Icon = ICONS[key]
    return (
      <button
        key={key}
        type="button"
        className={view === key ? 'active' : ''}
        aria-current={view === key ? 'page' : undefined}
        onClick={() => {
          setSearchTarget(null)
          setMobileMenu(null)
          setView(key)
          window.scrollTo(0, 0)
        }}
      >
        <Icon size={17} strokeWidth={2.1} aria-hidden />
        {VIEW_LABELS[key]}
      </button>
    )
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#contenuto">Salta al contenuto</a>
      <aside className="sidebar">
        <div className="brand">
          <BrandLogo size={44} withWordmark brandName={settings.brandName} />
          <div className="brand-tag">{settings.tagline}</div>
        </div>

        {/* Desktop / tablet largo: tutte le voci */}
        <nav className="nav nav-desktop" aria-label="Sezioni">
          {navItems.map((key) => renderNavButton(key))}
        </nav>

        <nav className="nav nav-mobile" aria-label="Sezioni principali">
          {navItems.includes('home') && renderNavButton('home')}
          {studyItems.length > 0 && (
            <button
              type="button"
              id="mobile-nav-study"
              className={mobileMenu === 'study' || studyItems.includes(view) ? 'active' : ''}
              aria-expanded={mobileMenu === 'study'}
              aria-controls={mobileMenu === 'study' ? 'nav-more-panel' : undefined}
              onClick={() => setMobileMenu((menu) => menu === 'study' ? null : 'study')}
            >
              <BookOpenText size={17} strokeWidth={2.1} /> Studia
            </button>
          )}
          {navItems.includes('studio') && renderNavButton('studio')}
          <button
            type="button"
            id="mobile-nav-more"
            className={mobileMenu === 'more' || moreGroups.some((group) => group.views.includes(view)) ? 'active' : ''}
            aria-expanded={mobileMenu === 'more'}
            aria-controls={mobileMenu === 'more' ? 'nav-more-panel' : undefined}
            onClick={() => setMobileMenu((menu) => menu === 'more' ? null : 'more')}
          >
            {mobileMenu === 'more' ? <X size={17} strokeWidth={2.1} /> : <Ellipsis size={17} strokeWidth={2.1} />}
            Altro
          </button>
        </nav>

        {mobileMenu && (
          <div id="nav-more-panel" className="nav-more-panel" role="dialog" aria-label={mobileMenu === 'study' ? 'Studia' : 'Altre sezioni'}>
            {activeGroups.map((group) => (
              <div key={group.label} className="nav-more-group">
                <p className="nav-more-title">{group.label}</p>
                <div className="nav-more-grid">{group.views.map(renderNavButton)}</div>
              </div>
            ))}
          </div>
        )}

        <div className="sidebar-foot">Contenuti da jw.org · {settings.cloudSync?.enabled && settings.cloudSync.consent ? 'salvataggio locale e cloud' : 'salvataggio locale'}</div>
      </aside>
      <main className="main" id="contenuto" tabIndex={-1}>
        <div className="main-inner">
          <OnlineStatus />
          <UpdateNotice />
          {!quietSession && <PwaInstallHint />}
          {!quietSession && <InAppReminders />}
          {!quietSession && <StudySearch onOpenResult={openStudyResult} />}
          {!quietSession && <ViewIndex area={view} scope={viewContentRef} />}
          <div className="jw-view-content" ref={viewContentRef}>
          <ErrorBoundary resetKey={view}>
          <Suspense fallback={<p className="panel" role="status">Caricamento della sezione…</p>}>
          {view === 'home' && <HomeView />}
          {view === 'argomenti' && <ArgomentiView />}
          {view === 'sessione' && <SessioneView />}
          {view === 'studio' && <StudioView />}
          {view === 'diario' && <DiarioView key={searchTarget?.view === 'diario' ? searchTarget.id : undefined} />}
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
