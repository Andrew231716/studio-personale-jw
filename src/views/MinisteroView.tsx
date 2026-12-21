import { useEffect, useState } from 'react'
import {
  BookmarkPlus,
  Check,
  Clapperboard,
  MessagesSquare,
  NotebookPen,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { AiSendNotice } from '../components/AiSendNotice'
import { AltroMenu } from '../components/AltroMenu'
import { SimpleTabs } from '../components/SimpleFlow'
import { MINISTRY_MAIN_TABS, isMinistryMainTab, type MinistryTab } from '../lib/simpleFlows'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { MinistryCardsPanel } from '../components/MinistryCardsPanel'
import { NarrateButton } from '../components/NarrateButton'
import { SectionProgress } from '../components/SectionProgress'
import {
  MINISTRY_CORE_SOURCES,
  MINISTRY_KIND_HELP,
  MINISTRY_KIND_LABELS,
  MINISTRY_KIND_ORDER,
  MINISTRY_SUGGESTIONS,
  buildMinistryAssist,
  ministryDisplayTitle,
  searchMinistryArticles,
} from '../lib/ministryAssist'
import {
  MINISTRY_VIDEO_CATEGORIES,
  fetchMediaCategory,
  type LatestMediaItem,
} from '../lib/jwApi'
import { useAppStore } from '../store/useAppStore'
import { classifyJwError, ministryCardFromSource } from '../lib/ministryCards'
import { uid } from '../lib/id'
import type { JwResult, MinistryAssistKind } from '../types'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus } from '../components/WorkStatus'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'
import { CopyTextButton } from '../components/CopyTextButton'
import { ShareTextButton } from '../components/ShareTextButton'
import { buildMinistryNoteText } from '../lib/ministryCardText'
import { decodeHtmlEntities } from '../lib/htmlText'


