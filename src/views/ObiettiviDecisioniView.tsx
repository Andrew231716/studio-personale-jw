import { useState } from 'react'
import { CheckCircle2, Compass, Plus, Trash2 } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { ExpandableField } from '../components/ExpandableField'
import { SectionProgress } from '../components/SectionProgress'
import { uid } from '../lib/id'
import { decisionStatusLabel } from '../lib/studyMethod'
import { normalizeJwItalian } from '../lib/jwItalianTerms'
import { useAppStore } from '../store/useAppStore'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { SavedNote } from '../components/WorkStatus'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'
import { formatItalianDate, isDueSoon, localDateKey } from '../lib/goalDates'

export function ObiettiviDecisioniView() {
  const decisions = useAppStore((s) => s.decisions)
  const updateDecision = useAppStore((s) => s.updateDecision)
  const setActiveDecision = useAppStore((s) => s.setActiveDecision)
  const setView = useAppStore((s) => s.setView)

  const [filter, setFilter] = useState<'tutti' | 'da_fare' | 'fatti' | 'scadenza'>('tutti')
  const [newGoalFor, setNewGoalFor] = useState<string | null>(null)
  // Bozze separate: quella del modulo in alto e quella dentro una
  // decisione non si devono cancellare a vicenda.
  const [draftTitle, setDraftTitle] = useState('')
  const [draftDue, setDraftDue] = useState('')
  const [inlineDraftTitle, setInlineDraftTitle] = useState('')
  const [visibleDecisions, setVisibleDecisions] = useState(LIST_PAGE_SIZE)
  const [pickDecisionId, setPickDecisionId] = useState('')
  const [goalMsg, setGoalMsg] = useState('')
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: mostra tutti gli obiettivi, così quello cercato si vede.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'obiettivo' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setFilter('tutti')
    setVisibleDecisions(Number.MAX_SAFE_INTEGER)
  }

  const today = localDateKey()

  const rows = decisions
    .map((d) => ({
      decision: d,
      goals: d.goals || [],
    }))
    .filter((r) => r.goals.length > 0 || r.decision.status === 'decisa')

  const totalGoals = rows.reduce((n, r) => n + r.goals.length, 0)
  const doneGoals = rows.reduce((n, r) => n + r.goals.filter((g) => g.done).length, 0)

  function addGoal(decisionId: string, title: string, dueDate?: string) {
    const text = normalizeJwItalian(title.trim())
    if (!text) return
    const decision = decisions.find((d) => d.id === decisionId)
    if (!decision) return
    const goalId = uid('goal')
    updateDecision(decisionId, {
      goals: [
        ...(decision.goals || []),
        {
          id: goalId,
          title: text,
          done: false,
          notes: '',
          dueDate: dueDate || undefined,
          createdAt: new Date().toISOString(),
        },
      ],
    })
    setDraftTitle('')
    setDraftDue('')
    setInlineDraftTitle('')
    setNewGoalFor(null)
    setPickDecisionId('')
    setFilter('tutti')
    setGoalMsg(`Obiettivo aggiunto: «${text}». Salvato.`)
    window.setTimeout(() => {
      const element = document.getElementById(`studio-search-obiettivo-${goalId}`)
      element?.scrollIntoView({ block: 'center' })
      element?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus({ preventScroll: true })
    }, 60)
  }

  async function removeGoal(decisionId: string, goal: { id: string; title: string }) {
    const ok = await confirmInApp({
      title: 'Eliminare questo obiettivo?',
      message: `«${goal.title}» verrà eliminato. Subito dopo potrai annullare per qualche secondo.`,
      confirmLabel: 'Elimina obiettivo',
      danger: true,
    })
    if (!ok) return
    const decision = useAppStore.getState().decisions.find((d) => d.id === decisionId)
    if (!decision) return
    const before = decision.goals || []
    updateDecision(decisionId, { goals: before.filter((x) => x.id !== goal.id) })
    setGoalMsg(`Obiettivo «${goal.title}» eliminato.`)
    showUndoToast(`Obiettivo «${goal.title}» eliminato.`, () =>
      updateDecision(decisionId, { goals: before }),
    )
  }

  const anyGoalInFilter = rows.some(({ goals }) =>
    goals.some((g) => {
      if (filter === 'da_fare') return !g.done
      if (filter === 'fatti') return g.done
      if (filter === 'scadenza') return !g.done && isDueSoon(g.dueDate, today)
      return true
    }),
  )
  const pagedRows = pageOf(rows, visibleDecisions)

  return (
    <div className="stack">
      <SectionProgress section="obiettiviDecisioni" />
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <p className="section-kicker">Collegato a Decisioni</p>
            <h2>Obiettivi</h2>
          </div>
          <AltroMenu ariaLabel="Altro: altre azioni negli Obiettivi">
            <button type="button" onClick={() => setView('decisioni')}>
              <Compass size={16} /> Vai a Decisioni
            </button>
          </AltroMenu>
        </div>
        <p className="lede">
          Qui gestisci progresso, modifiche ed eliminazioni degli obiettivi nati dalle decisioni. «In scadenza» vuol dire: già scaduti, di oggi, o entro 7 giorni.
          {totalGoals > 0 ? ` ${doneGoals}/${totalGoals} completati.` : ''}
        </p>
        <SavedNote text="I campi di testo si salvano con «Salva» quando li chiudi (se chiudi senza salvare, ti chiedo prima cosa farne). Gli altri campi si salvano mentre li cambi." />
        {goalMsg && <p className="muted" role="status" aria-live="polite">{goalMsg}</p>}
        {totalGoals > 0 && (
          <div className="chip-row" style={{ marginTop: '0.65rem' }}>
            {(
              [
                ['tutti', 'Tutti'],
                ['da_fare', 'Da fare'],
                ['scadenza', 'In scadenza'],
                ['fatti', 'Completati'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip ${filter === id ? 'active' : ''}`}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Aggiungi obiettivo</h3>
        {decisions.length === 0 ? (
          <div className="empty">
            Nessuna decisione ancora.
            <div style={{ marginTop: '0.75rem' }}>
              <button className="btn discreto" type="button" onClick={() => setView('decisioni')}>
                <Compass size={16} /> Vai a Decisioni
              </button>
            </div>
          </div>
        ) : (
          <div className="stack">
            <div className="field">
              <label htmlFor="goal-decision">Decisione</label>
              <select
                id="goal-decision"
                value={pickDecisionId}
                onChange={(e) => setPickDecisionId(e.target.value)}
              >
                <option value="">Scegli…</option>
                {decisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="goal-title">Nuovo obiettivo</label>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <input
                  id="goal-title"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Es. Parlare con l’anziano questa settimana"
                  style={{ flex: 1, minWidth: 160 }}
                />
                <input
                  type="date"
                  value={draftDue}
                  onChange={(e) => setDraftDue(e.target.value)}
                  aria-label="Scadenza"
                  title="Scadenza"
                />
                <button
                  className="btn accent"
                  type="button"
                  disabled={!pickDecisionId || !draftTitle.trim()}
                  onClick={() => addGoal(pickDecisionId, draftTitle, draftDue || undefined)}
                >
                  <Plus size={16} /> Aggiungi
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {rows.length === 0 ? (
        <section className="panel empty">
          Nessun obiettivo ancora. Aggiungine uno sopra, oppure apri Decisioni e genera i passi.
          <div style={{ marginTop: '0.85rem' }}>
            <button className="btn discreto" type="button" onClick={() => setView('decisioni')}>
              <Compass size={16} /> Vai a Decisioni
            </button>
          </div>
        </section>
      ) : (
        pagedRows.visible.map(({ decision, goals }) => {
          const visible = goals.filter((g) => {
            if (filter === 'da_fare') return !g.done
            if (filter === 'fatti') return g.done
            if (filter === 'scadenza') {
              return !g.done && isDueSoon(g.dueDate, today)
            }
            return true
          }).sort((a, b) => Number(a.done) - Number(b.done)
            || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
          if (filter !== 'tutti' && visible.length === 0 && goals.length > 0) {
            return (
              <section className="panel" key={decision.id}>
                <h3>{decision.title}</h3>
                <p className="muted">
                  Nessun obiettivo in questo filtro. Tocca «Tutti» qui sopra per vederli tutti.
                </p>
              </section>
            )
          }
          return (
            <section className="panel" key={decision.id}>
              <div className="section-head">
                <div>
                  <h3>{decision.title}</h3>
                  <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                    {decisionStatusLabel(decision.status)}
                    {(decision.chosenDecision || '').trim()
                      ? ` · ${decision.chosenDecision!.trim().slice(0, 120)}`
                      : ''}
                  </p>
                </div>
                <button
                  className="btn discreto small"
                  type="button"
                  onClick={() => {
                    setActiveDecision(decision.id)
                    setView('decisioni')
                  }}
                >
                  Apri decisione
                </button>
              </div>

              {goals.length === 0 ? (
                <div className="empty">
                  Nessun obiettivo su questa decisione.
                  <div style={{ marginTop: '0.65rem' }}>
                    {newGoalFor === decision.id ? (
                      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                        <input
                          value={inlineDraftTitle}
                          onChange={(e) => setInlineDraftTitle(e.target.value)}
                          placeholder="Scrivi l’obiettivo…"
                          style={{ flex: 1, minWidth: 140 }}
                        />
                        <button
                          className="btn secondary small"
                          type="button"
                          disabled={!inlineDraftTitle.trim()}
                          onClick={() => addGoal(decision.id, inlineDraftTitle)}
                        >
                          Salva
                        </button>
                      </div>
                    ) : (
                      <button
                        className="btn discreto small"
                        type="button"
                        onClick={() => {
                          setNewGoalFor(decision.id)
                          setInlineDraftTitle('')
                        }}
                      >
                        <Plus size={14} /> Aggiungi obiettivo
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="list">
                  {visible.map((g, idx) => (
                    <div className="list-item" key={g.id} id={`studio-search-obiettivo-${g.id}`} tabIndex={-1}>
                      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                        <label className="row" style={{ gap: 8, cursor: 'pointer', flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={g.done}
                            onChange={(e) =>
                              updateDecision(decision.id, {
                                goals: goals.map((x) =>
                                  x.id === g.id ? { ...x, done: e.target.checked } : x,
                                ),
                              })
                            }
                          />
                          <span className={g.done ? 'goal-done-label' : undefined}>
                            {g.done ? (
                              <>
                                <CheckCircle2
                                  size={14}
                                  style={{ marginRight: 4, verticalAlign: 'middle' }}
                                />
                                Fatto
                              </>
                            ) : (
                              'Da fare'
                            )}
                          </span>
                        </label>
                        <AltroMenu ariaLabel={`Altro: altre azioni per l’obiettivo ${idx + 1}`}>
                          <button
                            type="button"
                            className="danger"
                            aria-label={`Elimina obiettivo ${idx + 1}`}
                            onClick={() => void removeGoal(decision.id, g)}
                          >
                            <Trash2 size={14} /> Elimina obiettivo
                          </button>
                        </AltroMenu>
                      </div>
                      <ExpandableField
                        label={`Obiettivo ${idx + 1}`}
                        value={g.title}
                        onChange={(value) =>
                          updateDecision(decision.id, {
                            goals: goals.map((x) =>
                              x.id === g.id
                                ? { ...x, title: normalizeJwItalian(value) }
                                : x,
                            ),
                          })
                        }
                        rows={2}
                      />
                      <div className="field">
                        <label htmlFor={`obj-due-${g.id}`}>Scadenza</label>
                        <input
                          id={`obj-due-${g.id}`}
                          type="date"
                          value={g.dueDate || ''}
                          onChange={(e) =>
                            updateDecision(decision.id, {
                              goals: goals.map((x) =>
                                x.id === g.id
                                  ? { ...x, dueDate: e.target.value || undefined }
                                  : x,
                              ),
                            })
                          }
                        />
                        {g.dueDate && !g.done && (
                          <p
                            className={`muted ${
                              g.dueDate < today
                                ? 'goal-due-overdue'
                                : g.dueDate === today
                                  ? 'goal-due-today'
                                  : ''
                            }`}
                            style={{ margin: '0.35rem 0 0' }}
                          >
                            {g.dueDate < today
                              ? 'Scaduto'
                              : g.dueDate === today
                                ? 'Scade oggi'
                                : `Entro il ${formatItalianDate(g.dueDate)}`}
                          </p>
                        )}
                      </div>
                      <ExpandableField
                        label={`Note ${idx + 1}`}
                        value={g.notes || ''}
                        placeholder="Appunti…"
                        onChange={(value) =>
                          updateDecision(decision.id, {
                            goals: goals.map((x) =>
                              x.id === g.id ? { ...x, notes: value } : x,
                            ),
                          })
                        }
                        rows={2}
                      />
                    </div>
                  ))}
                  <button
                    className="btn discreto"
                    type="button"
                    onClick={() => {
                      setNewGoalFor(decision.id)
                      setInlineDraftTitle('')
                    }}
                  >
                    <Plus size={14} /> Aggiungi obiettivo a questa decisione
                  </button>
                  {newGoalFor === decision.id && (
                    <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <input
                        value={inlineDraftTitle}
                        onChange={(e) => setInlineDraftTitle(e.target.value)}
                        placeholder="Scrivi l’obiettivo…"
                        style={{ flex: 1, minWidth: 140 }}
                        autoFocus
                      />
                      <button
                        className="btn secondary small"
                        type="button"
                        disabled={!inlineDraftTitle.trim()}
                        onClick={() => addGoal(decision.id, inlineDraftTitle)}
                      >
                        Salva
                      </button>
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => setNewGoalFor(null)}
                      >
                        Annulla
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        })
      )}
      {filter !== 'tutti' && totalGoals > 0 && !anyGoalInFilter && (
        <section className="panel empty" role="status">
          Nessun obiettivo in questo filtro. Tocca «Tutti» qui sopra per vederli tutti.
        </section>
      )}
      <ShowMoreButton
        remaining={pagedRows.remaining}
        label="Mostra altre decisioni"
        onShowMore={() => setVisibleDecisions((count) => count + LIST_PAGE_SIZE)}
      />
    </div>
  )
}
