import { useMemo, useState } from 'react'
import {
  BookMarked,
  CheckCircle2,
  FileText,
  Link2,
  NotebookPen,
  PlayCircle,
  Trash2,
} from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { ExpandableField } from '../components/ExpandableField'
import { SectionProgress } from '../components/SectionProgress'
import { StudyFlowGuide } from '../components/StudyFlowGuide'
import { exportSummaryEpub, exportSummaryPdf } from '../lib/exportStudy'
import { reviseSummaryForExport } from '../lib/exportRevise'
import { uid } from '../lib/id'
import { statusLabel } from '../lib/studyFlow'
import {
  buildStudySummary,
  stripPrivateFromSummary,
  summaryPrivateParts,
  type StudySummary,
} from '../lib/studySummary'
import { ExportAiConsent } from '../components/AiSendNotice'
import type { SummaryPeriod } from '../types'
import { useAppStore } from '../store/useAppStore'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { computeGentleStats } from '../lib/gentleStats'
import { buildShareCard, shareCardPdf } from '../lib/shareCard'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, groupByMonth, pageOf } from '../lib/listPage'
import { localDateKey } from '../lib/goalDates'

export function DiarioView() {
  const sessions = useAppStore((s) => s.sessionLogs)
  const topics = useAppStore((s) => s.topics)
  const decisions = useAppStore((s) => s.decisions)
  const biblePlans = useAppStore((s) => s.bibleReadingPlans)
  const discourseNotes = useAppStore((s) => s.discourseNotes)
  const ministryCards = useAppStore((s) => s.ministryCards)
  const language = useAppStore((s) => s.settings.language)
  const startSession = useAppStore((s) => s.startSession)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const archiveTopic = useAppStore((s) => s.archiveTopic)
  const reopenTopic = useAppStore((s) => s.reopenTopic)
  const removeSessionLog = useAppStore((s) => s.removeSessionLog)
  const updateSessionLog = useAppStore((s) => s.updateSessionLog)
  const linkSessionToTopic = useAppStore((s) => s.linkSessionToTopic)

  const [period, setPeriod] = useState<SummaryPeriod>('settimana')
  const [anchor, setAnchor] = useState(() => localDateKey())
  const [busy, setBusy] = useState<'pdf' | 'epub' | null>(null)
  const [message, setMessage] = useState('')
  const [topicFilter, setTopicFilter] = useState<'tutti' | 'libere' | string>('tutti')
  const [practiceHint, setPracticeHint] = useState('')
  const [query, setQuery] = useState('')
  const [linkDraft, setLinkDraft] = useState<Record<string, string>>({})
  const [shareKind, setShareKind] = useState<'studio' | 'decisione' | 'discorso' | 'ministero'>('studio')
  const [shareId, setShareId] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [showShare, setShowShare] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [failedExport, setFailedExport] = useState<{ message: string; retry: () => void } | null>(null)
  // Privacy riepilogo: privato fuori dal file, salvo scelta esplicita.
  const [includePrivate, setIncludePrivate] = useState(false)
  // Revisione AI del file: solo con consenso esplicito, di partenza spento.
  const [exportAiConsent, setExportAiConsent] = useState(false)
  // Mesi richiudibili: di partenza è aperto solo il mese più recente,
  // così il Diario non disegna tutte le sessioni insieme.
  const [openMonths, setOpenMonths] = useState<string[] | null>(null)
  const [visibleByMonth, setVisibleByMonth] = useState<Record<string, number>>({})
  // Appunti di sessione modificabili dal Diario (prima erano sola lettura).
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null)
  const [notesHint, setNotesHint] = useState('')
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: togli i filtri, così la sessione cercata si vede.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'sessione' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setQuery('')
    setTopicFilter('tutti')
    // Apri il mese della sessione cercata e mostra abbastanza schede da vederla.
    const target = sessions.find((entry) => entry.id === searchLanding.id)
    if (target) {
      const groups = groupByMonth(
        [...sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
        (entry) => entry.completedAt,
      )
      const group = groups.find((g) => g.items.some((entry) => entry.id === target.id))
      if (group) {
        setOpenMonths((prev) => [...new Set([...(prev ?? []), group.key])])
        setVisibleByMonth((prev) => ({
          ...prev,
          [group.key]: Math.max(
            prev[group.key] ?? LIST_PAGE_SIZE,
            group.items.findIndex((entry) => entry.id === target.id) + 1,
          ),
        }))
      }
    }
  }
  const stats = useMemo(
    () => computeGentleStats({ sessions, topics, decisions, biblePlans }),
    [sessions, topics, decisions, biblePlans],
  )
  const shareItems =
    shareKind === 'studio' ? topics : shareKind === 'decisione' ? decisions
    : shareKind === 'discorso' ? discourseNotes : ministryCards
  const shareItem = shareItems.find((i) => i.id === shareId) || shareItems[0]
  const sharePreview = shareItem ? buildShareCard(shareKind, shareItem) : null
  async function runShare() {
    const item = shareItem
    if (!item || shareBusy) return
    setShareBusy(true); setShareMessage('')
    try {
      const result = await shareCardPdf(sharePreview || buildShareCard(shareKind, item))
      setShareMessage(result.message)
    } catch {
      setShareMessage('Non sono riuscito a preparare il PDF. Tocca di nuovo «Condividi come PDF» per riprovare.')
    } finally { setShareBusy(false) }
  }

  const summary: StudySummary = useMemo(
    () =>
      buildStudySummary({
        period,
        anchor: new Date(`${anchor}T12:00:00`),
        sessions,
        topics,
        decisions,
      }),
    [period, anchor, sessions, topics, decisions],
  )

  const topicOptions = useMemo(() => {
    const ids = new Set(
      sessions.map((s) => s.topicId).filter((id): id is string => Boolean(id)),
    )
    return topics.filter((t) => ids.has(t.id))
  }, [sessions, topics])

  const openTopics = useMemo(
    () => topics.filter((t) => t.status !== 'completato'),
    [topics],
  )

  const sortedSessions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('it')
    const list = sessions.filter((session) =>
      Object.values(session).some((value) => typeof value === 'string' && value.toLocaleLowerCase('it').includes(needle))
    ).sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    if (topicFilter === 'tutti') return list
    if (topicFilter === 'libere') return list.filter((s) => !s.topicId)
    return list.filter((s) => s.topicId === topicFilter)
  }, [sessions, topicFilter, query])

  const monthGroups = useMemo(
    () => groupByMonth(sortedSessions, (session) => session.completedAt),
    [sortedSessions],
  )

  function isPracticeDone(topicId: string | null, practice: string | undefined) {
    if (!topicId || !practice?.trim()) return false
    const topic = topics.find((t) => t.id === topicId)
    if (!topic) return false
    const action = practice.trim()
    return topic.practices.some((p) => p.action.trim() === action && p.tried)
  }

  function markPracticed(topicId: string, practice: string, tried: boolean) {
    const topic = topics.find((t) => t.id === topicId)
    if (!topic) return
    const action = practice.trim()
    if (!action) return
    const practices = [...topic.practices]
    const idx = practices.findIndex((p) => p.action.trim() === action)
    if (idx >= 0) {
      practices[idx] = {
        ...practices[idx],
        tried,
        outcome: tried
          ? practices[idx].outcome || 'Segnato dal Diario'
          : practices[idx].outcome === 'Segnato dal Diario'
            ? ''
            : practices[idx].outcome,
      }
    } else if (tried) {
      practices.unshift({
        id: uid('prac'),
        action,
        tried: true,
        outcome: 'Segnato dal Diario',
      })
    }
    updateTopic(topicId, { practices })
    setPracticeHint(
      tried ? 'Pratica segnata come fatta nel Quaderno.' : 'Pratica rimessa come da fare.',
    )
  }

  async function runExport(kind: 'pdf' | 'epub') {
    if (busy) return
    setBusy(kind)
    setFailedExport(null)
    setMessage('Preparo il file sul telefono: i tuoi dati restano come hai scritto…')
    try {
      // Nel file va solo ciò che l'anteprima dichiara: senza la scelta
      // esplicita le parti private restano fuori. Revisione solo nella
      // copia per il file, e invio AI solo con consenso spuntato:
      // Diario, Quaderno e Decisioni salvati non vengono mai modificati.
      const forFile = includePrivate ? summary : stripPrivateFromSummary(summary)
      const { summary: revised, meta } = await reviseSummaryForExport(
        forFile,
        'riepilogo',
        language,
        { aiConsent: exportAiConsent },
      )
      const result = kind === 'pdf'
        ? await exportSummaryPdf(revised, { includePrivate })
        : await exportSummaryEpub(revised, { includePrivate })
      setMessage(
        result.cancelled
          ? `${result.message} I tuoi dati restano come hai scritto.`
          : `${meta.message} ${result.message}${kind === 'epub' ? ' Aprilo con Libri / Apple Books.' : ''}`,
      )
    } catch (e) {
      setMessage('')
      setFailedExport({
        message: toSimpleError(e, `File ${kind.toUpperCase()} non riuscito. I tuoi dati restano come sono.`),
        retry: () => void runExport(kind),
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title">Diario</h1>
      </div>
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <h2>Sessioni già fatte</h2>
          </div>
          <AltroMenu ariaLabel="Altro: altre azioni nel Diario">
            <button type="button" onClick={() => setShowStats((value) => !value)}>
              {showStats ? 'Nascondi la tua costanza' : 'La tua costanza'}
            </button>
            <button type="button" onClick={() => setShowShare((value) => !value)}>
              {showShare ? 'Nascondi condivisione scheda' : 'Condividi una scheda (PDF)'}
            </button>
            <button type="button" onClick={() => setShowExport((value) => !value)}>
              {showExport ? 'Nascondi salvataggio riepilogo' : 'Salva riepilogo come file (EPUB o PDF)'}
            </button>
          </AltroMenu>
        </div>
        <input type="search" aria-label="Cerca nel diario" placeholder="Cerca nel diario"
          value={query} onChange={(event) => setQuery(event.target.value)} />
        <p className="lede">
          Ogni sessione completata resta qui. Filtra per argomento e segna le pratiche fatte.
        </p>
        <BusyStatus
          message={busy ? `Sto preparando il file ${busy.toUpperCase()}…` : shareBusy ? 'Sto preparando la scheda…' : ''}
        />
        {failedExport && (
          <ErrorRetry message={failedExport.message} onRetry={failedExport.retry} busy={Boolean(busy)} />
        )}

        {sessions.length > 0 && (
          <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
            <label htmlFor="diario-filter">Filtra per argomento</label>
            <select
              id="diario-filter"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
            >
              <option value="tutti">Tutte le sessioni ({sessions.length})</option>
              {sessions.some((s) => !s.topicId) && (
                <option value="libere">Solo sessioni libere</option>
              )}
              {topicOptions.map((t) => {
                const count = sessions.filter((s) => s.topicId === t.id).length
                return (
                  <option key={t.id} value={t.id}>
                    {t.title} ({count})
                  </option>
                )
              })}
            </select>
          </div>
        )}

        {practiceHint && (
          <p className="muted" style={{ margin: '0.55rem 0 0' }}>
            {practiceHint}
          </p>
        )}

        {sessions.length === 0 ? (
          <div className="empty">
            Nessuna sessione completata ancora.
            <div style={{ marginTop: '0.8rem' }}>
              <button className="btn" type="button" onClick={() => startSession(null)}>
                Inizia la prima sessione
              </button>
            </div>
          </div>
        ) : sortedSessions.length === 0 ? (
          <div className="empty" style={{ marginTop: '0.85rem' }}>
            Nessuna sessione con questo filtro.
          </div>
        ) : (
          <div className="list" style={{ marginTop: '0.85rem' }}>
            {monthGroups.map((group, groupIndex) => {
              const isOpen = openMonths === null ? groupIndex === 0 : openMonths.includes(group.key)
              const paged = pageOf(group.items, visibleByMonth[group.key] ?? LIST_PAGE_SIZE)
              return (
                <section key={group.key} aria-label={`Sessioni di ${group.label}`}>
                  <button
                    type="button"
                    className="btn secondary"
                    aria-expanded={isOpen}
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() =>
                      setOpenMonths((prev) => {
                        const current = prev ?? monthGroups.slice(0, 1).map((g) => g.key)
                        return current.includes(group.key)
                          ? current.filter((key) => key !== group.key)
                          : [...current, group.key]
                      })
                    }
                  >
                    <span>
                      {group.label} ({group.items.length}{' '}
                      {group.items.length === 1 ? 'sessione' : 'sessioni'})
                    </span>
                    <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                  </button>
                  {isOpen && (
                    <div className="list" style={{ marginTop: '0.6rem' }}>
            {paged.visible.map((s) => {
              const linked = s.topicId
                ? topics.find((t) => t.id === s.topicId)
                : undefined
              const practiced = isPracticeDone(s.topicId, s.practice)
              return (
                <article key={s.id} id={`studio-search-sessione-${s.id}`} tabIndex={-1} className="list-item">
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <strong>{s.topicTitle}</strong>
                    <span className="badge">{s.minutesSpent} min</span>
                  </div>
                  <p className="muted" style={{ margin: 0 }}>
                    {new Date(s.completedAt).toLocaleString('it-IT')}
                    {linked ? ` · Argomento: ${statusLabel(linked.status)}` : ' · Sessione libera'}
                  </p>
                  {s.goal && (
                    <p style={{ margin: 0 }}>
                      <strong>Obiettivo:</strong> {s.goal}
                    </p>
                  )}
                  {s.prayer?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Preghiera:</strong> {s.prayer}
                    </p>
                  )}
                  {s.keyVerse?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Scrittura:</strong> {s.keyVerse}
                    </p>
                  )}
                  {(s.resourceTitle || s.resourceUrl) && (
                    <p style={{ margin: 0 }}>
                      <strong>Materiale:</strong>{' '}
                      {s.resourceUrl ? (
                        <a href={s.resourceUrl} target="_blank" rel="noreferrer">
                          {s.resourceTitle || s.resourceUrl}
                        </a>
                      ) : (
                        s.resourceTitle
                      )}
                    </p>
                  )}
                  {s.highlight?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Punto principale:</strong> {s.highlight}
                    </p>
                  )}
                  {s.reflection?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Riflessione:</strong> {s.reflection}
                    </p>
                  )}
                  {s.question?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Domanda:</strong> {s.question}
                    </p>
                  )}
                  {s.answer && (
                    <p style={{ margin: 0 }}>
                      <strong>Risposta:</strong> {s.answer}
                    </p>
                  )}
                  {s.practice && (
                    <p className="muted" style={{ margin: 0 }}>
                      Da praticare: {s.practice}
                      {practiced ? ' · fatta' : ''}
                    </p>
                  )}
                  {s.gratitude?.trim() && (
                    <p style={{ margin: 0 }}>
                      <strong>Gratitudine:</strong> {s.gratitude}
                    </p>
                  )}


                  {editingNotesId === s.id && (
                    <div className="stack" style={{ marginTop: 6 }} aria-label={`Modifica appunti della sessione ${s.topicTitle}`}>
                      <p className="muted" style={{ margin: 0 }}>
                        Modifica gli appunti di questa sessione: ogni campo si
                        salva con «Salva» e resta sul dispositivo. Le parti
                        private (preghiera, riflessioni, risposte, gratitudine)
                        restano private come prima: fuori dai file, salvo tua
                        scelta esplicita qui sotto nel riepilogo.
                      </p>
                      {([
                        ['goal', 'Obiettivo della sessione', s.goal],
                        ['prayer', 'Preghiera', s.prayer || ''],
                        ['keyVerse', 'Scrittura', s.keyVerse],
                        ['highlight', 'Punto principale', s.highlight],
                        ['reflection', 'Riflessione', s.reflection || ''],
                        ['question', 'Domanda', s.question || ''],
                        ['answer', 'Risposta', s.answer || ''],
                        ['practice', 'Da praticare', s.practice],
                        ['gratitude', 'Gratitudine', s.gratitude],
                      ] as const).map(([field, label, value]) => (
                        <ExpandableField
                          key={field}
                          label={label}
                          value={value}
                          placeholder={`Scrivi: ${label.toLocaleLowerCase('it')}…`}
                          onChange={(next) => {
                            updateSessionLog(s.id, { [field]: next })
                            setNotesHint('Appunti aggiornati e salvati sul dispositivo.')
                          }}
                        />
                      ))}
                      {notesHint && (
                        <p className="muted" role="status" aria-live="polite" style={{ margin: 0 }}>
                          {notesHint}
                        </p>
                      )}
                      <div>
                        <button
                          className="btn secondary small"
                          type="button"
                          onClick={() => setEditingNotesId(null)}
                        >
                          Chiudi modifica appunti
                        </button>
                      </div>
                    </div>
                  )}

                  {!s.topicId && openTopics.length > 0 && (
                    <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                      <select
                        value={linkDraft[s.id] || ''}
                        onChange={(e) =>
                          setLinkDraft((prev) => ({ ...prev, [s.id]: e.target.value }))
                        }
                        aria-label="Collega ad argomento"
                        style={{ flex: 1, minWidth: 140 }}
                      >
                        <option value="">Collega ad argomento…</option>
                        {openTopics.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn secondary small"
                        type="button"
                        disabled={!linkDraft[s.id]}
                        onClick={() => {
                          const tid = linkDraft[s.id]
                          if (!tid) return
                          linkSessionToTopic(s.id, tid)
                          setLinkDraft((prev) => {
                            const next = { ...prev }
                            delete next[s.id]
                            return next
                          })
                          setPracticeHint('Sessione collegata all’argomento.')
                        }}
                      >
                        <Link2 size={14} /> Collega
                      </button>
                    </div>
                  )}

                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    {s.topicId && s.practice?.trim() && !practiced && (
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => markPracticed(s.topicId!, s.practice!, true)}
                      >
                        <CheckCircle2 size={14} /> Ho praticato
                      </button>
                    )}
                    {s.topicId && s.practice?.trim() && practiced && (
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => markPracticed(s.topicId!, s.practice!, false)}
                      >
                        Annulla pratica
                      </button>
                    )}
                    <button
                      className="btn discreto small"
                      type="button"
                      aria-expanded={editingNotesId === s.id}
                      onClick={() => {
                        setNotesHint('')
                        setEditingNotesId(editingNotesId === s.id ? null : s.id)
                      }}
                    >
                      <NotebookPen size={14} />{' '}
                      {editingNotesId === s.id ? 'Chiudi appunti' : 'Modifica appunti'}
                    </button>
                    {s.topicId && (
                      <button
                        className="btn discreto small"
                        type="button"
                        onClick={() => setActiveTopic(s.topicId)}
                      >
                        <NotebookPen size={14} /> Quaderno
                      </button>
                    )}
                    <button
                      className="btn discreto small"
                      type="button"
                      onClick={() => startSession(s.topicId)}
                    >
                      <PlayCircle size={14} /> Nuova sessione
                    </button>
                    <AltroMenu ariaLabel={`Altro: altre azioni per la sessione ${s.topicTitle}`}>
                    {linked && linked.status !== 'completato' && (
                      <button
                        type="button"
                        onClick={() => archiveTopic(linked.id)}
                      >
                        Archivia argomento
                      </button>
                    )}
                    {linked && linked.status === 'completato' && (
                      <button
                        type="button"
                        onClick={() => reopenTopic(linked.id)}
                      >
                        Riapri argomento
                      </button>
                    )}
                    <button
                      className="danger"
                      type="button"
                      onClick={async () => {
                        const ok = await confirmInApp({
                          title: 'Eliminare questa sessione?',
                          message: 'La sessione verrà tolta dal Diario. Subito dopo potrai annullare per qualche secondo; in ogni caso resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni.',
                          confirmLabel: 'Elimina',
                          danger: true,
                        })
                        if (!ok) return
                        const snapshot = { sessionLogs: useAppStore.getState().sessionLogs, trash: useAppStore.getState().trash }
                        removeSessionLog(s.id)
                        showUndoToast('Sessione eliminata dal Diario.', () => useAppStore.setState(snapshot))
                      }}
                    >
                      <Trash2 size={14} /> Elimina sessione
                    </button>
                    </AltroMenu>
                  </div>
                </article>
              )
            })}
                      <ShowMoreButton
                        remaining={paged.remaining}
                        label="Mostra altre sessioni"
                        onShowMore={() =>
                          setVisibleByMonth((prev) => ({
                            ...prev,
                            [group.key]:
                              (prev[group.key] ?? LIST_PAGE_SIZE) + LIST_PAGE_SIZE,
                          }))
                        }
                      />
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </section>

      {showStats && (
      <>
      <section className="panel" aria-label="La tua costanza">
        <h3>La tua costanza</h3>
        <p className="muted">{stats.encouragement}</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          {stats.months.map((m) => (
            <span key={m.label}><strong>{m.count}</strong> {m.count === 1 ? 'studio' : 'studi'} · {m.label}</span>
          ))}
        </div>
        {stats.topTopics.length > 0 && (
          <p className="muted">Argomenti più approfonditi: {stats.topTopics.map((t) => `${t.title} (${t.count})`).join(' · ')}</p>
        )}
        <p className="muted">
          Decisioni riviste: {stats.decisionsReviewed} · Letture completate: {stats.readingsCompleted} · Sessioni totali: {stats.totalSessions}
        </p>
      </section>
      <SectionProgress section="diario" />
      </>
      )}
      {showShare && (
      <section className="panel" aria-label="Condividi una scheda">
        <h3>Condividi una scheda</h3>
        <p className="muted">
          Un PDF di una sola scheda. Prima di condividerlo vedi qui sotto l’elenco vero di
          cosa contiene e cosa resta fuori: nel PDF va solo ciò che vedi nell’anteprima.
          Su iPhone scegli tu dove inviarlo o salvarlo.
        </p>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="share-kind">Tipo di scheda</label>
            <select id="share-kind" value={shareKind} onChange={(e) => { setShareKind(e.target.value as typeof shareKind); setShareId('') }}>
              <option value="studio">Argomento di studio</option>
              <option value="decisione">Decisione</option>
              <option value="discorso">Discorso</option>
              <option value="ministero">Scheda conversazione</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="share-item">Scheda</label>
            <select id="share-item" value={shareId} onChange={(e) => setShareId(e.target.value)}>
              <option value="">Prima scheda</option>
              {shareItems.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
            </select>
          </div>
        </div>
        {sharePreview && (
          <div className="list-item" aria-label="Anteprima della scheda da condividere">
            <strong>Anteprima: {sharePreview.title}</strong>
            <p className="muted" style={{ margin: '0.35rem 0' }}>
              Nel PDF ci sarà: titolo
              {sharePreview.included.length
                ? `, ${sharePreview.included.join(', ').toLocaleLowerCase('it')}`
                : ' (nessun altro contenuto: la scheda è vuota)'}.
              {sharePreview.excluded.length
                ? ` Resta fuori: ${sharePreview.excluded.join(', ')}.`
                : ''}
            </p>
            {sharePreview.sections.map((section) => (
              <div key={section.label}>
                <strong>{section.label}</strong>
                <ul style={{ margin: '0.25rem 0 0.5rem' }}>
                  {section.lines.map((line, index) => (
                    <li key={`${section.label}-${index}`}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <button className="btn secondary" type="button" disabled={shareBusy || shareItems.length === 0} onClick={() => void runShare()}>
          {shareBusy ? 'Sto preparando…' : 'Condividi come PDF'}
        </button>
        {shareItems.length === 0 && <p className="muted">Non hai ancora schede di questo tipo.</p>}
        {shareMessage && <p className="muted" role="status">{shareMessage}</p>}
      </section>
      )}
      {showExport && (
      <section className="panel">
        <p className="section-kicker">Salva come file</p>
        <h2>Riepilogo in un unico file</h2>
        <p className="lede">
          Un documento chiaro da rileggere o condividere: sessioni, quaderno e decisioni del
          periodo. <strong>Le parti private restano fuori dal file</strong> (preghiera,
          riflessioni e risposte personali, gratitudine, motivazioni oneste, analisi e
          conclusioni personali delle decisioni), a meno che tu scelga qui sotto di
          includerle. I tuoi dati nell’app restano come hai scritto. Su iPhone scegli tu
          dove salvare il file; se lo scarichi, lo trovi in File, nella cartella Download.
        </p>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="period">Periodo</label>
            <select
              id="period"
              value={period}
              onChange={(e) => setPeriod(e.target.value as SummaryPeriod)}
            >
              <option value="giorno">Giorno</option>
              <option value="settimana">Settimana</option>
              <option value="mese">Mese</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="anchor">Data di riferimento</label>
            <input
              id="anchor"
              type="date"
              value={anchor}
              onChange={(e) => setAnchor(e.target.value)}
            />
          </div>
        </div>

        <div className="list-item" style={{ marginBottom: '0.85rem' }} aria-label="Anteprima del riepilogo">
          <strong>Anteprima: {summary.range.label}</strong>
          <p className="muted" style={{ margin: '0.35rem 0 0' }}>
            Nel file ci sarà: {summary.sessions.length}{' '}
            {summary.sessions.length === 1 ? 'sessione' : 'sessioni'} · {summary.totalMinutes}{' '}
            minuti · {summary.topics.length}{' '}
            {summary.topics.length === 1 ? 'argomento collegato' : 'argomenti collegati'} ·{' '}
            {summary.decisions.length} {summary.decisions.length === 1 ? 'decisione' : 'decisioni'},
            con obiettivi, materiale, Scrittura, domande e pratiche.
            {summaryPrivateParts(summary).length > 0 &&
              (includePrivate
                ? ` Hai scelto di includere anche: ${summaryPrivateParts(summary).join(', ')}.`
                : ` Resta fuori dal file: ${summaryPrivateParts(summary).join(', ')}.`)}
          </p>
          {summaryPrivateParts(summary).length > 0 && (
            <div className="field" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              <label
                htmlFor="diario-include-private"
                style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}
              >
                <input
                  id="diario-include-private"
                  type="checkbox"
                  checked={includePrivate}
                  onChange={(e) => setIncludePrivate(e.target.checked)}
                  style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }}
                />
                <span>
                  <strong>Includi anche le parti private nel file</strong>
                  <br />
                  <span className="muted">
                    Solo se lo vuoi tu: preghiera, riflessioni e risposte personali,
                    gratitudine, motivazioni oneste, analisi e conclusioni personali
                    entreranno nel file, che poi potresti condividere. Di partenza è
                    spento e le parti private restano solo nell’app.
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>

        <ExportAiConsent
          id="diario-export-ai"
          checked={exportAiConsent}
          onChange={setExportAiConsent}
          what={includePrivate ? 'il riepilogo, parti private incluse,' : 'il riepilogo senza le parti private'}
        />

        <div className="row">
          <button
            className="btn secondary"
            type="button"
            disabled={!!busy}
            onClick={() => void runExport('epub')}
          >
            <BookMarked size={16} /> {busy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
          </button>
          <button
            className="btn discreto"
            type="button"
            disabled={!!busy}
            onClick={() => void runExport('pdf')}
          >
            <FileText size={16} /> {busy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
          </button>
        </div>

        <p className="footnote" style={{ marginTop: '0.9rem' }}>
          Il <strong>PDF</strong> è il file da stampare o condividere così com’è. L’<strong>EPUB</strong> è il libro elettronico: si apre con l’app Libri e il testo si adatta allo schermo.
        </p>
        {message && <p className="muted" role="status" aria-live="polite">{message}</p>}
      </section>
      )}
      <details className="home-more">
        <summary>Percorso di studio</summary>
        <div className="home-more-body">
          <StudyFlowGuide current="diario" />
        </div>
      </details>
    </div>
  )
}
