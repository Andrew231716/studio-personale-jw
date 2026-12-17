import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BookOpenText, Compass, Ellipsis, Flame, NotebookPen, PlayCircle } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { CloudSyncPanel } from '../components/CloudSyncPanel'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { ReviewPanel } from '../components/ReviewPanel'
import { ScheduleNextStudy } from '../components/ScheduleNextStudy'
import { SectionProgress } from '../components/SectionProgress'
import { getBibleReadingStatus, sortBibleReadingPlans } from '../lib/bibleReadingGuide'
import { formatScheduleLabel } from '../lib/calendar'
import { fetchLatestVideos, type LatestMediaItem } from '../lib/jwApi'
import {
  SESSION_STEPS,
  computeStreak,
  dailyEncouragement,
  sessionsThisWeek,
  studiedToday,
  sessionStepIndexes,
} from '../lib/progress'
import { pickFocusTopic } from '../lib/studyFlow'
import { pickNextStep, syncSentence } from '../lib/todayStep'
import { getCloudSyncState, subscribeCloudSync } from '../lib/cloudSync'
import { getICloudSyncState, subscribeICloudSync } from '../lib/icloud/sync'
import { useAppStore } from '../store/useAppStore'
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
  const decisions = useAppStore((s) => s.decisions)
  const setActiveDecision = useAppStore((s) => s.setActiveDecision)
  const cloudSync = useSyncExternalStore(subscribeCloudSync, getCloudSyncState, getCloudSyncState)
  const icloudSync = useSyncExternalStore(subscribeICloudSync, getICloudSyncState, getICloudSyncState)
  const startSession = useAppStore((s) => s.startSession)
  const [latest, setLatest] = useState<LatestMediaItem[]>([])
  const [feedError, setFeedError] = useState('')
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri il programma, così lo studio cercato si vede.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'programma' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setScheduleOpen(true)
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
          ? `Backup salvato dove hai scelto (${result.filename}).`
          : `Backup scaricato (${result.filename}). Su iPhone lo trovi in File, nella cartella Download.`,
      )
      setBackupSnoozed(true)
    } catch {
      setBackupMsg('Non sono riuscito a creare il backup. Riprova da Impostazioni → I tuoi dati → Backup.')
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
  const todayDone = useMemo(() => studiedToday(logs), [logs])
  const nextSchedule = useMemo(
    () =>
      [...schedules]
        .filter((s) => new Date(s.startsAt).getTime() > Date.now())
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0],
    [schedules],
  )
  const focusTopic = pickFocusTopic(topics)
  const readingPlan = settings.features.lettureBibbia !== false
    ? sortBibleReadingPlans(readingPlans).find((plan) => getBibleReadingStatus(plan).next)
    : undefined
  const canResumeSession = sessionDraft && settings.features.sessione !== false
  const readingStatus = readingPlan && getBibleReadingStatus(readingPlan)
  const sessionSteps = sessionStepIndexes(sessionDraft?.mode)
  const sessionStepTitle = sessionDraft && SESSION_STEPS[sessionSteps[sessionDraft.step]]?.title
  const nextStep = pickNextStep({
    sessionDraft: canResumeSession && sessionDraft
      ? { topicId: sessionDraft.topicId, goal: sessionDraft.goal, step: sessionDraft.step, stepsTotal: sessionSteps.length, stepTitle: sessionStepTitle || undefined }
      : null,
    schedules,
    decisions,
    readingPlan: readingPlan && readingStatus ? { id: readingPlan.id, title: readingPlan.title, label: readingStatus.label } : null,
    topics,
    focusTopic,
    features: settings.features,
  })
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
  const openNextStep = () => {
    if (nextStep.kind === 'riprendi-sessione') setView('sessione')
    else if (nextStep.kind === 'studio-oggi' || nextStep.kind === 'argomento') startSession(nextStep.topicId)
    else if (nextStep.kind === 'decisione-da-rivedere' && nextStep.decisionId) {
      setActiveDecision(nextStep.decisionId)
      setView('decisioni')
    } else if (nextStep.kind === 'lettura' && nextStep.readingPlanId) openBibleReadingPlan(nextStep.readingPlanId)
    else if (nextStep.kind === 'pratica' && nextStep.topicId) setActiveTopic(nextStep.topicId)
    else setView('argomenti')
  }

  // Oggi è la porta unica: da qui si parte, le sezioni sono approfondimenti.
  // Ogni porta apre la prima sezione attiva del gruppo; se un gruppo è
  // tutto disattivato in Impostazioni, la porta non compare.
  const f = settings.features
  const homeDoors = [
    {
      id: 'studia',
      label: 'Studia',
      detail: 'Sessione guidata, letture bibliche e argomenti',
      icon: BookOpenText,
      view: f.sessione !== false ? 'sessione' : f.lettureBibbia !== false ? 'lettureBibbia' : f.argomenti ? 'argomenti' : null,
    },
    {
      id: 'quaderno',
      label: 'Quaderno',
      detail: 'I tuoi argomenti, obiettivi e riflessioni',
      icon: NotebookPen,
      view: f.studio ? 'studio' : null,
    },
    {
      id: 'prepara',
      label: 'Prepara',
      detail: 'Ministero, discorso, decisioni e obiettivi',
      icon: Compass,
      view: f.ministero !== false ? 'ministero' : f.discorso !== false ? 'discorso' : f.decisioni ? 'decisioni' : f.obiettiviDecisioni !== false ? 'obiettiviDecisioni' : null,
    },
    {
      id: 'altro',
      label: 'Altro',
      detail: 'Diario, da leggere, video, assistente e impostazioni',
      icon: Ellipsis,
      view: f.diario !== false ? 'diario' : f.salvati !== false ? 'salvati' : f.videoStudio !== false ? 'videoStudio' : f.assistente ? 'assistente' : 'impostazioni',
    },
  ] as const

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

  return (
    <div className="stack home-simple">
      <div className="page-head">
        <h1 className="page-title">Oggi</h1>
        <AltroMenu ariaLabel="Altro: altre azioni in Home">
          <button type="button" onClick={() => void saveBackupNow()}>Salva / condividi backup</button>
          <button type="button" onClick={() => setView('diario')}>Apri Diario</button>
          {settings.features.argomenti && (
            <button type="button" onClick={() => setView('argomenti')}>Scegli un argomento</button>
          )}
          <button type="button" onClick={() => setView('impostazioni')}>Impostazioni</button>
        </AltroMenu>
      </div>
      <section className="section panel today-step" aria-label="Il prossimo passo di oggi">
        <h2>{nextStep.title}</h2>
        <p className="lede">{nextStep.detail}</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn accent" type="button" onClick={openNextStep}>
            <PlayCircle size={16} /> {nextStep.actionLabel}
          </button>
        </div>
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
              <span>È da un po' che non salvi un backup, la copia dei tuoi studi in un file.</span>
              <button className="btn discreto" type="button" onClick={() => void saveBackupNow()}>
                Salva / condividi backup
              </button>
              <button className="btn discreto" type="button" onClick={snoozeBackupReminder}>
                Non ora
              </button>
            </>
          )}
        </p>
      )}

      <ReviewPanel />

      <section className="section panel home-doors" aria-label="Da dove vuoi partire">
        <h2>Da dove vuoi partire?</h2>
        <p className="lede">Tutto parte da Oggi. Scegli una porta: dentro trovi le sezioni.</p>
        <div className="home-doors-grid">
          {homeDoors.filter((door) => door.view).map((door) => {
            const Icon = door.icon
            return (
              <button
                key={door.id}
                type="button"
                className="home-door"
                onClick={() => door.view && setView(door.view)}
              >
                <Icon size={22} aria-hidden />
                <strong>{door.label}</strong>
                <span>{door.detail}</span>
              </button>
            )
          })}
        </div>
        <p className="muted home-doors-note">
          Cerchi qualcosa di preciso? Usa «Cerca in tutta l'app» qui sopra: trova
          argomenti, sessioni, decisioni, discorsi, ministero, video e programmi.
        </p>
      </section>

      <details className="home-more">
        <summary>Altro: programma, ultima sessione e video recenti</summary>
        <div className="stack home-more-body">
      <section className={`hero ${settings.theme.heroStyle === 'morbido' ? 'morbido' : ''}`}>
        <img className="hero-logo" src="/logo.svg" alt="" width={56} height={56} />
        <p className="hero-brand">{settings.brandName}</p>
        <p>{settings.tagline}</p>
        {(canResumeSession || readingPlan) && <h2 className="home-resume-title">Continua da dove eri</h2>}
        <div className="hero-actions study-actions">
          {canResumeSession ? (
            <button className="btn ghost" type="button" onClick={() => setView('sessione')}>
              Riprendi sessione
            </button>
          ) : readingPlan ? (
            <button className="btn ghost" type="button" onClick={() => openBibleReadingPlan(readingPlan.id)}>
              Riprendi lettura
            </button>
          ) : settings.features.sessione !== false && (
            <button className="btn ghost" type="button" onClick={() => setView('sessione')}>
              Inizia a studiare
            </button>
          )}
        </div>
        {canResumeSession && (
          <p>
            {topics.find((item) => item.id === sessionDraft.topicId)?.title || sessionDraft.goal || 'Sessione libera'}
            {' · '}Passo {sessionDraft.step + 1} di {sessionSteps.length}{sessionStepTitle ? ` · ${sessionStepTitle}` : ''}
          </p>
        )}
        {readingPlan && readingStatus && (
          <div className="stack home-reading">
            <p><strong>{plainText(readingPlan.title)}</strong> · {readingStatus.label}</p>
            {canResumeSession ? (
              <button className="btn ghost" type="button" onClick={() => openBibleReadingPlan(readingPlan.id)}>
                Riprendi lettura
              </button>
            ) : settings.features.sessione !== false && (
              <button className="btn ghost" type="button" onClick={() => setView('sessione')}>
                Inizia una sessione
              </button>
            )}
          </div>
        )}
      </section>



      <section className="section panel">
        <p className="section-kicker">Oggi</p>
        <h2>{todayDone ? 'Hai già fatto un passo' : 'Spunto di oggi'}</h2>
        <p className="encourage">{dailyEncouragement()}</p>
        <div className="meta-line">
          {streak > 0 && (
            <span className="streak-mark">
              <Flame size={15} /> Serie di {streak === 1 ? '1 giorno' : `${streak} giorni`}
            </span>
          )}
          <span>
            Questa settimana:{' '}
            <strong>
              {weekCount === 1 ? '1 sessione' : `${weekCount} sessioni`}
            </strong>
          </span>
          {nextSchedule && (
            <span>
              Prossimo: <strong>{formatScheduleLabel(nextSchedule.startsAt)}</strong>
            </span>
          )}
        </div>

        {nextSchedule && (
          <div className="focus-strip" style={{ marginBottom: '0.85rem' }}>
            <h3>{plainText(nextSchedule.title)}</h3>
            <p className="muted" style={{ margin: 0 }}>
              {formatScheduleLabel(nextSchedule.startsAt)}
              {nextSchedule.topicTitle ? ` · ${plainText(nextSchedule.topicTitle)}` : ''}
            </p>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn secondary"
                type="button"
                onClick={() => startSession(nextSchedule.topicId)}
              >
                <PlayCircle size={16} /> Inizia sessione
              </button>
              {nextSchedule.topicId && (
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() => setActiveTopic(nextSchedule.topicId)}
                >
                  Apri quaderno
                </button>
              )}
            </div>
          </div>
        )}

        {focusTopic ? (
          <div className="focus-strip">
            <h3>{plainText(focusTopic.title)}</h3>
            <p className="muted" style={{ margin: 0 }}>
              {plainText(
                focusTopic.interest ||
                  focusTopic.objectives[0] ||
                  'Pronto per una sessione guidata',
              )}
            </p>
            <div className="row">
              <button className="btn secondary" type="button" onClick={() => startSession(focusTopic.id)}>
                <PlayCircle size={16} /> Apri sessione guidata
              </button>
              <button className="btn discreto" type="button" onClick={() => setActiveTopic(focusTopic.id)}>
                Apri quaderno
              </button>
            </div>
          </div>
        ) : (
          <div className="focus-strip">
            <p className="muted" style={{ margin: 0 }}>
              Crea un argomento per iniziare con un percorso chiaro.
            </p>
            <button className="btn" type="button" onClick={() => setView('argomenti')}>
              Crea il primo argomento
            </button>
          </div>
        )}
      </section>

      <SectionProgress section="home" />
      <CloudSyncPanel compact />

      {logs[0] && (
        <section className="section panel">
          <p className="section-kicker">Ultima sessione</p>
          <h2>{plainText(logs[0].topicTitle) || 'Sessione'}</h2>
          <p className="lede">
            {logs[0].minutesSpent} min
            {plainText(logs[0].highlight || logs[0].gratitude || logs[0].goal || '')
              ? ` · ${plainText(logs[0].highlight || logs[0].gratitude || logs[0].goal || '')}`
              : ''}
          </p>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {logs[0].topicId && (
              <button
                className="btn discreto"
                type="button"
                onClick={() => setActiveTopic(logs[0].topicId)}
              >
                Apri Quaderno
              </button>
            )}
            <button
              className="btn secondary"
              type="button"
              onClick={() => startSession(logs[0].topicId)}
            >
              <PlayCircle size={16} /> Nuova sessione
            </button>
          </div>
        </section>
      )}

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
              {feedError.includes('API non disponibile')
                ? 'Video non caricabili qui: manca il server API locale. Sul sito pubblicato funzionano normalmente.'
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
