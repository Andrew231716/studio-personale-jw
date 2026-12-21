import { useEffect, useMemo, useState } from 'react'
import { Archive, BookMarked, FileText, PlayCircle, RotateCcw, Trash2 } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { SimpleTabs } from '../components/SimpleFlow'
import { NOTEBOOK_TABS, notebookTabForHash, type NotebookTab } from '../lib/simpleFlows'
import { ExpandableField } from '../components/ExpandableField'
import { JwSearch } from '../components/JwSearch'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { ScriptureAssist } from '../components/ScriptureAssist'
import { SectionProgress } from '../components/SectionProgress'
import { StudyFlowGuide } from '../components/StudyFlowGuide'
import { createMessage } from '../lib/ai'
import { exportSummaryEpub, exportSummaryPdf } from '../lib/exportStudy'
import { reviseSummaryForExport } from '../lib/exportRevise'
import { findReadingNotebook } from '../lib/bibleReadingGuide'
import { uid } from '../lib/id'
import {
  activeTopics,
  archivedTopics,
  statusLabel,
  topicHasUpcomingSchedule,
} from '../lib/studyFlow'
import {
  buildStudyStructureFromMaterial,
  elaborateTopicStructure,
  mergeStudyStructureIntoTopic,
  resourceFingerprint,
} from '../lib/studyStructureAi'
import { buildTopicOnlySummary, stripPrivateFromSummary } from '../lib/studySummary'
import { AiSendNotice, ExportPrivacyOptions } from '../components/AiSendNotice'
import { useAppStore } from '../store/useAppStore'
import type { StudyResource, StudyTopic } from '../types'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus, ErrorRetry, SavedNote } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'
import { parseProgramMinutes, PROGRAM_MINUTES_MAX, PROGRAM_MINUTES_MIN } from '../lib/programMinutes'

