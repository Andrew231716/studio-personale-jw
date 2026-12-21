import { AltroMenu } from './AltroMenu'
import { useState } from 'react'
import { Check, ExternalLink, PlayCircle, Plus, Route, Trash2 } from 'lucide-react'
import { confirmInApp, showUndoToast } from './confirmInApp'
import { createStudyPath, FINAL_CHECK_QUESTIONS, pathProgress } from '../lib/studyPaths'
import { uid } from '../lib/id'
import { useAppStore } from '../store/useAppStore'
import { SavedNote } from './WorkStatus'
import { ShowMoreButton } from './ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

/** Piano di studio a percorso: tappe settimanali su un tema (proposta 22). */
export function StudyPathsPanel() {
  const topics = useAppStore((s) => s.topics)
  const paths = useAppStore((s) => s.studyPaths)
  const addPath = useAppStore((s) => s.addStudyPath)
  const updatePath = useAppStore((s) => s.updateStudyPath)
  const removePath = useAppStore((s) => s.removeStudyPath)
  const startSession = useAppStore((s) => s.startSession)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [topicId, setTopicId] = useState('')
  const [weeks, setWeeks] = useState(4)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [newStep, setNewStep] = useState('')
  const [message, setMessage] = useState('')
  const [visiblePaths, setVisiblePaths] = useState(LIST_PAGE_SIZE)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri proprio quel percorso, evidenziato.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'percorso' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setSelectedId(searchLanding.id)
    setOpen(true)
  }

  const selected = paths.find((p) => p.id === selectedId) || paths[0] || null
  const pagedPaths = pageOf(paths, visiblePaths)
  const progress = selected ? pathProgress(selected) : null

  function create() {
    const topic = topics.find((t) => t.id === topicId) || null
    const name = title.trim() || topic?.title || ''
    if (!name) { setMessage('Scrivi un tema, oppure scegli un argomento già creato.'); return }
    const path = createStudyPath({ title: name, topic, weeks })
    addPath(path)
    setSelectedId(path.id)
    setTitle('')
    setMessage(`Percorso «${path.title}» creato: ${path.weeks} tappe, una a settimana.`)
  }

  function toggleStep(stepId: string) {
    if (!selected) return
    const steps = selected.steps.map((s) =>
      s.id === stepId ? { ...s, done: !s.done, doneAt: !s.done ? new Date().toISOString() : undefined } : s)
    const allDone = steps.length > 0 && steps.every((s) => s.done)
    const completedAt = allDone ? selected.completedAt || steps.map((s) => s.doneAt || '').sort().at(-1) : undefined
    updatePath(selected.id, { steps, completedAt })
  }

  async function remove() {
    if (!selected) return
    const ok = await confirmInApp({
      title: 'Eliminare questo percorso?',
      message: `«${selected.title}» resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni: puoi ripristinarlo.`,
      confirmLabel: 'Elimina', danger: true,
    })
    if (!ok) return
    const before = useAppStore.getState()
    const snapshot = { studyPaths: before.studyPaths, trash: before.trash }
    removePath(selected.id)
    setSelectedId(null)
    showUndoToast(`Percorso «${selected.title}» eliminato.`, () => useAppStore.setState(snapshot))
  }

  const nextStep = selected ? pathProgress(selected).next : null
  return (
    <details
      className="panel study-paths-panel"
      style={{ marginTop: '1rem' }}
      open={open}
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary className="study-paths-summary">
        Percorsi settimanali{paths.length ? ` (${paths.length})` : ''}
        {selected && nextStep ? ` · prossima tappa: ${nextStep.title}` : ''}
        {paths.length === 0 ? ' · crea il primo quando vuoi' : ''}
      </summary>
      {open && (
        <>
      <div className="section-head" style={{ marginTop: '0.85rem' }}>
        <div>
          <p className="section-kicker">Percorso di studio</p>
          <h2>Un tema, settimana dopo settimana</h2>
          <p className="lede">Crea un percorso con tappe ordinate. Ogni tappa ha un obiettivo semplice e un materiale da cercare su jw.org. Da ogni tappa puoi partire con una sessione.</p>
        </div>
        {selected && (
          <AltroMenu ariaLabel="Altro: altre azioni per il percorso di studio">
            <button type="button" className="danger" onClick={remove}>
              <Trash2 size={16} /> Elimina percorso
            </button>
          </AltroMenu>
        )}
      </div>

      <div className="field">
        <label htmlFor="path-title">Tema del percorso</label>
        <input id="path-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. La preghiera" />
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <label>
          Da un argomento già creato{' '}
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)} aria-label="Argomento di partenza">
            <option value="">Nessuno, tema nuovo</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <label>
          Settimane{' '}
          <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} aria-label="Numero di settimane">
            {[2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="btn secondary" type="button" onClick={create}><Route size={16} /> Crea percorso</button>
      </div>
      {message && <p className="muted">{message}</p>}

      {paths.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.75rem' }}>
          {pagedPaths.visible.map((p) => (
            <button key={p.id} type="button" className={`btn small ${selected?.id === p.id ? '' : 'secondary'}`}
              onClick={() => setSelectedId(p.id)}>
              {p.title} · {pathProgress(p).done}/{pathProgress(p).total}
            </button>
          ))}
          <ShowMoreButton
            remaining={pagedPaths.remaining}
            label="Mostra altri percorsi"
            onShowMore={() => setVisiblePaths((count) => count + LIST_PAGE_SIZE)}
          />
        </div>
      )}

      {selected && progress && (
        <div
          className="stack"
          style={{ marginTop: '1rem' }}
          id={`studio-search-percorso-${selected.id}`}
          tabIndex={-1}
        >
          <strong>{selected.title}</strong>
          <p className="muted" style={{ margin: 0 }}>
            {progress.done} tappe fatte su {progress.total} ({progress.percent}%).
            {progress.next ? ` Prossima tappa: ${progress.next.title}.` : ' Tutte le tappe sono fatte: complimenti!'}
          </p>
          <div className="list">
            {selected.steps.map((step) => (
              <div className="list-item" key={step.id}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{step.done ? '✓ ' : ''}{step.title}</strong>
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    {!step.done && (
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() =>
                          startSession(selected.topicId, 'completa', step.goal || step.title)
                        }
                      >
                        <PlayCircle size={14} /> Sessione su questa tappa
                      </button>
                    )}
                    <button type="button" className={`btn small ${step.done ? 'discreto' : 'discreto'}`} onClick={() => toggleStep(step.id)}>
                      <Check size={14} /> {step.done ? 'Segna da fare' : 'Segna fatta'}
                    </button>
                  </div>
                </div>
                {step.goal && <p className="muted" style={{ margin: '0.25rem 0' }}>{step.goal}</p>}
                {step.materialUrl && (
                  <a href={step.materialUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> {step.materialTitle || 'Cerca su jw.org'}
                  </a>
                )}
              </div>
            ))}
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input value={newStep} onChange={(e) => setNewStep(e.target.value)} placeholder="Nuova tappa…" aria-label="Nuova tappa" style={{ flex: 1, minWidth: 160 }} />
            <button type="button" className="btn secondary" disabled={!newStep.trim()} onClick={() => {
              updatePath(selected.id, { steps: [...selected.steps, { id: uid('tappa'), title: newStep.trim(), goal: '', materialTitle: '', materialUrl: '', done: false }] })
              setNewStep('')
            }}><Plus size={16} /> Aggiungi tappa</button>
          </div>
          <div className="field">
            <label htmlFor="path-final">Verifica finale gentile</label>
            <p className="muted" style={{ margin: '0 0 0.35rem' }}>{FINAL_CHECK_QUESTIONS.join(' ')}</p>
            <textarea id="path-final" rows={4} value={selected.finalReflection}
              onChange={(e) => updatePath(selected.id, { finalReflection: e.target.value })}
              placeholder="Scrivi con calma, senza voti: cosa porti con te da questo percorso?" />
            <SavedNote text="I campi di testo si salvano con «Salva» quando li chiudi (se chiudi senza salvare, ti chiedo prima cosa farne). Gli altri campi si salvano mentre li cambi." />
          </div>
        </div>
      )}
        </>
      )}
    </details>
  )
}