export function MinisteroView() {
  const language = useAppStore((s) => s.settings.language)
  const notes = useAppStore((s) => s.ministryNotes)
  const pushNote = useAppStore((s) => s.pushMinistryNote)
  const updateNote = useAppStore((s) => s.updateMinistryNote)
  const removeNote = useAppStore((s) => s.removeMinistryNote)
  const saveResource = useAppStore((s) => s.saveResource)
  const addMinistryCard = useAppStore((s) => s.addMinistryCard)
  const addTopic = useAppStore((s) => s.addTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const addDiscourseNote = useAppStore((s) => s.addDiscourseNote)
  const setView = useAppStore((s) => s.setView)

  const [kind, setKind] = useState<MinistryAssistKind>('presentazione')
  const [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)
  const [searchBusy, setSearchBusy] = useState(false)
  const [videoBusy, setVideoBusy] = useState(false)
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editContent, setEditContent] = useState('')
  // 14 · Ministero a schede: Conversazioni · Visite; il resto sta in «Altro».
  const [tab, setTab] = useState<MinistryTab>('conversazioni')
  const [showSources, setShowSources] = useState(false)
  const [videoCat, setVideoCat] = useState<string>(MINISTRY_VIDEO_CATEGORIES[0].key)
  const [videos, setVideos] = useState<LatestMediaItem[]>([])
  const [articles, setArticles] = useState<JwResult[]>([])
  const [videoNonce, setVideoNonce] = useState(0)
  const [visibleNotes, setVisibleNotes] = useState(LIST_PAGE_SIZE)
  const [visibleArticles, setVisibleArticles] = useState(LIST_PAGE_SIZE)
  const [visibleVideos, setVisibleVideos] = useState(LIST_PAGE_SIZE)
  const [visibleLinkedResources, setVisibleLinkedResources] = useState(LIST_PAGE_SIZE)
  const [notesOpen, setNotesOpen] = useState(false)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri la scheda o la nota giusta.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'ministero' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    if (searchLanding.ministryKind === 'nota') {
      setTab('visite')
      setActiveId(searchLanding.id)
      setNotesOpen(true)
      setVisibleNotes(Number.MAX_SAFE_INTEGER)
    } else {
      setTab('conversazioni')
    }
  }

  const active = notes.find((n) => n.id === activeId) || notes[0] || null

  useEffect(() => {
    setEditing(false)
  }, [active?.id])

  useEffect(() => {
    if (tab !== 'video') return
    let cancelled = false
    setVideoBusy(true)
    setError('')
    fetchMediaCategory(videoCat, language, 36)
      .then((items) => {
        if (!cancelled) setVideos(items)
      })
      .catch((e) => {
        if (!cancelled) {
          setError(classifyJwError(e).message)
        }
      })
      .finally(() => {
        if (!cancelled) setVideoBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [videoCat, language, tab, videoNonce])

  async function generate(t = topic, focus?: JwResult, forceKind?: MinistryAssistKind) {
    const text = (focus?.title || t).trim()
    if (!text || busy) return
    const useKind = forceKind || kind
    setBusy(true)
    setError('')
    setHint('')
    setTab('visite')
    try {
      const note = await buildMinistryAssist({
        kind: useKind,
        topic: focus ? topic.trim() || focus.title : text,
        language,
        focus,
      })
      pushNote(note)
      setActiveId(note.id)
      if (!focus) setTopic(text)
      if (focus) {
        setHint(
          `Creato da «${focus.title}» · ${MINISTRY_KIND_LABELS[useKind] || useKind}.`,
        )
      }
    } catch (e) {
      setError(classifyJwError(e).message)
    } finally {
      setBusy(false)
    }
  }

  async function runArticleSearch(q = topic) {
    const text = q.trim()
    if (!text || searchBusy) return
    setSearchBusy(true)
    setError('')
    setTab('articoli')
    try {
      const rows = await searchMinistryArticles({ query: text, language })
      setArticles(rows)
      if (!rows.length) {
        setError('Nessun risultato su jw.org. Prova con parole più semplici o un tema più preciso.')
      }
    } catch (e) {
      setError(classifyJwError(e).message)
    } finally {
      setSearchBusy(false)
    }
  }

  function createCardFromArticle(article: JwResult) {
    addMinistryCard(
      ministryCardFromSource({
        title: article.title,
        url: article.url,
        snippet: article.snippet,
        docid: article.docid,
        lank: article.lank,
      }),
    )
    goTab('conversazioni')
    setHint(`Scheda conversazione creata da «${article.title}»: la trovi qui sotto.`)
  }

  function saveArticleForLater(article: JwResult) {
    const saved = saveResource(
      {
        id: uid('res'),
        title: article.title,
        url: article.url,
        kind: article.kind,
        notes: [article.context, article.snippet].filter(Boolean).join(' — '),
        lank: article.lank,
        docid: article.docid,
        wolUrl: article.wolUrl,
      },
      topic.trim() || undefined,
    )
    setHint(saved ? `Salvato per dopo: ${article.title}` : 'Già presente in Da leggere.')
  }

  function saveAsStudy() {
    if (!active) return
    const id = addTopic(active.title, `Ministero · ${active.topic}`)
    updateTopic(id, {
      interest: active.content.slice(0, 800),
      resources: active.resources,
      status: 'da_iniziare',
    })
    setView('studio')
  }

  function startEdit() {
    if (!active) return
    setEditTitle(active.title)
    setEditContent(active.content)
    setEditing(true)
  }

  function cancelEdit() {
    setEditing(false)
    setEditTitle('')
    setEditContent('')
  }

  function saveEdit() {
    if (!active) return
    updateNote(active.id, {
      title: editTitle.trim() || active.title,
      content: editContent,
    })
    setEditing(false)
    setHint('Nota visita salvata.')
  }

  function goTab(next: MinistryTab) {
    setError('')
    setHint('')
    setEditing(false)
    setTab(next)
  }

  return (
    <div className="stack">
      <SectionProgress section="ministero" />
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>Ministero</h2>
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              <strong>Conversazioni</strong>: la tua scheda conversazione per tema, anche da
              un link o da una ricerca su jw.org. <strong>Visite</strong>: la nota visita con
              cosa dire alla persona. Articoli, video e fonti sono in «Altro».
            </p>
          </div>
          <AltroMenu ariaLabel="Altro: altre azioni nel Ministero">
            <button type="button" onClick={() => goTab('articoli')}>
              Cerca articoli su jw.org
            </button>
            <button type="button" onClick={() => goTab('video')}>
              Video ministero
            </button>
            <button type="button" onClick={() => setShowSources((value) => !value)}>
              {showSources ? 'Nascondi le fonti' : `Fonti per la preparazione (${MINISTRY_CORE_SOURCES.length})`}
            </button>
          </AltroMenu>
        </div>

        {showSources && (
          <div className="decision-fold-body archive-topic-body" style={{ marginBottom: '0.85rem' }}>
            <p className="muted" style={{ margin: '0 0 0.5rem' }}>
              Usate solo quando prepari o analizzi una scheda. Per trovare materiale apri la scheda
              «Articoli» e cerca su tutto il sito.
            </p>
            <ul className="muted" style={{ margin: 0, paddingLeft: '1.15rem' }}>
              {MINISTRY_CORE_SOURCES.map((s) => (
                <li key={s.id} style={{ margin: '0.35rem 0' }}>
                  <strong style={{ color: 'var(--primary-text)' }}>{s.title}</strong> — {s.useFor}
                </li>
              ))}
            </ul>
          </div>
        )}

        <SimpleTabs
          tabs={MINISTRY_MAIN_TABS}
          value={isMinistryMainTab(tab) ? tab : 'visite'}
          onChange={goTab}
          ariaLabel="Schede del Ministero"
        />
        {!isMinistryMainTab(tab) && (
          <p className="muted" style={{ margin: '0 0 0.85rem' }}>
            <button type="button" className="btn discreto small" onClick={() => goTab('visite')}>
              ← Torna a Visite
            </button>{' '}
            Sei in «{tab === 'articoli' ? 'Cerca articoli' : 'Video ministero'}» (da Altro).
          </p>
        )}
        {tab === 'visite' && <p className="section-kicker">Prepara una visita</p>}

        {tab === 'visite' && (
          <div className="field" style={{ marginBottom: '0.85rem' }}>
            <label htmlFor="min-kind">Che nota visita vuoi preparare?</label>
            <select id="min-kind" value={kind} onChange={(event) => setKind(event.target.value as MinistryAssistKind)}>
              {MINISTRY_KIND_ORDER.map((item) => (
                <option key={item} value={item}>
                  {item === 'presentazione' ? 'Una conversazione' : MINISTRY_KIND_LABELS[item]}
                </option>
              ))}
            </select>
            <p className="muted">{MINISTRY_KIND_HELP[kind]}</p>
          </div>
        )}

        {(tab === 'visite' || tab === 'articoli') && (
          <>
        <div className="field">
          <label htmlFor="min-topic">
            {tab === 'articoli'
              ? 'Cerca materiale su tutto jw.org'
              : 'Di quale tema vuoi parlare?'}
          </label>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input
              id="min-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Es. Regno di Dio, sofferenza, nome di Dio…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (tab === 'articoli') void runArticleSearch()
                  else if (tab === 'visite') void generate()
                }
              }}
              style={{ flex: 1, minWidth: 160 }}
            />
            {tab === 'articoli' ? (
              <button
                className="btn"
                type="button"
                disabled={searchBusy || !topic.trim()}
                onClick={() => void runArticleSearch()}
              >
                <Search size={16} />
                {searchBusy ? 'Sto cercando…' : 'Cerca'}
              </button>
            ) : tab === 'visite' ? (
              <button
                className="btn"
                type="button"
                disabled={busy || !topic.trim()}
                onClick={() => void generate()}
              >
                <MessagesSquare size={16} />
                {busy ? 'Sto preparando…' : 'Prepara la nota visita'}
              </button>
            ) : null}
          </div>
          {tab === 'visite' && (
            <AiSendNotice what="il tema che hai scritto e il titolo dell’eventuale materiale scelto (non i tuoi appunti di visita), quando tocchi «Prepara la nota visita»," />
          )}
        </div>

          </>
        )}

        {tab === 'visite' && (
          <details className="jw-suggested-topics" style={{ marginBottom: 0 }}>
            <summary>Temi rapidi</summary>
            <div className="chip-row">
              {MINISTRY_SUGGESTIONS.slice(0, 8).map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chip"
                  disabled={busy}
                  onClick={() => {
                    setTopic(s)
                    void generate(s)
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </details>
        )}

        {hint && (
          <p className="muted" style={{ marginTop: '0.75rem' }}>
            {hint}
          </p>
        )}
        {error && (
          <div className="stack" style={{ gap: '0.5rem', marginTop: '0.75rem' }}>
            <p className="error-text" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
            {tab === 'video' && (
              <button
                className="btn secondary small"
                type="button"
                disabled={videoBusy}
                onClick={() => setVideoNonce((n) => n + 1)}
              >
                {videoBusy ? 'Sto preparando…' : 'Riprova'}
              </button>
            )}
            {(tab === 'articoli' || tab === 'visite') && topic.trim() && (
              <button
                className="btn secondary small"
                type="button"
                disabled={busy || searchBusy}
                onClick={() =>
                  tab === 'articoli' ? void runArticleSearch() : void generate()
                }
              >
                {busy || searchBusy ? 'Sto preparando…' : 'Riprova'}
              </button>
            )}
          </div>
        )}
      </section>

      {tab === 'conversazioni' && <MinistryCardsPanel />}

      {tab === 'visite' && (
        <div className="stack">
          <section className="panel">
            {busy && (
              <BusyStatus message={`Sto preparando la nota visita «${MINISTRY_KIND_LABELS[kind]}» con le fonti ufficiali del ministero…`} />
            )}
            {!busy && active ? (
              <div className="stack ministry-sheet" id={`studio-search-ministero-${active.id}`} tabIndex={-1}>
                <div
                  className="row"
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <span className="badge">
                    {MINISTRY_KIND_LABELS[active.kind] || active.kind}
                  </span>
                  <div className="row" style={{ gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                    {!editing && active.content.trim() ? (
                      <NarrateButton text={active.content} compact />
                    ) : null}
                    {!editing ? (
                      <button
                        type="button"
                        className="btn secondary small"
                        onClick={startEdit}
                        aria-label="Modifica nota visita"
                      >
                        <Pencil size={14} /> Modifica
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn small"
                          onClick={saveEdit}
                          aria-label="Salva modifiche"
                        >
                          <Check size={14} /> Salva
                        </button>
                        <button
                          type="button"
                          className="btn secondary small"
                          onClick={cancelEdit}
                          aria-label="Annulla modifiche"
                        >
                          <X size={14} /> Annulla
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!editing ? (
                  <h3
                    className="ministry-sheet-title"
                    style={{
                      margin: 0,
                      width: '100%',
                      maxWidth: '100%',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                      lineHeight: 1.25,
                    }}
                  >
                    {ministryDisplayTitle(active.title, active.topic || 'Nota visita')}
                  </h3>
                ) : (
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="min-edit-title">Titolo</label>
                    <input
                      id="min-edit-title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                )}

                <p
                  className="muted"
                  style={{ margin: 0, fontSize: '0.88rem', maxWidth: '100%' }}
                >
                  {MINISTRY_KIND_HELP[active.kind] || 'Nota visita pronta da usare nella predicazione.'}
                </p>
                {active.sourceTitle && (
                  <p
                    className="muted"
                    style={{
                      margin: 0,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                      maxWidth: '100%',
                    }}
                  >
                    Da: {ministryDisplayTitle(active.sourceTitle)}
                  </p>
                )}
                {active.sourceUrl && (
                  <JwOpenButtons url={active.sourceUrl} language={language} compact />
                )}

                {!editing ? (
                  <div className="ministry-sheet-body">
                    {active.content.trim() || '—'}
                  </div>
                ) : (
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="min-edit-content">Testo della nota visita</label>
                    <textarea
                      id="min-edit-content"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      rows={Math.max(12, editContent.split('\n').length + 2)}
                      style={{ minHeight: '14rem', whiteSpace: 'pre-wrap' }}
                    />
                  </div>
                )}

                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button className="btn secondary" type="button" onClick={saveAsStudy} disabled={editing}>
                    <NotebookPen size={14} /> Salva nel Quaderno
                  </button>
                  <CopyTextButton
                    label="Copia scheda"
                    className="btn secondary"
                    text={() =>
                      buildMinistryNoteText({
                        title: ministryDisplayTitle(active.title, active.topic || 'Nota visita'),
                        content: active.content,
                        sourceTitle: active.sourceTitle,
                        sourceUrl: active.sourceUrl,
                      })
                    }
                  />
                  <ShareTextButton
                    label="Condividi"
                    title={ministryDisplayTitle(active.title, active.topic || 'Nota visita')}
                    filename="nota-visita.txt"
                    text={() =>
                      buildMinistryNoteText({
                        title: ministryDisplayTitle(active.title, active.topic || 'Nota visita'),
                        content: active.content,
                        sourceTitle: active.sourceTitle,
                        sourceUrl: active.sourceUrl,
                      })
                    }
                  />
                  <AltroMenu ariaLabel="Altro: altre azioni per questa scheda">
                    <button
                      type="button"
                      disabled={editing}
                      onClick={() => {
                        addDiscourseNote(
                          ministryDisplayTitle(active.title, active.topic || 'Discorso'),
                          {
                            body: active.content,
                            sourceMinistryNoteId: active.id,
                            kind: 'mio',
                          },
                        )
                        setView('discorso')
                      }}
                    >
                      Apri in Discorso
                    </button>
                    {active.resources[0] && (
                      <button
                        type="button"
                        disabled={editing}
                        onClick={() => {
                          for (const r of active.resources) {
                            saveResource(r, active.topic)
                          }
                        }}
                      >
                        <BookmarkPlus size={14} /> Salva tutti i materiali
                      </button>
                    )}
                  </AltroMenu>
                </div>

                <details className="decision-fold archive-topic-fold">
                  <summary className="decision-fold-summary">
                    Materiale jw.org ({active.resources.length})
                  </summary>
                  <div className="decision-fold-body archive-topic-body">
                    <div className="list">
                      {pageOf(active.resources || [], visibleLinkedResources).visible.map((r) => (
                        <div className="list-item" key={r.id}>
                          <strong style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                            {ministryDisplayTitle(r.title)}
                          </strong>
                          {r.notes && (
                            <p className="muted" style={{ margin: '0.25rem 0' }}>
                              {r.notes.slice(0, 140)}
                            </p>
                          )}
                          <JwOpenButtons
                            url={r.url}
                            wolUrl={r.wolUrl}
                            lank={r.lank}
                            docid={r.docid}
                            bible={r.bible}
                            pub={r.pub}
                            language={language}
                            compact
                          />
                        </div>
                      ))}
                      {!active.resources.length && (
                        <div className="empty">Nessun materiale collegato a questa scheda.</div>
                      )}
                      <ShowMoreButton
                        remaining={pageOf(active.resources || [], visibleLinkedResources).remaining}
                        label="Mostra altri materiali"
                        onShowMore={() =>
                          setVisibleLinkedResources((count) => count + LIST_PAGE_SIZE)
                        }
                      />
                    </div>
                  </div>
                </details>
              </div>
            ) : (
              !busy && (
                <div className="empty">
                  Scegli cosa ti serve, scrivi un tema e tocca{' '}
                  <strong>Prepara la nota visita</strong>. Per una scheda conversazione da un
                  articolo, vai in Conversazioni.
                </div>
              )
            )}
          </section>

          <details
            className="decision-fold archive-topic-fold panel"
            style={{ padding: '0.85rem 1rem' }}
            open={notesOpen}
            onToggle={(e) => setNotesOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary className="decision-fold-summary">
              Note visita salvate ({notes.length})
            </summary>
            {notesOpen && (
            <div className="decision-fold-body" style={{ marginTop: '0.75rem' }}>
              <div className="list">
                {notes.length === 0 && <div className="empty">Nessuna nota visita ancora.</div>}
                {pageOf(notes, visibleNotes).visible.map((n) => {
                  const cardTitle = ministryDisplayTitle(
                    n.title,
                    ministryDisplayTitle(n.sourceTitle, ministryDisplayTitle(n.topic, 'Nota visita')),
                  )
                  return (
                    <div
                      className={`list-item ${active?.id === n.id ? 'active' : ''}`}
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveId(n.id)}
                      onKeyDown={(e) => e.key === 'Enter' && setActiveId(n.id)}
                    >
                      <div
                        className="row"
                        style={{
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          flexWrap: 'nowrap',
                          gap: 8,
                        }}
                      >
                        <strong
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflowWrap: 'anywhere',
                            wordBreak: 'break-word',
                            lineHeight: 1.35,
                          }}
                        >
                          {cardTitle}
                        </strong>
                        <span onClick={(event) => event.stopPropagation()}>
                          <AltroMenu ariaLabel={`Altro: altre azioni per ${cardTitle}`}>
                            <button type="button" onClick={() => {
                              const id = crypto.randomUUID()
                              pushNote({ ...n, id, title: `${cardTitle} (copia)`, createdAt: new Date().toISOString() })
                              setActiveId(id)
                            }}>Duplica nota visita</button>
                            <button
                              type="button"
                              className="danger"
                              aria-label="Elimina nota visita"
                              onClick={async () => {
                                const ok = await confirmInApp({
                                  title: 'Eliminare questa nota visita?',
                                  message: `«${cardTitle}» verrà eliminata. Subito dopo potrai annullare per qualche secondo.`,
                                  confirmLabel: 'Elimina nota',
                                  danger: true,
                                })
                                if (!ok) return
                                const snapshot = { ministryNotes: useAppStore.getState().ministryNotes }
                                removeNote(n.id)
                                if (activeId === n.id) setActiveId(null)
                                setHint(`Nota visita «${cardTitle}» eliminata.`)
                                showUndoToast(`Nota visita «${cardTitle}» eliminata.`, () =>
                                  useAppStore.setState(snapshot),
                                )
                              }}
                            >
                              <Trash2 size={14} /> Elimina nota visita
                            </button>
                          </AltroMenu>
                        </span>
                      </div>
                      <span className="badge">{MINISTRY_KIND_LABELS[n.kind] || n.kind}</span>
                    </div>
                  )
                })}
                <ShowMoreButton
                  remaining={pageOf(notes, visibleNotes).remaining}
                  label="Mostra altre note visita"
                  onShowMore={() => setVisibleNotes((count) => count + LIST_PAGE_SIZE)}
                />
              </div>
            </div>
            )}
          </details>
        </div>
      )}

      {tab === 'articoli' && (
        <section className="panel">
          <h3>Ricerca materiale (tutto jw.org)</h3>
          <p className="muted">
            Cerca in pubblicazioni, video, indici e Bibbia su tutto il sito. Da ogni risultato
            puoi creare una scheda conversazione, salvarlo per dopo oppure preparare una nota
            visita.
          </p>
          {searchBusy && <BusyStatus message="Sto cercando su tutto jw.org…" />}
          <div className="list">
            {pageOf(articles, visibleArticles).visible.map((a) => (
              <div className="list-item" key={a.id + a.url}>
                <strong>{decodeHtmlEntities(a.title)}</strong>
                {(a.context || a.snippet) && (
                  <p className="muted" style={{ margin: '0.25rem 0' }}>
                    {[a.context, a.snippet].filter(Boolean).join(' — ').slice(0, 160)}
                  </p>
                )}
                <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                  <JwOpenButtons
                    url={a.url}
                    wolUrl={a.wolUrl}
                    lank={a.lank}
                    docid={a.docid}
                    language={language}
                    compact
                  />
                  <button
                    className="btn secondary small"
                    type="button"
                    onClick={() => createCardFromArticle(a)}
                  >
                    Crea scheda
                  </button>
                  <button
                    className="btn secondary small"
                    type="button"
                    onClick={() => saveArticleForLater(a)}
                  >
                    <BookmarkPlus size={14} /> Salva per dopo
                  </button>
                  <button
                    className="btn discreto small"
                    type="button"
                    disabled={busy}
                    onClick={() => void generate(a.title, a, kind)}
                  >
                    Prepara nota visita: {MINISTRY_KIND_LABELS[kind]}
                  </button>
                </div>
              </div>
            ))}
            {!searchBusy && articles.length === 0 && (
              <div className="empty">
                Scrivi un tema sopra e tocca <strong>Cerca</strong>.
              </div>
            )}
            <ShowMoreButton
              remaining={pageOf(articles, visibleArticles).remaining}
              label="Mostra altri articoli"
              onShowMore={() => setVisibleArticles((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}

      {tab === 'video' && (
        <section className="panel">
          <div className="section-head">
            <div>
              <h3>
                <span className="row" style={{ gap: 8 }}>
                  <Clapperboard size={18} /> Video ministero
                </span>
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                Dalla sezione «Adunanze e ministero» di jw.org.
              </p>
            </div>
          </div>
          <div className="chip-row" style={{ marginBottom: '0.75rem' }}>
            {MINISTRY_VIDEO_CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`chip ${videoCat === c.key ? 'active' : ''}`}
                onClick={() => setVideoCat(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          {videoBusy && <BusyStatus message="Sto preparando i video…" />}
          <div className="list">
            {pageOf(videos, visibleVideos).visible.map((v) => (
              <div className="list-item" key={v.guid}>
                <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                  {v.image && (
                    <img
                      src={v.image}
                      alt=""
                      width={88}
                      height={50}
                      style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <strong>{decodeHtmlEntities(v.title)}</strong>
                    {v.description && (
                      <p className="muted" style={{ margin: '0.25rem 0' }}>
                        {v.description.slice(0, 140)}
                      </p>
                    )}
                    <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                      {v.duration && <span className="badge">{v.duration}</span>}
                      <JwOpenButtons url={v.url} lank={v.lank} language={language} compact />
                      <button
                        className="btn secondary small"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void generate(
                            v.title,
                            {
                              id: v.guid,
                              title: v.title,
                              snippet: v.description,
                              kind: 'video',
                              section: 'video',
                              url: v.url,
                              lank: v.lank,
                            },
                            kind,
                          )
                        }
                      >
                        Prepara nota visita: {MINISTRY_KIND_LABELS[kind]}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {!videoBusy && videos.length === 0 && (
              <div className="empty">Nessun video in questa categoria.</div>
            )}
            <ShowMoreButton
              remaining={pageOf(videos, visibleVideos).remaining}
              label="Mostra altri video"
              onShowMore={() => setVisibleVideos((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}
    </div>
  )
}