export function StudioView() {
  const topics = useAppStore((s) => s.topics)
  const readingPlans = useAppStore((s) => s.bibleReadingPlans)
  const openBibleReadingPlan = useAppStore((s) => s.openBibleReadingPlan)
  const archiveTarget = useAppStore((s) => s.notebookArchiveTarget)
  const activeTopicId = useAppStore((s) => s.activeTopicId)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const settings = useAppStore((s) => s.settings)
  const pushAiMessage = useAppStore((s) => s.pushAiMessage)
  const setView = useAppStore((s) => s.setView)
  const startSession = useAppStore((s) => s.startSession)
  const archiveTopic = useAppStore((s) => s.archiveTopic)
  const reopenTopic = useAppStore((s) => s.reopenTopic)
  const removeTopic = useAppStore((s) => s.removeTopic)
  const sessionLogs = useAppStore((s) => s.sessionLogs)
  const schedules = useAppStore((s) => s.schedules)
  const [aiBusyKind, setAiBusyKind] = useState<
    'obiettivi' | 'riflessione' | 'risposte' | 'pratiche' | 'tutto' | 'materiale' | null
  >(null)
  const aiBusy = aiBusyKind !== null
  const [archiveMsg, setArchiveMsg] = useState('')
  const [editingTitle, setEditingTitle] = useState(false)
  // 13 · Quaderno a schede: una alla volta (Obiettivi · Domande · Pratiche + Appunti, Materiali).
  // La scheda attiva si ricorda per argomento: riaprendo il Quaderno o
  // cambiando argomento si torna alla scheda lasciata per quello.
  const notebookTabsByTopic = useAppStore((s) => s.notebookTabsByTopic)
  const setNotebookTabStore = useAppStore((s) => s.setNotebookTab)
  const [notebookTab, setNotebookTabState] = useState<NotebookTab>('obiettivi')
  const [tabTopicId, setTabTopicId] = useState<string | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [exportBusy, setExportBusy] = useState<'pdf' | 'epub' | null>(null)
  const [exportIncludePrivate, setExportIncludePrivate] = useState(false)
  const [exportAiConsent, setExportAiConsent] = useState(false)
  const [failedAction, setFailedAction] = useState<{ message: string; retry: () => void } | null>(null)
  // Archiviati pigri: chiusi non disegnano nulla; aperti, una pagina alla volta.
  const [archivedOpen, setArchivedOpen] = useState(false)
  const [openArchivedId, setOpenArchivedId] = useState<string | null>(null)
  const [visibleArchived, setVisibleArchived] = useState(LIST_PAGE_SIZE)
  const searchLanding = useAppStore((state) => state.searchLanding)
  // Voce appena aggiunta: il suo editor si apre subito, fuoco nel testo.
  const [newFieldKey, setNewFieldKey] = useState<string | null>(null)
  const [minutesDraft, setMinutesDraft] = useState<{ topicId: string; text: string } | null>(null)
  const [minutesError, setMinutesError] = useState('')

  const openList = useMemo(() => activeTopics(topics), [topics])
  const closedList = useMemo(() => archivedTopics(topics), [topics])
  const topic = useMemo(() => {
    const preferred = openList.find((t) => t.id === activeTopicId) || openList[0] || null
    return preferred
  }, [activeTopicId, openList])

  if (topic && topic.id !== tabTopicId) {
    setTabTopicId(topic.id)
    setNotebookTabState(notebookTabsByTopic[topic.id] ?? 'obiettivi')
  }
  function changeNotebookTab(tab: NotebookTab) {
    setNotebookTabState(tab)
    if (topic) setNotebookTabStore(topic.id, tab)
  }
  useEffect(() => {
    function openLinkedPanel() {
      const hash = window.location.hash
      const linkedTab = notebookTabForHash(hash)
      if (!linkedTab) return
      setNotebookTabState(linkedTab)
      const currentTopicId = useAppStore.getState().activeTopicId
      if (currentTopicId) setNotebookTabStore(currentTopicId, linkedTab)
      requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }))
    }
    openLinkedPanel()
    window.addEventListener('hashchange', openLinkedPanel)
    return () => window.removeEventListener('hashchange', openLinkedPanel)
  }, [setNotebookTabStore])

  // Se l’attivo punta a un archiviato, passa al primo argomento aperto (o nessuno).
  useEffect(() => {
    if (!activeTopicId) return
    const current = topics.find((t) => t.id === activeTopicId)
    if (!current || current.status !== 'completato') return
    if (openList[0]) setActiveTopic(openList[0].id)
    else useAppStore.setState({ activeTopicId: null })
  }, [activeTopicId, topics, openList, setActiveTopic])

  const topicSessions = useMemo(
    () => (topic ? sessionLogs.filter((s) => s.topicId === topic.id) : []),
    [sessionLogs, topic],
  )
  const originalReading = topic && readingPlans.find((plan) => findReadingNotebook(plan, topics)?.id === topic.id)
  const hasUpcoming = topicHasUpcomingSchedule(topic?.id, schedules)

  // Eliminazioni piccole: annulla per qualche secondo, niente perdite al primo tocco.
  function removeSmall(label: string, patch: Partial<StudyTopic>) {
    if (!topic) return
    const before = topic
    updateTopic(topic.id, patch)
    showUndoToast(label, () =>
      useAppStore.setState((state) => ({
        topics: state.topics.map((item) => (item.id === before.id ? before : item)),
      })),
    )
  }

  useEffect(() => {
    const targetId = archiveTarget
      || (searchLanding?.kind === 'quaderno' ? searchLanding.id : null)
    if (!targetId) return
    if (closedList.some((entry) => entry.id === targetId)) {
      setArchivedOpen(true)
      setOpenArchivedId(targetId)
      setVisibleArchived(Number.MAX_SAFE_INTEGER)
    }
    if (archiveTarget) useAppStore.setState({ notebookArchiveTarget: null })
  }, [archiveTarget, searchLanding, closedList])

  // Dalla ricerca globale: apri la scheda del Quaderno dove sta il
  // contenuto cercato (non quella ricordata), così si vede davvero.
  const [handledLandingTab, setHandledLandingTab] = useState<string | null>(null)
  useEffect(() => {
    if (searchLanding?.kind !== 'quaderno' || !searchLanding.notebookTab) return
    if (searchLanding.request === handledLandingTab) return
    if (!topic || topic.id !== searchLanding.id) return
    setHandledLandingTab(searchLanding.request)
    changeNotebookTab(searchLanding.notebookTab)
    // changeNotebookTab è stabile nei fatti (setState + store).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchLanding, topic, handledLandingTab])

  async function deleteTopicById(target: StudyTopic) {
    const ok = await confirmInApp({
      title: 'Eliminare questo argomento?',
      message: `«${target.title}» verrà eliminato, con il Quaderno e i collegamenti. Le sessioni nel Diario restano. Resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni: puoi ripristinarlo.`,
      confirmLabel: 'Elimina',
      danger: true,
    })
    if (!ok) return
    const before = useAppStore.getState()
    const snapshot = { topics: before.topics, activeTopicId: before.activeTopicId, schedules: before.schedules, decisions: before.decisions, trash: before.trash }
    const wasActive = topic?.id === target.id
    removeTopic(target.id)
    showUndoToast(`Argomento «${target.title}» eliminato.`, () => useAppStore.setState(snapshot))
    if (!wasActive) return
    const remainingOpen = activeTopics(useAppStore.getState().topics)
    if (remainingOpen[0]) setActiveTopic(remainingOpen[0].id)
    else useAppStore.setState({ activeTopicId: null })
  }

  function deleteEntireTopic() {
    if (!topic) return
    deleteTopicById(topic)
  }

  function completeAndArchive() {
    if (!topic) return
    const id = topic.id
    const next = openList.find((t) => t.id !== id) || null
    archiveTopic(id)
    if (next) setActiveTopic(next.id)
    else useAppStore.setState({ activeTopicId: null })
    setArchiveMsg('Argomento archiviato. Lo trovi sotto in Archiviati.')
    setEditingTitle(false)
  }

  async function helpElaborate(
    kind: 'obiettivi' | 'riflessione' | 'risposte' | 'pratiche' | 'tutto',
  ) {
    if (!topic || aiBusy) return
    setAiBusyKind(kind)
    setArchiveMsg('')
    setFailedAction(null)
    try {
      const structure = await elaborateTopicStructure(topic, kind)
      const patch = mergeStudyStructureIntoTopic(topic, structure)
      updateTopic(topic.id, { ...patch, status: 'in_corso' })
      pushAiMessage(
        createMessage(
          'assistant',
          structure.localReason
            ? `Bozza locale per «${topic.title}» (${kind}).`
            : `Ho aggiornato «${topic.title}» con punti ancorati al tuo materiale (${kind}).`,
        ),
      )
      setArchiveMsg(
        structure.localReason
          ? `Bozza locale inserita nel Quaderno. ${structure.localReason}`
          : 'Elaborazione AI inserita nel Quaderno, basata sul materiale e sulle note.',
      )
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Elaborazione AI non riuscita. I tuoi appunti restano come sono.'),
        retry: () => void helpElaborate(kind),
      })
    } finally {
      setAiBusyKind(null)
    }
  }

  async function addResourceAndStructure(res: StudyResource) {
    if (!topic || aiBusy) return
    const key = resourceFingerprint(res)
    if (topic.resources.some((r) => resourceFingerprint(r) === key)) {
      setArchiveMsg('Questo materiale è già nel Quaderno.')
      return
    }
    updateTopic(topic.id, {
      resources: [...topic.resources, res],
      status: 'in_corso',
    })
    await structureForResource(res)
  }

  async function structureForResource(res: StudyResource) {
    if (!topic) return
    setFailedAction(null)
    setAiBusyKind('materiale')
    setArchiveMsg('Materiale aggiunto. Creo obiettivi e domande sul contenuto…')
    try {
      const structure = await buildStudyStructureFromMaterial({
        title: res.title,
        notes: [res.notes, topic.interest, topic.transcript?.slice(0, 1500)]
          .filter(Boolean)
          .join('\n\n'),
        kind: res.kind,
        extraContext: topic.transcript?.slice(0, 4000),
      })
      const latest = useAppStore.getState().topics.find((t) => t.id === topic.id) || topic
      updateTopic(topic.id, mergeStudyStructureIntoTopic(latest, structure))
      setArchiveMsg(
        structure.localReason
          ? `Materiale aggiunto con una bozza locale. ${structure.localReason}`
          : `«${res.title}»: struttura AI creata sul contenuto del materiale.`,
      )
    } catch (e) {
      setArchiveMsg('Materiale aggiunto al Quaderno.')
      setFailedAction({
        message: `La struttura AI non è riuscita: ${toSimpleError(e, 'servizio non disponibile in questo momento.')}`,
        retry: () => void structureForResource(res),
      })
    } finally {
      setAiBusyKind(null)
    }
  }

  async function exportTopic(kind: 'pdf' | 'epub') {
    if (!topic || exportBusy) return
    setFailedAction(null)
    setExportBusy(kind)
    setArchiveMsg('Preparo il file sul telefono: l’argomento resta come hai scritto…')
    try {
      const built = buildTopicOnlySummary(topic, sessionLogs)
      // Parti private fuori dal file salvo scelta esplicita; revisione
      // solo nella copia per il file, invio AI solo con consenso:
      // l'argomento salvato non viene mai modificato dall'export.
      const draft = exportIncludePrivate ? built : stripPrivateFromSummary(built)
      const { summary, meta } = await reviseSummaryForExport(
        draft,
        'argomento',
        settings.language,
        { aiConsent: exportAiConsent },
      )
      const result = kind === 'pdf'
        ? await exportSummaryPdf(summary, { includePrivate: exportIncludePrivate })
        : await exportSummaryEpub(summary, { includePrivate: exportIncludePrivate })
      setArchiveMsg(
        result.cancelled
          ? `${result.message} L’argomento resta come hai scritto.`
          : `${meta.message} ${result.message}`,
      )
    } catch (e) {
      setArchiveMsg('')
      setFailedAction({
        message: toSimpleError(e, `File ${kind.toUpperCase()} non riuscito. I tuoi dati restano come sono.`),
        retry: () => void exportTopic(kind),
      })
    } finally {
      setExportBusy(null)
    }
  }

  async function exportArchivedTopic(target: StudyTopic, kind: 'pdf' | 'epub') {
    if (exportBusy) return
    setFailedAction(null)
    setExportBusy(kind)
    setArchiveMsg('Preparo il file sul telefono: l’argomento resta come hai scritto…')
    try {
      const built = buildTopicOnlySummary(target, sessionLogs)
      const draft = exportIncludePrivate ? built : stripPrivateFromSummary(built)
      const { summary, meta } = await reviseSummaryForExport(
        draft,
        'argomento',
        settings.language,
        { aiConsent: exportAiConsent },
      )
      const result = kind === 'pdf'
        ? await exportSummaryPdf(summary, { includePrivate: exportIncludePrivate })
        : await exportSummaryEpub(summary, { includePrivate: exportIncludePrivate })
      setArchiveMsg(
        result.cancelled
          ? `${result.message} L’argomento resta come hai scritto.`
          : `${meta.message} ${result.message}`,
      )
    } catch (e) {
      setArchiveMsg('')
      setFailedAction({
        message: toSimpleError(e, `File ${kind.toUpperCase()} non riuscito. I tuoi dati restano come sono.`),
        retry: () => void exportArchivedTopic(target, kind),
      })
    } finally {
      setExportBusy(null)
    }
  }

  const archivedSection =
    closedList.length > 0 ? (
      <details
        className="panel decision-fold"
        open={archivedOpen}
        onToggle={(e) => setArchivedOpen((e.target as HTMLDetailsElement).open)}
      >
        <summary className="decision-fold-summary">
          Argomenti completati ({closedList.length}) · Archiviati
        </summary>
        {archivedOpen && (
        <div className="decision-fold-body">
        <p className="muted" style={{ margin: '0.35rem 0 0' }}>
          Non occupano il Quaderno attivo: aprili solo se vuoi rivederli o riaprirli.
        </p>
        <div className="stack" style={{ marginTop: '0.85rem', gap: '0.65rem' }}>
          {pageOf(closedList, visibleArchived).visible.map((t) => {
            const reading = readingPlans.find((plan) => findReadingNotebook(plan, topics)?.id === t.id)
            const sessions = sessionLogs.filter((s) => s.topicId === t.id).length
            const objectives = t.objectives.filter((o) => o.trim())
            const reflections = t.reflections.filter((r) => r.prompt.trim() || r.response.trim())
            const questions = t.questions.filter((q) => q.question.trim() || q.answer.trim())
            const practices = t.practices.filter((p) => p.action.trim())
            return (
              <details
                key={t.id}
                id={`studio-search-quaderno-${t.id}`}
                tabIndex={-1}
                className="decision-fold archive-topic-fold study-jump"
                open={openArchivedId === t.id}
                onToggle={(e) =>
                  setOpenArchivedId((e.target as HTMLDetailsElement).open ? t.id : null)
                }
              >
                <summary className="decision-fold-summary">
                  <span className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>{t.title}</span>
                    <span className="badge">Archiviato</span>
                    {sessions > 0 && (
                      <span className="muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                        {sessions} sessioni
                      </span>
                    )}
                  </span>
                </summary>
                {openArchivedId === t.id && (
                <div className="decision-fold-body archive-topic-body">
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: '0.75rem' }}>
                    {reading && (
                      <button className="btn discreto small" type="button" onClick={() => openBibleReadingPlan(reading.id)}>
                        Torna al percorso biblico
                      </button>
                    )}
                    <button
                      className="btn secondary small"
                      type="button"
                      onClick={() => {
                        reopenTopic(t.id)
                        setActiveTopic(t.id)
                        setArchiveMsg(`«${t.title}» riaperto nel Quaderno.`)
                      }}
                    >
                      <RotateCcw size={14} /> Riapri nel Quaderno
                    </button>
                    <AltroMenu ariaLabel={`Altro: altre azioni per ${t.title}`}>
                      <button type="button" disabled={!!exportBusy} onClick={() => void exportArchivedTopic(t, 'pdf')}>
                        <FileText size={14} /> {exportBusy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
                      </button>
                      <button type="button" disabled={!!exportBusy} onClick={() => void exportArchivedTopic(t, 'epub')}>
                        <BookMarked size={14} /> {exportBusy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
                      </button>
                      <button type="button" className="danger" onClick={() => deleteTopicById(t)}>
                        <Trash2 size={14} /> Elimina argomento
                      </button>
                    </AltroMenu>
                  </div>
                  {t.interest.trim() && (
                    <div className="field">
                      <span className="field-label">Note</span>
                      <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                        {t.interest}
                      </p>
                    </div>
                  )}
                  {objectives.length > 0 && (
                    <div className="field">
                      <span className="field-label">Obiettivi</span>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                        {t.objectives.map((o, i) =>
                          o.trim() ? (
                            <li key={`${t.id}-o-${i}`}>
                              {o}
                              {t.objectivesDone?.[i] ? ' · raggiunto ✓' : ''}
                            </li>
                          ) : null,
                        )}
                      </ul>
                    </div>
                  )}
                  {reflections.length > 0 && (
                    <div className="field">
                      <span className="field-label">Riflessioni</span>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                        {reflections.map((r) => (
                          <li key={r.id}>
                            <strong>{r.prompt || 'Riflessione'}</strong>
                            {r.response.trim() ? (
                              <p className="muted" style={{ margin: '0.25rem 0 0', whiteSpace: 'pre-wrap' }}>
                                {r.response}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {questions.length > 0 && (
                    <div className="field">
                      <span className="field-label">Domande</span>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                        {questions.map((q) => (
                          <li key={q.id}>
                            <strong>{q.question || 'Domanda'}</strong>
                            {q.answer.trim() ? (
                              <p className="muted" style={{ margin: '0.25rem 0 0', whiteSpace: 'pre-wrap' }}>
                                {q.answer}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {practices.length > 0 && (
                    <div className="field">
                      <span className="field-label">Pratiche</span>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                        {practices.map((p) => (
                          <li key={p.id}>
                            {p.action}
                            {p.tried ? ' · provata' : ''}
                            {p.outcome.trim() ? ` — ${p.outcome}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {t.resources.length > 0 && (
                    <div className="field">
                      <span className="field-label">Materiale</span>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                        {t.resources.map((r) => (
                          <li key={r.id}>{r.title}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!t.interest.trim() &&
                    objectives.length === 0 &&
                    reflections.length === 0 &&
                    questions.length === 0 &&
                    practices.length === 0 &&
                    t.resources.length === 0 && (
                      <p className="muted" style={{ margin: 0 }}>
                        Nessun contenuto salvato in questo Quaderno.
                      </p>
                    )}
                </div>
                )}
              </details>
            )
          })}
          <ShowMoreButton
            remaining={pageOf(closedList, visibleArchived).remaining}
            label="Mostra altri archiviati"
            onShowMore={() => setVisibleArchived((count) => count + LIST_PAGE_SIZE)}
          />
        </div>
        </div>
        )}
      </details>
    ) : null

  if (!topic) {
    return (
      <div className="stack">
        <div className="page-head">
          <h1 className="page-title">Quaderno</h1>
        </div>
        <StudyFlowGuide current="studio" />
        <SectionProgress section="studio" />
        <div className="panel empty">
          Nessuno studio attivo nel Quaderno.
          <div style={{ marginTop: '0.8rem' }}>
            <button className="btn" type="button" onClick={() => setView('argomenti')}>
              Vai agli argomenti
            </button>
          </div>
        </div>
        {archiveMsg && (
          <p className="muted" style={{ margin: 0 }}>
            {archiveMsg}
          </p>
        )}
        {archivedSection}
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title">Quaderno</h1>
      </div>
      <StudyFlowGuide current="studio" />
      <SectionProgress section="studio" />
      <section id={`studio-search-quaderno-${topic.id}`} tabIndex={-1} className="panel">
        <div className="section-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="section-kicker">Argomento attivo</p>
            {editingTitle ? (
              <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                <input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  aria-label="Titolo argomento"
                  style={{ flex: 1, minWidth: 160 }}
                  autoFocus
                />
                <button
                  className="btn accent small"
                  type="button"
                  disabled={!titleDraft.trim()}
                  onClick={() => {
                    updateTopic(topic.id, { title: titleDraft.trim() })
                    setEditingTitle(false)
                  }}
                >
                  Salva
                </button>
                <button
                  className="btn secondary small"
                  type="button"
                  onClick={() => setEditingTitle(false)}
                >
                  Annulla
                </button>
              </div>
            ) : (
              <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>{topic.title}</h2>
              </div>
            )}
            <p className="lede">
              Una scheda alla volta: Obiettivi, Domande, Pratiche. Appunti e Materiali sono nelle
              altre schede qui sotto. Le sessioni finite le rivedi nel Diario.
            </p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' }}>
            <span className="badge">{statusLabel(topic.status)}</span>
            <AltroMenu ariaLabel="Altro: altre azioni nel Quaderno">
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(topic.title)
                  setEditingTitle(true)
                }}
              >
                Rinomina argomento
              </button>
              <button type="button" disabled={aiBusy} onClick={() => void helpElaborate('tutto')}>
                {aiBusyKind === 'tutto' ? 'Sto preparando…' : 'AI: struttura sul contenuto'}
              </button>
              <button type="button" disabled={aiBusy} onClick={() => void helpElaborate('obiettivi')}>
                {aiBusyKind === 'obiettivi' ? 'Sto preparando…' : 'AI: obiettivi'}
              </button>
              <button type="button" disabled={aiBusy} onClick={() => void helpElaborate('riflessione')}>
                {aiBusyKind === 'riflessione' ? 'Sto preparando…' : 'AI: riflessioni'}
              </button>
              <button type="button" disabled={aiBusy} onClick={() => void helpElaborate('risposte')}>
                {aiBusyKind === 'risposte' ? 'Sto preparando…' : 'AI: domande'}
              </button>
              <button type="button" disabled={aiBusy} onClick={() => void helpElaborate('pratiche')}>
                {aiBusyKind === 'pratiche' ? 'Sto preparando…' : 'AI: pratiche'}
              </button>
              <button type="button" onClick={() => setView('diario')}>
                <BookMarked size={16} /> Diario{topicSessions.length > 0 ? ` (${topicSessions.length})` : ''}
              </button>
              <button type="button" disabled={!!exportBusy} onClick={() => void exportTopic('pdf')}>
                <FileText size={16} /> {exportBusy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
              </button>
              <button type="button" disabled={!!exportBusy} onClick={() => void exportTopic('epub')}>
                <BookMarked size={16} /> {exportBusy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
              </button>
              <button
                type="button"
                disabled={hasUpcoming}
                title={hasUpcoming ? 'Hai altri giorni programmati: togli gli eventi o lascialo attivo' : undefined}
                onClick={completeAndArchive}
              >
                <Archive size={16} /> Completa e archivia
              </button>
              <button
                type="button"
                className="danger"
                aria-label={`Elimina argomento ${topic.title}`}
                onClick={deleteEntireTopic}
              >
                <Trash2 size={14} /> Elimina tutto
              </button>
            </AltroMenu>
            {openList.length > 1 && (
              <select
                value={topic.id}
                onChange={(e) => setActiveTopic(e.target.value)}
                aria-label="Argomento attivo"
              >
                {openList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.75rem' }}>
          <button className="btn accent" type="button" onClick={() => startSession(topic.id)}>
            <PlayCircle size={16} /> Sessione guidata
          </button>
          {originalReading && (
            <button className="btn discreto" type="button" onClick={() => openBibleReadingPlan(originalReading.id)}>
              <BookMarked size={16} /> Torna al percorso biblico
            </button>
          )}
        </div>
        {hasUpcoming && (
          <p className="muted" style={{ margin: '0.45rem 0 0' }}>
            Hai altri studi programmati per questo argomento: resta attivo finché non li
            concludi o li rimuovi.
          </p>
        )}
        {archiveMsg && (
          <p className="muted" role="status" aria-live="polite" style={{ margin: '0.45rem 0 0' }}>
            {archiveMsg}
          </p>
        )}
        <BusyStatus
          message={
            aiBusyKind
              ? aiBusyKind === 'materiale'
                ? 'Sto preparando obiettivi e domande sul materiale…'
                : 'Sto preparando l’elaborazione AI…'
              : exportBusy
                ? `Sto preparando il file ${exportBusy.toUpperCase()}…`
                : ''
          }
        />
        {failedAction && (
          <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={aiBusy || Boolean(exportBusy)} />
        )}
        <SavedNote text="I campi di testo si salvano con «Salva» quando li chiudi (se chiudi senza salvare, ti chiedo prima cosa farne). Gli altri campi si salvano mentre li cambi." />
        <AiSendNotice what="il contenuto di questo argomento (titolo, perché ti interessa, obiettivi, riflessioni, domande e pratiche), quando tocchi una voce «AI: …» nel menu «Altro» o prepari la struttura di un materiale," />
        <ExportPrivacyOptions
          idPrefix="quaderno"
          what="questo argomento"
          privateWhat="le tue riflessioni personali, le tue risposte alle domande e come sono andate le prove pratiche"
          includePrivate={exportIncludePrivate}
          onIncludePrivate={setExportIncludePrivate}
          aiConsent={exportAiConsent}
          onAiConsent={setExportAiConsent}
        />

        <SimpleTabs
          tabs={NOTEBOOK_TABS}
          value={notebookTab}
          onChange={changeNotebookTab}
          ariaLabel="Schede del Quaderno"
        />
        {notebookTab === 'appunti' && (
        <>
        <div className="study-jump notebook-tab-panel" id="notebook-notes" style={{ marginTop: '0.85rem' }}>
          <ExpandableField
            label="Perché mi interessa / note"
            value={topic.interest}
            placeholder="Studio personale — prova Proverbi 14:12 o Pr 14:12"
            onChange={(value) => updateTopic(topic.id, { interest: value })}
            narrate
          />
        </div>

        <div style={{ marginTop: '0.65rem' }}>
          <ScriptureAssist
            text={[
              topic.interest,
              ...topic.reflections.map((r) => `${r.prompt}\n${r.response}`),
              ...topic.questions.map((q) => `${q.question}\n${q.answer}`),
            ].join('\n')}
            language={settings.language}
            onInsert={(snippet) =>
              updateTopic(topic.id, {
                interest: topic.interest.trim()
                  ? `${topic.interest.trim()}\n\n${snippet}`
                  : snippet,
              })
            }
          />
        </div>

        {topic.transcript && (
          <div style={{ marginTop: '0.35rem' }}>
            <ExpandableField
              label={
                topic.transcriptMeta?.videoTitle
                  ? `Trascrizione video · ${topic.transcriptMeta.videoTitle}`
                  : 'Trascrizione video'
              }
              value={topic.transcript}
              readOnly
              narrate
              previewCapped
            />
          </div>
        )}

        {settings.features.schedule && topic.schedule && (
          <div className="grid-2">
            <div className="field">
              <label htmlFor="topic-schedule-days">Giorni previsti</label>
              <input
                id="topic-schedule-days"
                value={topic.schedule.days.join(', ')}
                onChange={(e) => {
                  const ALLOWED = new Set([
                    'lun',
                    'mar',
                    'mer',
                    'gio',
                    'ven',
                    'sab',
                    'dom',
                    'lunedì',
                    'martedì',
                    'mercoledì',
                    'giovedì',
                    'venerdì',
                    'sabato',
                    'domenica',
                  ])
                  const raw = e.target.value.split(',').map((d) => d.trim()).filter(Boolean)
                  const normalized = raw.map((d) => d.toLowerCase())
                  const valid = normalized.filter((d) => ALLOWED.has(d))
                  const invalid = normalized.filter((d) => !ALLOWED.has(d))
                  updateTopic(topic.id, {
                    schedule: {
                      ...topic.schedule!,
                      days: valid.length ? valid : raw,
                    },
                  })
                  if (invalid.length) {
                    setArchiveMsg(
                      `Giorni non riconosciuti: ${invalid.join(', ')}. Usa lun, mar, mer, gio, ven, sab, dom.`,
                    )
                  } else if (archiveMsg.startsWith('Giorni non riconosciuti')) {
                    setArchiveMsg('')
                  }
                }}
                placeholder="lun, mer, ven"
              />
            </div>
            <div className="field">
              <label htmlFor="notebook-minutes">Minuti per sessione</label>
              <input
                id="notebook-minutes"
                type="number"
                inputMode="numeric"
                min={PROGRAM_MINUTES_MIN}
                max={PROGRAM_MINUTES_MAX}
                value={
                  minutesDraft?.topicId === topic.id
                    ? minutesDraft.text
                    : String(topic.schedule.minutesPerSession)
                }
                aria-invalid={minutesError ? true : undefined}
                aria-describedby={minutesError ? 'notebook-minutes-error' : undefined}
                onChange={(e) => {
                  setMinutesDraft({ topicId: topic.id, text: e.target.value })
                  const parsed = parseProgramMinutes(e.target.value)
                  setMinutesError(parsed.ok ? '' : parsed.message)
                }}
                onBlur={() => {
                  if (minutesDraft?.topicId !== topic.id) return
                  const parsed = parseProgramMinutes(minutesDraft.text)
                  if (parsed.ok) {
                    updateTopic(topic.id, {
                      schedule: { ...topic.schedule!, minutesPerSession: parsed.minutes },
                    })
                    setMinutesDraft(null)
                    setMinutesError('')
                    setArchiveMsg(`Minuti per sessione salvati: ${parsed.minutes}.`)
                  } else {
                    setMinutesError(
                      `${parsed.message} Restano salvati ${topic.schedule!.minutesPerSession} minuti finché non scrivi un numero giusto.`,
                    )
                  }
                }}
              />
              {minutesError && (
                <p id="notebook-minutes-error" className="error-text" role="alert" style={{ margin: '0.35rem 0 0' }}>
                  {minutesError}
                </p>
              )}
            </div>
          </div>
        )}
        </>
        )}
      </section>

      {notebookTab === 'obiettivi' && (
        <section className="panel study-jump" id="notebook-obiettivi">
          <div className="section-head">
            <h3>Obiettivi</h3>
          </div>
          {topic.objectives.length === 0 && (
            <p className="muted" style={{ margin: '0 0 0.65rem' }}>
              Nessun obiettivo ancora. Aggiungine uno qui sotto e spunta
              «Raggiunto» quando lo completi.
            </p>
          )}
          {topic.objectives.length > 0 && (
            <p className="muted" style={{ margin: '0 0 0.65rem' }}>
              Se svuoti un obiettivo, la riga resta vuota: per toglierla usa
              «Elimina obiettivo» (puoi annullare subito dopo).
            </p>
          )}
          <div className="stack">
            {topic.objectives.map((obj, idx) => (
              <div key={`obj-${idx}`} id={`notebook-objective-${idx}`} className="stack">
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={topic.objectivesDone?.[idx] === true}
                      aria-label={`Obiettivo ${idx + 1} raggiunto`}
                      onChange={(e) => {
                        const objectivesDone = topic.objectives.map(
                          (_, i) => topic.objectivesDone?.[i] === true,
                        )
                        objectivesDone[idx] = e.target.checked
                        updateTopic(topic.id, { objectivesDone })
                      }}
                    />
                    <span className="muted">Raggiunto</span>
                  </label>
                  <button
                    className="btn discreto danger small"
                    type="button"
                    aria-label={`Elimina obiettivo ${idx + 1}`}
                    onClick={() =>
                      removeSmall(`Obiettivo ${idx + 1} eliminato.`, {
                        objectives: topic.objectives.filter((_, i) => i !== idx),
                        objectivesDone: topic.objectives
                          .map((_, i) => topic.objectivesDone?.[i] === true)
                          .filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Elimina obiettivo
                  </button>
                </div>
                <ExpandableField
                  autoOpen={newFieldKey === `obiettivo-${idx}`}
                  onClose={() => setNewFieldKey((k) => (k === `obiettivo-${idx}` ? null : k))}
                  label={`Obiettivo ${idx + 1}`}
                  value={obj}
                  placeholder="Scrivi l’obiettivo…"
                  onChange={(value) => {
                    const objectives = [...topic.objectives]
                    objectives[idx] = value
                    updateTopic(topic.id, {
                      objectives,
                      objectivesDone: topic.objectives.map(
                        (_, i) => topic.objectivesDone?.[i] === true,
                      ),
                    })
                  }}
                  narrate
                />
              </div>
            ))}
            <button
              className="btn discreto"
              type="button"
              onClick={() => {
                const index = topic.objectives.length
                updateTopic(topic.id, {
                  objectives: [...topic.objectives, ''],
                  objectivesDone: [
                    ...topic.objectives.map((_, i) => topic.objectivesDone?.[i] === true),
                    false,
                  ],
                })
                setNewFieldKey(`obiettivo-${index}`)
              }}
            >
              Aggiungi obiettivo
            </button>
          </div>
        </section>
      )}

      {notebookTab === 'materiali' && (
        <section className="panel study-jump notebook-tab-panel" id="notebook-resources">
          <div className="section-head">
            <h3>Materiale jw.org</h3>
          </div>
          <div className="list">
            {topic.resources.map((r) => (
              <div className="list-item" key={r.id} id={`notebook-resource-${r.id}`}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ overflowWrap: 'anywhere' }}>{r.title}</strong>
                  <button
                    className="btn ghost small"
                    type="button"
                    aria-label={`Rimuovi ${r.title}`}
                    style={{ color: 'inherit', padding: '0.35rem' }}
                    onClick={() =>
                      removeSmall(`Materiale «${r.title}» rimosso dal Quaderno.`, {
                        resources: topic.resources.filter((x) => x.id !== r.id),
                      })
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {r.notes && (
                  <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                    {r.notes}
                  </p>
                )}
                <JwOpenButtons
                  url={r.url}
                  wolUrl={r.wolUrl}
                  lank={r.lank}
                  docid={r.docid}
                  bible={r.bible}
                  pub={r.pub}
                  language={settings.language}
                  compact
                />
              </div>
            ))}
            {topic.resources.length === 0 && (
              <div className="empty">Aggiungi articoli o video dalla ricerca.</div>
            )}
          </div>
          <div style={{ marginTop: '0.8rem' }}>
            <JwSearch
              compact
              language={settings.language}
              onAddResource={(res) => {
                void addResourceAndStructure(res)
              }}
            />
          </div>
        </section>
      )}

      {notebookTab === 'domande' && (
        <>
      <section className="panel notebook-tab-panel">
        <div className="section-head">
          <h3>Punti di riflessione</h3>
        </div>
        <div className="stack">
          {topic.reflections.map((r, idx) => (
            <div key={r.id} id={`notebook-reflection-${r.id}`} className="stack study-jump">
              <a className="chip" href={`#notebook-reflection-${r.id}`}>Riflessione {idx + 1}</a>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button
                  className="btn discreto danger small"
                  type="button"
                  aria-label={`Elimina riflessione ${idx + 1}`}
                  onClick={() =>
                    removeSmall(`Riflessione ${idx + 1} eliminata.`, {
                      reflections: topic.reflections.filter((x) => x.id !== r.id),
                    })
                  }
                >
                  Elimina riflessione
                </button>
              </div>
              <ExpandableField
                autoOpen={newFieldKey === `riflessione-${r.id}`}
                onClose={() => setNewFieldKey((k) => (k === `riflessione-${r.id}` ? null : k))}
                label={`Riflessione ${idx + 1} — domanda`}
                value={r.prompt}
                placeholder="Domanda di riflessione…"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    reflections: topic.reflections.map((x) =>
                      x.id === r.id ? { ...x, prompt: value } : x,
                    ),
                  })
                }
                narrate
              />
              <ExpandableField
                label={`Riflessione ${idx + 1} — i tuoi pensieri`}
                value={r.response}
                placeholder="Scrivi i tuoi pensieri…"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    reflections: topic.reflections.map((x) =>
                      x.id === r.id ? { ...x, response: value } : x,
                    ),
                  })
                }
                narrate
              />
            </div>
          ))}
          <button
            className="btn discreto"
            type="button"
            onClick={() => {
              const id = uid('ref')
              updateTopic(topic.id, {
                reflections: [
                  ...topic.reflections,
                  { id, prompt: 'Nuovo punto di riflessione', response: '' },
                ],
              })
              setNewFieldKey(`riflessione-${id}`)
            }}
          >
            Aggiungi riflessione
          </button>
        </div>
      </section>

      <section className="panel notebook-tab-panel study-jump" id="notebook-domande">
        <div className="section-head">
          <h3>Domande</h3>
        </div>
        <div className="stack">
          {topic.questions.map((q, idx) => (
            <div key={q.id} id={`notebook-question-${q.id}`} className="stack">
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button
                  className="btn discreto danger small"
                  type="button"
                  aria-label={`Elimina domanda ${idx + 1}`}
                  onClick={() =>
                    removeSmall(`Domanda ${idx + 1} eliminata.`, {
                      questions: topic.questions.filter((x) => x.id !== q.id),
                    })
                  }
                >
                  Elimina domanda
                </button>
              </div>
              <ExpandableField
                autoOpen={newFieldKey === `domanda-${q.id}`}
                onClose={() => setNewFieldKey((k) => (k === `domanda-${q.id}` ? null : k))}
                label={`Domanda ${idx + 1}`}
                value={q.question}
                placeholder="Scrivi la domanda…"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    questions: topic.questions.map((x) =>
                      x.id === q.id ? { ...x, question: value } : x,
                    ),
                  })
                }
                narrate
              />
              <ExpandableField
                label={`Risposta ${idx + 1}`}
                value={q.answer}
                placeholder="La tua risposta…"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    questions: topic.questions.map((x) =>
                      x.id === q.id ? { ...x, answer: value } : x,
                    ),
                  })
                }
                narrate
              />
            </div>
          ))}
          <button
            className="btn discreto"
            type="button"
            onClick={() => {
              const id = uid('q')
              updateTopic(topic.id, {
                questions: [
                  ...topic.questions,
                  { id, question: '', answer: '' },
                ],
              })
              setNewFieldKey(`domanda-${id}`)
            }}
          >
            Aggiungi domanda
          </button>
        </div>
      </section>

        </>
      )}

      {notebookTab === 'pratiche' && (
      <section className="panel study-jump notebook-tab-panel" id="notebook-practice">
        <div className="section-head">
          <h3>Cose pratiche da provare</h3>
        </div>
        <div className="stack">
          {topic.practices.map((p, idx) => (
            <div className="list-item" key={p.id} id={`notebook-practice-${p.id}`}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={p.tried}
                    onChange={(e) =>
                      updateTopic(topic.id, {
                        practices: topic.practices.map((x) =>
                          x.id === p.id ? { ...x, tried: e.target.checked } : x,
                        ),
                      })
                    }
                  />
                  <span className="muted">Provata</span>
                </label>
                <button
                  className="btn discreto danger small"
                  type="button"
                  aria-label={`Elimina pratica ${idx + 1}`}
                  onClick={() =>
                    removeSmall(`Pratica ${idx + 1} eliminata.`, {
                      practices: topic.practices.filter((x) => x.id !== p.id),
                    })
                  }
                >
                  Elimina pratica
                </button>
              </div>
              <ExpandableField
                autoOpen={newFieldKey === `pratica-${p.id}`}
                onClose={() => setNewFieldKey((k) => (k === `pratica-${p.id}` ? null : k))}
                label={`Pratica ${idx + 1}`}
                value={p.action}
                placeholder="Cosa vuoi provare…"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    practices: topic.practices.map((x) =>
                      x.id === p.id ? { ...x, action: value } : x,
                    ),
                  })
                }
                narrate
              />
              <ExpandableField
                label={`Esito pratica ${idx + 1}`}
                value={p.outcome}
                placeholder="Esito / cosa ho notato"
                onChange={(value) =>
                  updateTopic(topic.id, {
                    practices: topic.practices.map((x) =>
                      x.id === p.id ? { ...x, outcome: value } : x,
                    ),
                  })
                }
                narrate
              />
            </div>
          ))}
          <button
            className="btn discreto"
            type="button"
            onClick={() => {
              const id = uid('prac')
              updateTopic(topic.id, {
                practices: [
                  ...topic.practices,
                  { id, action: '', tried: false, outcome: '' },
                ],
              })
              setNewFieldKey(`pratica-${id}`)
            }}
          >
            Aggiungi pratica
          </button>
        </div>
      </section>
      )}

      {archivedSection}
    </div>
  )
}
