import { useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipForward, Square, Timer, Trash2 } from 'lucide-react'
import { buildTrial, compareTrials, formatTrialTime } from '../lib/discourseTrials'
import type { DiscourseRecordingMeta } from '../lib/discourseRecordings'
import type { DiscourseNote, DiscourseSection } from '../types'
import { useAppStore } from '../store/useAppStore'

/** Prova discorso con timer per sezione e valutazione gentile (proposta 23). */
export function DiscourseTrialPanel({ note, sections, recordings }: {
  note: DiscourseNote
  sections: DiscourseSection[]
  recordings: DiscourseRecordingMeta[]
}) {
  const trials = useAppStore((s) => s.discourseTrials).filter((t) => t.discourseId === note.id)
  const addTrial = useAppStore((s) => s.addDiscourseTrial)
  const removeTrial = useAppStore((s) => s.removeDiscourseTrial)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [index, setIndex] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [sectionSeconds, setSectionSeconds] = useState<Record<string, number>>({})
  const [message, setMessage] = useState('')
  const startedAt = useRef<number | null>(null)
  const baseElapsed = useRef(0)

  useEffect(() => {
    if (!running || paused) return
    startedAt.current = Date.now() - baseElapsed.current * 1000
    const id = window.setInterval(() => {
      if (startedAt.current != null) setElapsed(Math.floor((Date.now() - startedAt.current) / 1000))
    }, 250)
    return () => window.clearInterval(id)
  }, [running, paused])

  const current = sections[index] || null
  const sectionElapsed = elapsed - Object.values(sectionSeconds).reduce((n, s) => n + s, 0)
  // Obiettivo facoltativo: senza obiettivi la prova mostra solo
  // durata e ritmo, niente «oltre obiettivo».
  const hasObjective = sections.some((section) => section.minutes)

  function start() {
    setRunning(true); setPaused(false); setIndex(0); setElapsed(0); setSectionSeconds({})
    baseElapsed.current = 0; setMessage('Prova iniziata: parla con calma, un blocco alla volta.')
  }
  function pauseToggle() {
    if (!paused) baseElapsed.current = elapsed
    setPaused(!paused)
  }
  function nextSection() {
    if (!current) return
    setSectionSeconds((prev) => ({ ...prev, [current.id]: Math.max(0, sectionElapsed) }))
    if (index + 1 < sections.length) setIndex(index + 1)
    else finish({ ...sectionSeconds, [current.id]: Math.max(0, sectionElapsed) })
  }
  function finish(times: Record<string, number>) {
    const latest = [...recordings].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    const trial = buildTrial({
      discourseId: note.id,
      discourseTitle: note.title,
      sections,
      sectionSeconds: times,
      transcript: latest?.transcript,
      segments: latest?.segments?.map((s) => ({ start: s.start, end: s.start + Math.max(1, s.text.trim().split(/\s+/).filter(Boolean).length / 2.5) })),
    })
    addTrial(trial)
    setRunning(false); setPaused(false); setElapsed(0); setIndex(0); setSectionSeconds({})
    setMessage(`Prova salvata: ${formatTrialTime(trial.totalSeconds)} in tutto. ${trial.feedback[0] || ''}`)
  }
  function stopNow() {
    if (!current) return
    finish({ ...sectionSeconds, [current.id]: Math.max(0, sectionElapsed) })
  }

  return (
    <section className="panel discourse-side-compact" id="prova-con-timer">
      <h3><Timer size={16} /> Prova con timer</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        L’unico timer della prova: provalo blocco per blocco e alla fine la
        prova viene salvata, con durata, ritmo e un consiglio gentile, senza voti.
        {!hasObjective &&
          ' Senza obiettivo: vedrai solo quanto è durata la prova e il ritmo, senza confronti con un obiettivo.'}
      </p>
      {!running ? (
        <button type="button" className="btn accent" onClick={start} disabled={!sections.length}>
          <Play size={16} /> Inizia la prova
        </button>
      ) : (
        <div className="stack">
          <strong>{current ? `Blocco ${index + 1} di ${sections.length}: ${current.title || 'Blocco'}` : ''}</strong>
          <p style={{ margin: 0, fontSize: '1.6rem' }} aria-live="polite">
            {formatTrialTime(Math.max(0, sectionElapsed))}
            <span className="muted" style={{ fontSize: '1rem' }}> · totale {formatTrialTime(elapsed)}
              {current?.minutes ? ` · obiettivo blocco ${current.minutes} min` : ''}</span>
          </p>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn secondary" onClick={pauseToggle}>
              {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Riprendi' : 'Pausa'}
            </button>
            <button type="button" className="btn accent" onClick={nextSection}>
              <SkipForward size={16} /> {index + 1 < sections.length ? 'Blocco finito, avanti' : 'Finisci e salva'}
            </button>
            <button type="button" className="btn secondary" onClick={stopNow}><Square size={16} /> Ferma e salva</button>
          </div>
        </div>
      )}
      {message && <p className="muted">{message}</p>}

      {trials.length > 0 && (
        <div className="list" style={{ marginTop: '0.75rem' }}>
          <strong>Prove salvate ({trials.length})</strong>
          {trials.slice(0, 6).map((trial, i) => (
            <div className="list-item" key={trial.id}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <strong>{new Date(trial.createdAt).toLocaleDateString('it-IT')} · {formatTrialTime(trial.totalSeconds)}</strong>
                <button type="button" className="btn danger small" aria-label="Elimina questa prova" onClick={() => removeTrial(trial.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                {trial.targetSeconds ? `Obiettivo ${formatTrialTime(trial.targetSeconds)}. ` : ''}
                {trial.wordsPerMinute ? `Ritmo circa ${trial.wordsPerMinute} parole al minuto. ` : ''}
                {compareTrials(trial, trials[i + 1])}
              </p>
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                Blocchi: {trial.sections.map((s) => `${s.title} ${formatTrialTime(s.seconds)}`).join(' · ')}
              </p>
              {trial.pauses.length > 0 && (
                <p className="muted" style={{ margin: '0.25rem 0' }}>
                  Pause lunghe: {trial.pauses.map((p) => `${p.seconds} s a ${formatTrialTime(p.atSecond)}`).join(', ')}.
                </p>
              )}
              {trial.feedback.map((f) => <p key={f} style={{ margin: '0.25rem 0' }}>{f}</p>)}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
