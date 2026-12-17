import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BookOpenText, Compass, Ellipsis, Flame, NotebookPen, PlayCircle } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { CloudSyncPanel } from '../components/CloudSyncPanel'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { ReviewPanel } from '../components/ReviewPanel'
import { ScheduleNextStudy } from '../components/ScheduleNextStudy'
import { SectionProgress } from '../components/SectionProgress'
import { getBibleReadingStatus, sortBibleReadingPlans } from '../lib/bibleReadingGuide'
import { fetchLatestVideos, type LatestMediaItem } from '../lib/jwApi'
import {
  SESSION_STEPS,
  computeStreak,
  dailyEncouragement,
  sessionsThisWeek,
  sessionStepIndexes,
} from '../lib/progress'
import { countDueReviewCards } from '../lib/review'
import { pathProgress } from '../lib/studyPaths'
import { pickFocusTopic } from '../lib/studyFlow'
import {
  italianDayLabel,
  italianWhenLabel,
  listTodaySteps,
  syncSentence,
  type NextStep,
} from '../lib/todayStep'
import { getCloudSyncState, subscribeCloudSync } from '../lib/cloudSync'
import { getICloudSyncState, subscribeICloudSync } from '../lib/icloud/sync'
import { useAppStore } from '../store/useAppStore'
import type { AppView } from '../types'
import { toSimpleError } from '../lib/simpleError'
import { backupReminderDue, getLastBackupAt, shareOrDownloadBackup } from '../lib/backup'

