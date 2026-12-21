import { useState } from 'react'
import { Archive, NotebookPen, PlayCircle, Trash2 } from 'lucide-react'
import { AiSendNotice } from '../components/AiSendNotice'
import { AltroMenu } from '../components/AltroMenu'
import { ExpandableField } from '../components/ExpandableField'
import { JwSearch } from '../components/JwSearch'
import { SectionProgress } from '../components/SectionProgress'
import { StudyFlowGuide } from '../components/StudyFlowGuide'
import { StudyPathsPanel } from '../components/StudyPathsPanel'
import {
  activeTopics,
  archivedTopics,
  statusLabel,
} from '../lib/studyFlow'
import {
  buildStudyStructureFromMaterial,
  mergeStudyStructureIntoTopic,
} from '../lib/studyStructureAi'
import { useAppStore } from '../store/useAppStore'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import type { StudyResource } from '../types'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

export function ArgomentiView() {
  const topics = useAppStore((s) => s.topics)
  const createTopic = useAppStore((s) => s.createTopic)
  const removeTopic = useAppStore((s) => s.removeTopic)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const startSession = useAppStore((s) => s.startSession)
  const archiveTopic = useAppStore((s) => s.archiveTopic)
  const reopenTopic = useAppStore((s) => s.reopenTopic)
  const language = useAppStore((s) => s.settings.language)
  const [title, setTitle] = useState('')
  const [interest, setInterest] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [structureMsg, setStructureMsg] = useState('')
  const [structureBusy, setStructureBusy] = useState(false)
  const [createdTopicId, setCreatedTopicId] = useState<string | null>(null)
  const [failedStructure, setFailedStructure] = useState<{ message: string; retry: () => void } | null>(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [visibleOpen, setVisibleOpen] = useState(LIST_PAGE_SIZE)
  const [visibleClosed, setVisibleClosed] = useState(LIST_PAGE_SIZE)

  async function confirmRemove(id: string, name: string) {
    const ok = await confirmInApp({
      title: 'Eliminare questo argomento?',
      message: `«${name}» verrà eliminato, con il Quaderno e i collegamenti. Le sessioni nel Diario restano. Resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni: puoi ripristinarlo.`,
      confirmLabel: 'Elimina',
      danger: true,
    })
    if (!ok) return
    const before = useAppStore.getState()
    const snapshot = { topics: before.topics, activeTopicId: before.activeTopicId, schedules: before.schedules, decisions: before.decisions, trash: before.trash }
    removeTopic(id)
    showUndoToast(`Argomento «${name}» eliminato.`, () => useAppStore.setState(snapshot))
  }

  async function archiveWithConfirm(id: string, name: string) {
    const ok = await confirmInApp({
      title: 'Archiviare questo argomento?',
      message: `«${name}» passa tra gli archiviati e non occupa più la lista attiva. Non viene eliminato: puoi riaprirlo quando vuoi.`,
      confirmLabel: 'Archivia',
    })
    if (!ok) return
    archiveTopic(id)
    setStatusMsg(`«${name}» archiviato. Lo trovi sotto, in «Mostra archiviati».`)
    showUndoToast(`«${name}» archiviato.`, () => reopenTopic(id), 'Annulla archiviazione')
  }

  async function changeStatus(topic: (typeof topics)[number], status: typeof topic.status) {
    if (status === topic.status) return
    if (status === 'completato') {
      await archiveWithConfirm(topic.id, topic.title)
      return
    }
    updateTopic(topic.id, { status })
    setStatusMsg(`Stato di «${topic.title}»: ${statusLabel(status)}. Salvato.`)
  }

  async function structureForCreated(id: string, res: StudyResource) {
    setStructureBusy(true)
    setFailedStructure(null)
    setStructureMsg(`Argomento «${res.title}» creato. Sto preparando obiettivi e domande sul materiale…`)
    try {
      const structure = await buildStudyStructureFromMaterial({
        title: res.title,
        notes: res.notes,
        kind: res.kind,
      })
      const latest = useAppStore.getState().topics.find((t) => t.id === id)
      if (!latest) return
      updateTopic(id, mergeStudyStructureIntoTopic(latest, structure))
      setStructureMsg(structure.localReason
        ? `Argomento creato con una bozza locale. ${structure.localReason} Aprilo nel Quaderno per vederlo.`
        : `«${res.title}» pronto nel Quaderno, con obiettivi e domande sul materiale.`)
    } catch (e) {
      setStructureMsg(`Argomento «${res.title}» creato e salvato.`)
      setFailedStructure({
        message: `La preparazione AI non è riuscita: ${toSimpleError(e, 'servizio non disponibile in questo momento.')}`,
        retry: () => void structureForCreated(id, res),
      })
    } finally {
      setStructureBusy(false)
    }
  }

  const matchingTopics = topics.filter((topic) =>
    `${topic.title} ${topic.interest || ''}`.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it')))
  const openTopics = activeTopics(matchingTopics)
  const closedTopics = archivedTopics(matchingTopics)
  const pagedOpen = pageOf(openTopics, visibleOpen)
  const pagedClosed = pageOf(closedTopics, visibleClosed)

  function create(open: 'sessione' | 'quaderno') {
    if (!title.trim()) return
    const id = createTopic(title, interest)
    setTitle('')
    setInterest('')
    if (open === 'sessione') startSession(id)
    else setActiveTopic(id)
  }

  return (
    <div className="stack">
      <StudyFlowGuide current="argomenti" />
      <SectionProgress section="argomenti" />
      <StudyPathsPanel />
      <div className="split">
        <section className="panel">
          <div className="section-head">
            <div>
              <p className="section-kicker">1 · Argomenti</p>
              <h2>Argomenti</h2>
              <p className="lede">
                Cosa vuoi studiare? Qui crei l’argomento. Poi lo studi in Sessione, lo annoti nel Quaderno e le
                sessioni finite restano nel Diario. Quando hai finito, archivialo.
              </p>
            </div>
          </div>

          <div className="field">
            <label htmlFor="topic-title">Nuovo argomento</label>
            <input
              id="topic-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Es. Rafforzare la preghiera"
            />
          </div>
          <ExpandableField
            label="Perché ti interessa"
            value={interest}
            onChange={setInterest}
            placeholder="Cosa vorresti capire o migliorare?"
          />
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button
              className="btn accent"
              type="button"
              disabled={!title.trim()}
              onClick={() => create('sessione')}
            >
              <PlayCircle size={16} /> Crea e inizia sessione
            </button>
            <button
              className="btn discreto"
              type="button"
              disabled={!title.trim()}
              onClick={() => create('quaderno')}
            >
              <NotebookPen size={16} /> Crea e apri Quaderno
            </button>
          </div>

          <div className="list" style={{ marginTop: '1rem' }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>Attivi</h3>
            <input type="search" aria-label="Cerca argomenti" placeholder="Cerca argomenti"
              value={query} onChange={(event) => { setQuery(event.target.value); setVisibleOpen(LIST_PAGE_SIZE); setVisibleClosed(LIST_PAGE_SIZE) }} />
            {statusMsg && (
              <p className="muted" role="status" aria-live="polite" style={{ margin: '0.5rem 0' }}>
                {statusMsg}
              </p>
            )}
            {openTopics.length === 0 && (
              <div className="empty">
                Nessun argomento attivo. Creane uno qui o da un suggerimento jw.org.
              </div>
            )}
            {pagedOpen.visible.map((t) => (
              <div className="list-item" key={t.id}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  {renameId === t.id ? (
                    <div className="row" style={{ flex: 1, flexWrap: 'wrap', gap: 8 }}>
                      <input
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        aria-label="Nuovo titolo"
                        style={{ flex: 1, minWidth: 140 }}
                        autoFocus
                      />
                      <button
                        className="btn accent small"
                        type="button"
                        disabled={!renameDraft.trim()}
                        onClick={() => {
                          updateTopic(t.id, { title: renameDraft.trim() })
                          setRenameId(null)
                        }}
                      >
                        Salva
                      </button>
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => setRenameId(null)}
                      >
                        Annulla
                      </button>
                    </div>
                  ) : (
                    <strong>{t.title}</strong>
                  )}
                  <span className="badge">{statusLabel(t.status)}</span>
                </div>
                {t.interest && (
                  <p className="muted" style={{ margin: 0 }}>
                    {t.interest}
                  </p>
                )}
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <select
                    value={t.status}
                    aria-label={`Stato di ${t.title}`}
                    onChange={(e) => void changeStatus(t, e.target.value as typeof t.status)}
                  >
                    <option value="da_iniziare">Da iniziare</option>
                    <option value="in_corso">In corso</option>
                    <option value="approfondire">Da approfondire</option>
                    <option value="completato">Archiviato</option>
                  </select>
                  <button
                    className="btn secondary small"
                    type="button"
                    onClick={() => startSession(t.id)}
                  >
                    <PlayCircle size={14} /> Sessione
                  </button>
                  <button
                    className="btn discreto small"
                    type="button"
                    onClick={() => setActiveTopic(t.id)}
                  >
                    <NotebookPen size={14} /> Quaderno
                  </button>
                  <AltroMenu ariaLabel={`Altro: altre azioni per ${t.title}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameId(t.id)
                        setRenameDraft(t.title)
                      }}
                    >
                      Rinomina
                    </button>
                    <button type="button" onClick={() => void archiveWithConfirm(t.id, t.title)}>
                      <Archive size={14} /> Archivia
                    </button>
                    <button
                      type="button"
                      className="danger"
                      aria-label={`Elimina argomento ${t.title}`}
                      onClick={() => confirmRemove(t.id, t.title)}
                    >
                      <Trash2 size={14} /> Elimina argomento
                    </button>
                  </AltroMenu>
                </div>
              </div>
            ))}
            <ShowMoreButton
              remaining={pagedOpen.remaining}
              label="Mostra altri argomenti"
              onShowMore={() => setVisibleOpen((count) => count + LIST_PAGE_SIZE)}
            />
          </div>

          {closedTopics.length > 0 && (
            <div style={{ marginTop: '1.25rem' }}>
              <button
                className="btn ghost"
                type="button"
                style={{ color: 'inherit', paddingLeft: 0 }}
                onClick={() => setShowArchived((v) => !v)}
              >
                {showArchived ? 'Nascondi' : 'Mostra'} archiviati ({closedTopics.length})
              </button>
              {showArchived && (
                <div className="list" style={{ marginTop: '0.5rem' }}>
                  {pagedClosed.visible.map((t) => (
                    <div className="list-item" key={t.id}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <strong>{t.title}</strong>
                        <span className="badge">Archiviato</span>
                      </div>
                      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                        <button
                          className="btn discreto small"
                          type="button"
                          onClick={() => {
                            reopenTopic(t.id)
                            setActiveTopic(t.id)
                          }}
                        >
                          Riapri nel Quaderno
                        </button>
                        <AltroMenu ariaLabel={`Altro: altre azioni per ${t.title}`}>
                          <button
                            type="button"
                            className="danger"
                            aria-label={`Elimina argomento ${t.title}`}
                            onClick={() => confirmRemove(t.id, t.title)}
                          >
                            <Trash2 size={14} /> Elimina argomento
                          </button>
                        </AltroMenu>
                      </div>
                    </div>
                  ))}
                  <ShowMoreButton
                    remaining={pagedClosed.remaining}
                    label="Mostra altri archiviati"
                    onShowMore={() => setVisibleClosed((count) => count + LIST_PAGE_SIZE)}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="section-head">
            <div>
              <p className="section-kicker">jw.org</p>
              <h2>Suggerimenti</h2>
              <p className="lede">
                Cerca articoli e video, poi crea un argomento dal titolo che ti colpisce
              </p>
            </div>
          </div>
          <AiSendNotice what="il titolo e le note del materiale che scegli, quando crei un argomento da un suggerimento e l’app prepara obiettivi e domande," />
          <JwSearch
            language={language}
            onPickQuery={(q) => {
              if (!title) setTitle(q)
            }}
            onAddResource={(res) => {
              if (structureBusy) return
              const id = createTopic(res.title, res.notes || 'Trovato su jw.org')
              const topic = useAppStore.getState().topics.find((t) => t.id === id)
              if (topic) {
                useAppStore.getState().updateTopic(id, {
                  resources: [...topic.resources, res],
                  status: 'in_corso',
                })
              }
              // L'esito si vede qui, dove Andrea ha toccato: niente salto
              // nel Quaderno mentre l'AI sta ancora preparando.
              setCreatedTopicId(id)
              void structureForCreated(id, res)
            }}
          />
          {structureMsg && (
            <p className="muted" role="status" aria-live="polite" style={{ margin: '0.65rem 0 0' }}>
              {structureMsg}
            </p>
          )}
          <BusyStatus message={structureBusy ? 'Sto preparando obiettivi e domande…' : ''} />
          {failedStructure && (
            <ErrorRetry message={failedStructure.message} onRetry={failedStructure.retry} busy={structureBusy} />
          )}
          {createdTopicId && !structureBusy && (
            <div style={{ marginTop: '0.65rem' }}>
              <button
                className="btn accent"
                type="button"
                onClick={() => setActiveTopic(createdTopicId)}
              >
                <NotebookPen size={16} /> Apri nel Quaderno
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
