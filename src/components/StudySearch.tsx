import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { findStudies, indexStudies, type StudySearchKind, type StudySearchResult } from '../lib/studySearch'
import { useAppStore } from '../store/useAppStore'

const LABELS: Record<StudySearchKind, string> = {
  lettura: 'Percorso biblico',
  quaderno: 'Argomento del Quaderno',
  sessione: 'Sessione del Diario',
  materiale: 'Materiale da leggere',
  ricerca: 'Ricerca salvata',
  decisione: 'Decisione',
  obiettivo: 'Obiettivo',
  discorso: 'Discorso',
  ministero: 'Ministero',
  percorso: 'Percorso di studio',
  video: 'Video salvato',
  programma: 'Studio programmato',
}
const PAGE_SIZE = 30

export function StudySearch({ onOpenResult }: { onOpenResult: (result: StudySearchResult) => void }) {
  const readings = useAppStore((state) => state.bibleReadingPlans)
  const topics = useAppStore((state) => state.topics)
  const sessions = useAppStore((state) => state.sessionLogs)
  const resources = useAppStore((state) => state.savedResources)
  const searches = useAppStore((state) => state.savedSearches)
  const decisions = useAppStore((state) => state.decisions)
  const discourses = useAppStore((state) => state.discourseNotes)
  const ministryCards = useAppStore((state) => state.ministryCards)
  const ministryNotes = useAppStore((state) => state.ministryNotes)
  const studyPaths = useAppStore((state) => state.studyPaths)
  const videos = useAppStore((state) => state.savedVideoTranscripts)
  const schedules = useAppStore((state) => state.schedules)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<StudySearchKind | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const deferredQuery = useDeferredValue(query)
  const focusQuery = useCallback((node: HTMLInputElement | null) => { node?.focus() }, [])
  const index = useMemo(
    () => open ? indexStudies({ topics, sessions, resources, searches, readings, decisions, discourses, ministryCards, ministryNotes, studyPaths, videos, schedules }) : [],
    [open, topics, sessions, resources, searches, readings, decisions, discourses, ministryCards, ministryNotes, studyPaths, videos, schedules],
  )
  const datesInvalid = Boolean(from && to && from > to)
  const results = useMemo(
    () => datesInvalid ? [] : findStudies(index, { query: deferredQuery, kind, from, to }),
    [datesInvalid, deferredQuery, from, index, kind, to],
  )

  return (
    <div className="stack study-search">
      <div>
        <button
          className="btn secondary small"
          type="button"
          aria-expanded={open}
          aria-controls={open ? "study-search-panel" : undefined}
          onClick={() => setOpen(!open)}
        >
          <Search size={16} /> {open ? 'Chiudi ricerca' : 'Cerca in tutta l\'app'}
        </button>
      </div>
      {open && (
        <section className="panel stack" id="study-search-panel" aria-label="Ricerca in tutta l'app">
          <div className="field">
            <label htmlFor="study-search-query">Parola, argomento o scrittura</label>
            <input
              id="study-search-query"
              type="search"
              placeholder="Es. preghiera, un discorso, Genesi 12:1"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE) }}
              ref={focusQuery}
            />
          </div>
          <div className="study-search-filters">
            <div className="field">
              <label htmlFor="study-search-kind">Tipo di contenuto</label>
              <select id="study-search-kind" value={kind} onChange={(e) => {
                setKind(e.target.value as StudySearchKind | '')
                setLimit(PAGE_SIZE)
              }}>
                <option value="">Tutti i tipi</option>
                {Object.entries(LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="study-search-from">Dal giorno</label>
              <input id="study-search-from" type="date" value={from} onChange={(e) => {
                setFrom(e.target.value)
                setLimit(PAGE_SIZE)
              }} />
            </div>
            <div className="field">
              <label htmlFor="study-search-to">Al giorno</label>
              <input id="study-search-to" type="date" value={to} onChange={(e) => {
                setTo(e.target.value)
                setLimit(PAGE_SIZE)
              }} />
            </div>
          </div>
          <p className="muted" role="status">
            {datesInvalid ? 'La data iniziale deve precedere quella finale.' :
              !query.trim() && !kind && !from && !to
                ? 'Scrivi una parola per cercare in tutta l’app. Qui sotto vedi le cose più recenti: tocca un risultato per aprirlo lì.'
                : results.length ? `${results.length} ${results.length === 1 ? 'risultato' : 'risultati'}` :
                'Non ho trovato niente con queste parole. Prova con parole più semplici.'}
          </p>
          <div className="list">
            {results.slice(0, limit).map((item) => (
              <button
                key={`${item.kind}:${item.id}`}
                className="list-item study-search-result"
                type="button"
                onClick={() => { setOpen(false); onOpenResult(item) }}
              >
                <strong>{item.title}</strong>
                <span className="muted">{item.kind === 'discorso' && item.discourseSection ? `Discorso · ${item.discourseSection}` : LABELS[item.kind]}{item.date ? ` · ${new Date(item.date).toLocaleDateString('it-IT')}` : ''}</span>
                {item.preview && <span>{item.preview}</span>}
              </button>
            ))}
          </div>
          {limit < results.length && (
            <button className="btn secondary" type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>
              Mostra altri risultati
            </button>
          )}
        </section>
      )}
    </div>
  )
}