/** Rimuove residui markdown (es. `**`) dai titoli salvati. */
function plainText(value: string): string {
  return value
    .replace(/\*{1,3}/g, '')
    .replace(/_{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function HomeView() {
  const settings = useAppStore((s) => s.settings)
  const topics = useAppStore((s) => s.topics)
  const logs = useAppStore((s) => s.sessionLogs)
  const schedules = useAppStore((s) => s.schedules)
  const readingPlans = useAppStore((s) => s.bibleReadingPlans)
  const openBibleReadingPlan = useAppStore((s) => s.openBibleReadingPlan)
  const sessionDraft = useAppStore((s) => s.sessionDraft)
  const setView = useAppStore((s) => s.setView)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const openNotebookTopic = useAppStore((s) => s.openNotebookTopic)
  const activeTopicId = useAppStore((s) => s.activeTopicId)
  const decisions = useAppStore((s) => s.decisions)
  const setActiveDecision = useAppStore((s) => s.setActiveDecision)
  const reviewProgress = useAppStore((s) => s.reviewProgress)
  const studyPaths = useAppStore((s) => s.studyPaths)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncState, getCloudSyncState)
  const icloudSync = useSyncExternalStore(subscribeICloudSync, getICloudSyncState, getICloudSyncState)
  const startSession = useAppStore((s) => s.startSession)
  const [latest, setLatest] = useState<LatestMediaItem[]>([])
  const [feedError, setFeedError] = useState('')
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [homeMoreOpen, setHomeMoreOpen] = useState(false)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri il programma, così lo studio cercato si vede.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'programma' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setScheduleOpen(true)
    setHomeMoreOpen(true)
  }
  const [backupMsg, setBackupMsg] = useState('')
  const [backupSnoozed, setBackupSnoozed] = useState(() => {
    try {
      const until = Number(localStorage.getItem('jw-backup-reminder-snooze') || 0)
      return Number.isFinite(until) && until > Date.now()
    } catch {
      return false
    }
  })
  const hasData = topics.length > 0 || logs.length > 0 || decisions.length > 0
  const [now] = useState(() => new Date())
  const showBackupReminder = !backupSnoozed && backupReminderDue(getLastBackupAt(), now, hasData)
  async function saveBackupNow() {
    try {
      const result = await shareOrDownloadBackup()
      if (result.cancelled) {
        setBackupMsg('Salvataggio annullato: nessun file creato.')
        return
      }
      setBackupMsg(
        result.shared
          ? `Copia di sicurezza salvata dove hai scelto (${result.filename}).`
          : `Copia di sicurezza scaricata (${result.filename}). Su iPhone la trovi in File, nella cartella Download.`,
      )
      setBackupSnoozed(true)
    } catch {
      setBackupMsg('Non sono riuscito a creare la copia di sicurezza. Riprova da Impostazioni → I tuoi dati → Copia di sicurezza.')
    }
  }
  function snoozeBackupReminder() {
    try {
      localStorage.setItem('jw-backup-reminder-snooze', String(Date.now() + 7 * 24 * 60 * 60 * 1000))
    } catch {
      /* Vale solo per questa apertura. */
    }
    setBackupSnoozed(true)
  }

  const streak = useMemo(() => computeStreak(logs), [logs])
  const weekCount = useMemo(() => sessionsThisWeek(logs), [logs])
  const nextSchedule = useMemo(
    () =>
      [...schedules]
        .filter((s) => new Date(s.startsAt).getTime() > now.getTime())
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0],
    [schedules, now],
  )
  const focusTopic = pickFocusTopic(topics)
  const readingPlan = settings.features.lettureBibbia !== false
    ? sortBibleReadingPlans(readingPlans).find((plan) => getBibleReadingStatus(plan).next)
    : undefined
  const canResumeSession = sessionDraft && settings.features.sessione !== false
  const readingStatus = readingPlan && getBibleReadingStatus(readingPlan)
  const sessionSteps = sessionStepIndexes(sessionDraft?.mode)
  const sessionStepTitle = sessionDraft && SESSION_STEPS[sessionSteps[sessionDraft.step]]?.title
  const reviewDue = useMemo(
    () => countDueReviewCards(logs, reviewProgress, now),
    [logs, reviewProgress, now],
  )
  // Prossima tappa del primo percorso settimanale non finito.
  const pathStep = useMemo(() => {
    for (const path of studyPaths) {
      const next = pathProgress(path).next
      if (next) {
        return {
          pathId: path.id,
          pathTitle: path.title,
          stepTitle: next.title,
          stepGoal: next.goal,
          topicId: path.topicId,
        }
      }
    }
    return null
  }, [studyPaths])

  // Un solo prossimo passo; tutto il resto, senza doppioni, sta in
  // «Altre cose di oggi». Il ripasso ha già il suo pannello qui sotto,
  // quindi non viene ripetuto nella lista.
  const todaySteps = listTodaySteps({
    now,
    sessionDraft: canResumeSession && sessionDraft
      ? {
          topicId: sessionDraft.topicId,
          goal: sessionDraft.goal,
          practice: sessionDraft.practice,
          step: sessionDraft.step,
          stepsTotal: sessionSteps.length,
          stepTitle: sessionStepTitle || undefined,
        }
      : null,
    schedules,
    decisions,
    readingPlan: readingPlan && readingStatus ? { id: readingPlan.id, title: readingPlan.title, label: readingStatus.label } : null,
    reviewDue,
    pathStep,
    topics,
    focusTopic,
    features: settings.features,
  })
  const nextStep = todaySteps[0]
  const otherSteps = todaySteps.slice(1).filter((step) => step.kind !== 'ripasso')
  const syncText = syncSentence({
    cloud: {
      enabled: settings.cloudSync?.enabled === true && settings.cloudSync?.consent === true,
      status: cloudSync.status,
      lastSyncedAt: cloudSync.lastSyncedAt,
    },
    icloud: {
      enabled: settings.iCloud?.enabled === true,
      status: icloudSync.status,
      lastSyncedAt: icloudSync.lastSyncedAt,
    },
  })

  const openStep = (step: NextStep) => {
    if (step.kind === 'riprendi-sessione') setView('sessione')
    else if (step.kind === 'studio-oggi' || step.kind === 'argomento') startSession(step.topicId)
    else if (step.kind === 'tappa-percorso') startSession(step.topicId, 'completa', step.seedGoal)
    else if (step.kind === 'decisione-da-rivedere' && step.decisionId) {
      setActiveDecision(step.decisionId)
      setView('decisioni')
    } else if (step.kind === 'lettura' && step.readingPlanId) openBibleReadingPlan(step.readingPlanId)
    else if (step.kind === 'ripasso') {
      document.getElementById('oggi-ripasso')?.scrollIntoView({ block: 'start' })
    } else if (step.kind === 'pratica' && step.topicId) {
      // Atterra sulla scheda Pratiche di quell'argomento, non sugli Obiettivi.
      openNotebookTopic(step.topicId, 'pratiche')
    } else setView('argomenti')
  }

  // Le 4 porte sono scorciatoie chiare: ogni porta mostra le sue
  // sezioni e ognuna apre proprio quella sezione, non sempre la prima.
  const f = settings.features
  const activeTopic = topics.find((t) => t.id === activeTopicId)
  const homeDoors: Array<{
    id: string
    label: string
    detail: string
    icon: typeof BookOpenText
    links: Array<{ label: string; view: AppView }>
  }> = [
    {
      id: 'studia',
      label: 'Studia',
      detail: 'Sessione guidata, letture bibliche e argomenti',
      icon: BookOpenText,
      links: [
        ...(f.sessione !== false ? [{ label: 'Sessione', view: 'sessione' as AppView }] : []),
        ...(f.lettureBibbia !== false ? [{ label: 'Letture Bibbia', view: 'lettureBibbia' as AppView }] : []),
        ...(f.argomenti ? [{ label: 'Argomenti', view: 'argomenti' as AppView }] : []),
      ],
    },
    {
      id: 'quaderno',
      label: 'Quaderno',
      detail: activeTopic
        ? `Ora aperto: ${plainText(activeTopic.title)}`
        : 'I tuoi argomenti, obiettivi e riflessioni',
      icon: NotebookPen,
      links: f.studio ? [{ label: 'Apri il Quaderno', view: 'studio' as AppView }] : [],
    },
    {
      id: 'prepara',
      label: 'Prepara',
      detail: 'Ministero, discorso, decisioni e obiettivi',
      icon: Compass,
      links: [
        ...(f.ministero !== false ? [{ label: 'Ministero', view: 'ministero' as AppView }] : []),
        ...(f.discorso !== false ? [{ label: 'Discorso', view: 'discorso' as AppView }] : []),
        ...(f.decisioni ? [{ label: 'Decisioni', view: 'decisioni' as AppView }] : []),
        ...(f.obiettiviDecisioni !== false ? [{ label: 'Obiettivi', view: 'obiettiviDecisioni' as AppView }] : []),
      ],
    },
    {
      id: 'altro',
      label: 'Altro',
      detail: 'Diario, da leggere, video, assistente e impostazioni',
      icon: Ellipsis,
      links: [
        ...(f.diario !== false ? [{ label: 'Diario', view: 'diario' as AppView }] : []),
        ...(f.salvati !== false ? [{ label: 'Da leggere', view: 'salvati' as AppView }] : []),
        ...(f.videoStudio !== false ? [{ label: 'Video', view: 'videoStudio' as AppView }] : []),
        ...(f.assistente ? [{ label: 'Assistente', view: 'assistente' as AppView }] : []),
        { label: 'Impostazioni', view: 'impostazioni' as AppView },
      ],
    },
  ]

  useEffect(() => {
    if (!settings.features.recentJwFeed) return
    let cancelled = false
    fetchLatestVideos(settings.language)
      .then((items) => {
        if (!cancelled) setLatest(items.slice(0, 6))
      })
      .catch((e) => {
        if (!cancelled) setFeedError(toSimpleError(e, 'Video recenti non disponibili in questo momento. Riprova più tardi.'))
      })
    return () => {
      cancelled = true
    }
  }, [settings.language, settings.features.recentJwFeed])

  const scheduleAlreadyListed = todaySteps.some(
    (step) => step.scheduleId && step.scheduleId === nextSchedule?.id,
  )
  const showOtherThings =
    otherSteps.length > 0 || Boolean(nextSchedule && !scheduleAlreadyListed) || Boolean(logs[0])

  return (
    <div className="stack home-simple">
      <div className="page-head">
        <h1 className="page-title">Oggi</h1>
        <AltroMenu ariaLabel="Altro: altre azioni in Oggi">
          <button type="button" onClick={() => void saveBackupNow()}>Salva / condividi copia di sicurezza</button>
          <button type="button" onClick={() => setView('diario')}>Apri Diario</button>
          {settings.features.argomenti && (
            <button type="button" onClick={() => setView('argomenti')}>Scegli un argomento</button>
          )}
          <button type="button" onClick={() => setView('impostazioni')}>Impostazioni</button>
        </AltroMenu>
      </div>
      <section className="section panel today-step" aria-label="Il prossimo passo di oggi">
        <p className="section-kicker">Il prossimo passo</p>
        <h2>{nextStep.title}</h2>
        <p className="lede">{nextStep.detail}</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn accent" type="button" onClick={() => openStep(nextStep)}>
            <PlayCircle size={16} /> {nextStep.actionLabel}
          </button>
        </div>
        <p className="encourage">{dailyEncouragement()}</p>
        <div className="meta-line">
          {streak > 0 && (
            <span className="streak-mark">
              <Flame size={15} /> Serie di {streak === 1 ? '1 giorno' : `${streak} giorni`}
            </span>
          )}
          <span>{weekCount === 1 ? '1 sessione questa settimana' : `${weekCount} sessioni questa settimana`}</span>
          <span>{syncText}</span>
        </div>
      </section>

      {(showBackupReminder || backupMsg) && (
        <p className="backup-line" role="status">
          {backupMsg ? (
            <span>{backupMsg}</span>
          ) : (
            <>
              <span>È da un po' che non salvi una copia di sicurezza (backup): tutti i tuoi studi in un unico file.</span>
              <button className="btn discreto" type="button" onClick={() => void saveBackupNow()}>
                Salva / condividi copia di sicurezza
              </button>
              <button className="btn discreto" type="button" onClick={snoozeBackupReminder}>
                Non ora
              </button>
            </>
          )}
        </p>
      )}

      <div id="oggi-ripasso">
        <ReviewPanel />
      </div>

      {showOtherThings && (
        <section className="section panel today-other" aria-label="Altre cose di oggi">
          <h2>Altre cose di oggi</h2>
          <div className="list">
            {otherSteps.map((step) => (
              <div className="list-item today-other-item" key={step.key}>
                <div>
                  <strong>{step.title}</strong>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>{step.detail}</p>
                </div>
                <button
                  className="btn secondary small"
                  type="button"
                  onClick={() => openStep(step)}
                >
                  {step.actionLabel}
                </button>
              </div>
            ))}
            {nextSchedule && !scheduleAlreadyListed && (
              <div className="list-item today-other-item">
                <div>
                  <strong>Prossimo studio programmato</strong>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                    {plainText(nextSchedule.title)} · {italianWhenLabel(new Date(nextSchedule.startsAt), now)}
                    {nextSchedule.topicTitle ? ` · ${plainText(nextSchedule.topicTitle)}` : ''}
                  </p>
                </div>
                <button
                  className="btn discreto small"
                  type="button"
                  onClick={() => { setScheduleOpen(true); setHomeMoreOpen(true) }}
                >
                  Programma
                </button>
              </div>
            )}
            {logs[0] && (
              <div className="list-item today-other-item">
                <div>
                  <strong>Ultima sessione</strong>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                    {plainText(logs[0].topicTitle) || 'Sessione'} · {logs[0].minutesSpent} min
                    {' · '}
                    {italianDayLabel(new Date(logs[0].completedAt), now)}
                    {plainText(logs[0].highlight || logs[0].gratitude || logs[0].goal || '')
                      ? ` · ${plainText(logs[0].highlight || logs[0].gratitude || logs[0].goal || '')}`
                      : ''}
                  </p>
                </div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {logs[0].topicId && (
                    <button
                      className="btn discreto small"
                      type="button"
                      onClick={() => setActiveTopic(logs[0].topicId)}
                    >
                      Apri Quaderno
                    </button>
                  )}
                  <button
                    className="btn discreto small"
                    type="button"
                    onClick={() => setView('diario')}
                  >
                    Diario
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="section panel home-doors" aria-label="Da dove vuoi partire">
        <h2>Da dove vuoi partire?</h2>
        <p className="lede">Tutto parte da Oggi. Ogni porta mostra le sue sezioni: tocca quella che cerchi.</p>
        <div className="home-doors-grid">
          {homeDoors.filter((door) => door.links.length > 0).map((door) => {
            const Icon = door.icon
            return (
              <div key={door.id} className="home-door">
                <Icon size={22} aria-hidden />
                <strong>{door.label}</strong>
                <span>{door.detail}</span>
                <div className="row home-door-links">
                  {door.links.map((link) => (
                    <button
                      key={link.view}
                      type="button"
                      className="chip"
                      onClick={() => setView(link.view)}
                    >
                      {link.label}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        <p className="muted home-doors-note">
          Cerchi qualcosa di preciso? Usa «Cerca in tutta l'app» qui sopra: trova
          argomenti, sessioni, decisioni, discorsi, ministero, video e programmi.
        </p>
      </section>

      <details
        className="home-more"
        open={homeMoreOpen}
        onToggle={(e) => setHomeMoreOpen((e.target as HTMLDetailsElement).open)}
      >
        <summary>Altro: programma e video recenti</summary>
        <div className="stack home-more-body">
          <details
            className="section panel study-options"
            open={scheduleOpen}
            onToggle={(e) => setScheduleOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary>Programma il prossimo studio</summary>
            <ScheduleNextStudy
              topicId={focusTopic?.id || null}
              topicTitle={focusTopic?.title || ''}
              defaultTitle={focusTopic ? `Studio: ${focusTopic.title}` : 'Prossimo studio personale'}
            />
          </details>

          <SectionProgress section="home" />
          <CloudSyncPanel compact />

          {settings.features.recentJwFeed && (
            <section className="section panel">
              <div className="section-head">
                <div>
                  <p className="section-kicker">jw.org</p>
                  <h2>Video recenti</h2>
                  <p className="lede">Materiale aggiornato da aprire sul sito o in JW Library</p>
                </div>
              </div>
              {feedError && (
                <p className="muted" style={{ marginTop: 0 }}>
                  {feedError.includes('non disponibile in questa anteprima')
                    ? 'Video non caricabili in questa copia di prova. Sul sito pubblicato funzionano normalmente.'
                    : feedError}
                </p>
              )}
              <div className="grid-3">
                {latest.map((item) => (
                  <article key={item.guid} className="media-card list-item">
                    {item.image ? (
                      <img className="media-thumb" src={item.image} alt="" loading="lazy" />
                    ) : (
                      <div className="media-thumb" />
                    )}
                    <strong>{item.title}</strong>
                    <span className="muted">{item.duration}</span>
                    <JwOpenButtons
                      url={item.url}
                      lank={item.lank}
                      language={settings.language}
                      compact
                    />
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </details>

      <p className="footnote">
        App non affiliata a jw.org. I contenuti collegati appartengono a{' '}
        <a href="https://www.jw.org/" target="_blank" rel="noreferrer">
          jw.org
        </a>
        .
      </p>
    </div>
  )
}
