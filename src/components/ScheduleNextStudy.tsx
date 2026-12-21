import { useMemo, useRef, useState } from 'react'
import { CalendarPlus, Pencil, PlayCircle, Trash2 } from 'lucide-react'
import {
  defaultNextStudyLocalInput,
  downloadAppleCalendarEvent,
  formatScheduleLabel,
  isoToLocalInput,
  localInputToIso,
} from '../lib/calendar'
import { uid } from '../lib/id'
import { parseProgramMinutes, PROGRAM_MINUTES_MAX, PROGRAM_MINUTES_MIN } from '../lib/programMinutes'
import { useAppStore } from '../store/useAppStore'
import type { ScheduledStudy } from '../types'
import { confirmInApp, showUndoToast } from './confirmInApp'

interface Props {
  topicId?: string | null
  topicTitle?: string
  defaultTitle?: string
  defaultNotes?: string
  compact?: boolean
}

export function ScheduleNextStudy({
  topicId = null,
  topicTitle = '',
  defaultTitle,
  defaultNotes = '',
  compact = false,
}: Props) {
  const topics = useAppStore((s) => s.topics)
  const schedules = useAppStore((s) => s.schedules)
  const addSchedule = useAppStore((s) => s.addSchedule)
  const updateSchedule = useAppStore((s) => s.updateSchedule)
  const removeSchedule = useAppStore((s) => s.removeSchedule)
  const startSession = useAppStore((s) => s.startSession)
  const searchLanding = useAppStore((s) => s.searchLanding)
  const formRef = useRef<HTMLDivElement>(null)
  const whenRef = useRef<HTMLInputElement>(null)

  const [when, setWhen] = useState(defaultNextStudyLocalInput(24))
  const [minutes, setMinutes] = useState('25')
  const [minutesError, setMinutesError] = useState('')
  const [reminder, setReminder] = useState(15)
  const [title, setTitle] = useState(defaultTitle || topicTitle || 'Prossimo studio personale')
  const [notes, setNotes] = useState(defaultNotes)
  const [selectedTopic, setSelectedTopic] = useState(topicId || '')
  const [feedback, setFeedback] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)

  const upcoming = useMemo(
    () =>
      [...schedules]
        .filter(
          (s) =>
            new Date(s.startsAt).getTime() >= Date.now() - 60_000 ||
            // Dalla ricerca globale anche uno studio passato si deve vedere.
            (searchLanding?.kind === 'programma' && searchLanding.id === s.id),
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [schedules, searchLanding],
  )

  function createAndAddToApple() {
    if (!when) {
      setFeedback('Scegli data e ora.')
      return
    }
    const parsedMinutes = parseProgramMinutes(minutes)
    if (!parsedMinutes.ok) {
      setMinutesError(parsedMinutes.message)
      setFeedback(parsedMinutes.message)
      return
    }
    setMinutesError('')
    const durationMinutes = parsedMinutes.minutes
    const topic = topics.find((t) => t.id === selectedTopic)
    if (editingId) {
      const patch: Partial<ScheduledStudy> = {
        title: title.trim() || 'Studio JW Studio',
        topicId: topic?.id || topicId || null,
        topicTitle: topic?.title || topicTitle || '',
        startsAt: localInputToIso(when),
        durationMinutes,
        reminderMinutes: reminder,
        notes: notes.trim(),
      }
      updateSchedule(editingId, patch)
      const updated = { ...(schedules.find((s) => s.id === editingId) || {}), ...patch } as ScheduledStudy
      downloadAppleCalendarEvent({
        id: editingId,
        createdAt: updated.createdAt || new Date().toISOString(),
        ...patch,
      } as ScheduledStudy)
      setEditingId(null)
      setFeedback('Evento aggiornato. Su iPhone si apre la richiesta di aggiungerlo al Calendario; se invece scarichi il file del calendario, lo trovi in File, nella cartella Download.')
      return
    }
    const event: ScheduledStudy = {
      id: uid('cal'),
      title: title.trim() || 'Studio JW Studio',
      topicId: topic?.id || topicId || null,
      topicTitle: topic?.title || topicTitle || '',
      startsAt: localInputToIso(when),
      durationMinutes,
      reminderMinutes: reminder,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    }
    addSchedule(event)
    downloadAppleCalendarEvent(event)
    setFeedback(
      'Evento salvato qui. Su iPhone si apre la richiesta di aggiungerlo al Calendario; se invece scarichi il file del calendario, lo trovi in File, nella cartella Download, e da lì lo apri per aggiungerlo al Calendario Apple.',
    )
  }

  function beginEdit(s: ScheduledStudy) {
    setEditingId(s.id)
    setWhen(isoToLocalInput(s.startsAt))
    setMinutes(String(s.durationMinutes))
    setMinutesError('')
    setReminder(s.reminderMinutes)
    setTitle(s.title)
    setNotes(s.notes || '')
    setSelectedTopic(s.topicId || '')
    setFeedback(`Stai modificando «${s.title}»: cambia i campi qui sopra e salva.`)
    // Il form è sopra l'elenco: portalo in vista e metti a fuoco la data.
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ block: 'start' })
      whenRef.current?.focus({ preventScroll: true })
    }, 60)
  }

  async function removeWithConfirm(s: ScheduledStudy) {
    const ok = await confirmInApp({
      title: 'Eliminare questo studio programmato?',
      message: `«${s.title}» verrà tolto dal programma. Subito dopo potrai annullare per qualche secondo.`,
      confirmLabel: 'Elimina',
      danger: true,
    })
    if (!ok) return
    const snapshot = { schedules: useAppStore.getState().schedules }
    if (editingId === s.id) setEditingId(null)
    removeSchedule(s.id)
    setFeedback(`Studio programmato «${s.title}» eliminato.`)
    showUndoToast(`Studio programmato «${s.title}» eliminato.`, () =>
      useAppStore.setState(snapshot),
    )
  }

  return (
    <div className={`stack ${compact ? 'schedule-compact' : ''}`} ref={formRef}>
      <div>
        <p className="section-kicker">Calendario</p>
        <h2 style={{ margin: 0 }}>Programma il prossimo studio</h2>
        <p className="lede">
          Scegli data e ora, poi aggiungi l’evento al Calendario Apple
        </p>
      </div>

      {/* Data/ora a tutta larghezza: su iOS datetime-local sborda se stretto in griglia */}
      <div className="field">
        <label htmlFor="sched-when">Data e ora</label>
        <input
          ref={whenRef}
          id="sched-when"
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="sched-min">Durata (minuti)</label>
          <input
            id="sched-min"
            type="number"
            inputMode="numeric"
            min={PROGRAM_MINUTES_MIN}
            max={PROGRAM_MINUTES_MAX}
            value={minutes}
            aria-invalid={minutesError ? true : undefined}
            aria-describedby={minutesError ? 'sched-min-error' : undefined}
            onChange={(e) => {
              setMinutes(e.target.value)
              const parsed = parseProgramMinutes(e.target.value)
              setMinutesError(parsed.ok ? '' : parsed.message)
            }}
          />
          {minutesError && (
            <p id="sched-min-error" className="error-text" role="alert" style={{ margin: '0.35rem 0 0' }}>
              {minutesError}
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="sched-reminder">Promemoria (minuti prima)</label>
          <select
            id="sched-reminder"
            value={reminder}
            onChange={(e) => setReminder(Number(e.target.value))}
          >
            <option value={5}>5 minuti</option>
            <option value={15}>15 minuti</option>
            <option value={30}>30 minuti</option>
            <option value={60}>1 ora</option>
            <option value={1440}>1 giorno</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="sched-title">Titolo evento</label>
        <input
          id="sched-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      {topics.length > 0 && (
        <div className="field">
          <label htmlFor="sched-topic">Argomento</label>
          <select
            id="sched-topic"
            value={selectedTopic}
            onChange={(e) => {
              setSelectedTopic(e.target.value)
              const t = topics.find((x) => x.id === e.target.value)
              if (t && (!title || title === topicTitle || title === defaultTitle)) {
                setTitle(`Studio: ${t.title}`)
              }
            }}
          >
            <option value="">Nessuno / libero</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="field">
        <label htmlFor="sched-notes">Note</label>
        <textarea
          id="sched-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Es. Continuare la riflessione sulla preghiera"
        />
      </div>

      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn secondary" type="button" onClick={createAndAddToApple}>
          <span className="row" style={{ gap: 6 }}>
            <CalendarPlus size={16} />{' '}
            {editingId ? 'Salva modifiche e file del calendario' : 'Aggiungi al Calendario Apple'}
          </span>
        </button>
        {editingId && (
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              setEditingId(null)
              setFeedback('')
            }}
          >
            Annulla modifica
          </button>
        )}
      </div>
      {feedback && <p className="muted" role="status" aria-live="polite" style={{ margin: 0 }}>{feedback}</p>}

      {upcoming.length > 0 && (
        <div className="stack" style={{ marginTop: '0.4rem' }}>
          <strong>Prossimi studi programmati</strong>
          {upcoming.map((s) => (
            <div className="list-item" key={s.id} id={`studio-search-programma-${s.id}`} tabIndex={-1}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{s.title}</strong>
                <span className="badge">{formatScheduleLabel(s.startsAt)}</span>
              </div>
              {s.topicTitle && <p className="muted" style={{ margin: 0 }}>{s.topicTitle}</p>}
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button
                  className="btn secondary small"
                  type="button"
                  onClick={() => startSession(s.topicId)}
                >
                  <PlayCircle size={14} /> Inizia
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => beginEdit(s)}
                >
                  <span className="row" style={{ gap: 6 }}>
                    <Pencil size={14} /> Modifica
                  </span>
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => {
                    downloadAppleCalendarEvent(s)
                    setFeedback('Su iPhone si apre la richiesta di aggiungerlo al Calendario; se invece scarichi il file del calendario, lo trovi in File, nella cartella Download.')
                  }}
                >
                  <span className="row" style={{ gap: 6 }}>
                    <CalendarPlus size={14} /> Riapri in Calendario
                  </span>
                </button>
                <button
                  className="btn danger"
                  type="button"
                  aria-label={`Elimina studio programmato ${s.title}`}
                  onClick={() => void removeWithConfirm(s)}
                >
                  <Trash2 size={14} /> Elimina
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
