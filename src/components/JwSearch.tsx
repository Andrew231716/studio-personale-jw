import { useEffect, useId, useMemo, useState } from 'react'
import { BookmarkPlus, ChevronDown, ListCollapse, Plus, Search } from 'lucide-react'
import { extractBibleCode, parseScriptureLabel } from '../lib/bibleRefs'
import { SUGGESTED_TOPICS, searchJw, searchJwDeep } from '../lib/jwApi'
import { buildJwLibraryShareLink, resolveOpenLinks } from '../lib/jwLibrary'
import { SECTION_LABELS, groupResultsBySection } from '../lib/jwSections'
import { useAppStore } from '../store/useAppStore'
import { JwOpenButtons } from './JwOpenButtons'
import type { ContentKind, JwResult, JwResultSection, StudyResource } from '../types'
import { uid } from '../lib/id'
import { classifyJwError } from '../lib/ministryCards'
import {
  JW_SEARCH_MODES,
  describeJwSearchState,
  jwSearchModeHelp,
  type JwSearchMode,
} from '../lib/jwSearchState'
import { BusyStatus } from './WorkStatus'
import { decodeHtmlEntities } from '../lib/htmlText'
import { ShowMoreButton } from './ShowMoreButton'
import { pageOf } from '../lib/listPage'

/** Risultati mostrati per tema: «Espandi tutto» non disegna centinaia di schede. */
const SECTION_PAGE_SIZE = 10

interface Props {
  language?: string
  onAddResource?: (resource: StudyResource) => void
  /** Azione «Crea scheda» su ogni risultato (Ministero → Conversazioni). */
  onCreateCard?: (result: JwResult) => void
  onPickQuery?: (query: string) => void
  /** Mostra “Salva per dopo” (raccolta Da leggere). Default: true. */
  enableSaveForLater?: boolean
  /** Avvia automaticamente questa ricerca quando cambia. */
  seedQuery?: string
  /** Incrementa per rilanciare anche la stessa query. */
  seedNonce?: number
  compact?: boolean
  /** Se true, dopo la ricerca le sezioni partono ridotte (solo temi). Default: true. */
  startCollapsed?: boolean
}

export function JwSearch({
  language = 'I',
  onAddResource,
  onCreateCard,
  onPickQuery,
  enableSaveForLater = true,
  seedQuery,
  seedNonce = 0,
  compact,
  startCollapsed = true,
}: Props) {
  const saveResource = useAppStore((s) => s.saveResource)
  const saveSearch = useAppStore((s) => s.saveSearch)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<JwSearchMode>('deep')
  const inputId = useId()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')
  const [searchedMode, setSearchedMode] = useState<JwSearchMode>('deep')
  const [sections, setSections] = useState<JwResultSection[]>([])
  const [queriesUsed, setQueriesUsed] = useState<string[]>([])
  const [toast, setToast] = useState('')
  const [reduced, setReduced] = useState(startCollapsed)
  const [openSectionIds, setOpenSectionIds] = useState<string[]>([])
  const [visibleBySection, setVisibleBySection] = useState<Record<string, number>>({})
  const [hasSearched, setHasSearched] = useState(false)
  const [lastQuery, setLastQuery] = useState('')

  const totalCount = useMemo(
    () => sections.reduce((n, s) => n + s.items.length, 0),
    [sections],
  )

  async function runSearch(q = query) {
    if (!q.trim() || loading) return
    setLoading(true)
    setError('')
    setErrorCode('')
    setToast('')
    setHasSearched(true)
    setLastQuery(q.trim())
    setSearchedMode(mode)
    try {
      if (mode === 'deep') {
        const data = await searchJwDeep(q, { language })
        setSections(data.sections)
        setQueriesUsed(data.queriesUsed)
      } else {
        const data = await searchJw(q, { language, filter: mode })
        setSections(groupResultsBySection(data))
        setQueriesUsed([q.trim()])
      }
      setReduced(startCollapsed)
      setOpenSectionIds([])
      setVisibleBySection({})
      onPickQuery?.(q)
    } catch (e) {
      // Offline e «jw.org non risponde» si dicono chiari, con Riprova:
      // non devono sembrare «nessun risultato».
      const classified = classifyJwError(e)
      setError(classified.message)
      setErrorCode(classified.code)
      setSections([])
      setQueriesUsed([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!seedQuery?.trim()) return
    setQuery(seedQuery)
    void runSearch(seedQuery)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedQuery, seedNonce])

  function toResource(result: JwResult): StudyResource {
    const bible =
      extractBibleCode(result.url) ||
      extractBibleCode(result.wolUrl) ||
      (result.kind === 'bible' ? parseScriptureLabel(result.title).bible : undefined)
    const open = resolveOpenLinks({
      url: result.url,
      wolUrl: result.wolUrl,
      lank: result.lank,
      docid: result.docid,
      bible,
      language,
    })
    return {
      id: uid('res'),
      title: result.title,
      url: result.url,
      kind: result.kind,
      notes: [result.context, result.snippet].filter(Boolean).join(' — '),
      lank: result.lank,
      docid: result.docid,
      wolUrl: result.wolUrl,
      bible,
      libraryUrl:
        open.libraryOpenUrl ||
        buildJwLibraryShareLink(
          { lank: result.lank, docid: result.docid, bible, wtlocale: language },
          language,
        ) ||
        undefined,
    }
  }

  function add(result: JwResult) {
    onAddResource?.(toResource(result))
  }

  function saveForLater(result: JwResult) {
    const res = toResource(result)
    const saved = saveResource(res, query.trim() || undefined)
    setToast(saved ? `Salvato per dopo: ${decodeHtmlEntities(result.title)}` : 'Già presente in Da leggere')
  }

  function saveCurrentSearch() {
    const q = query.trim()
    if (!q) return
    saveSearch(q, undefined, totalCount || undefined)
    setToast(`Ricerca salvata: «${q}»`)
  }

  function toggleSection(id: string) {
    setOpenSectionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  function reduceList() {
    setReduced(true)
    setOpenSectionIds([])
  }

  function expandAll() {
    setReduced(false)
    setOpenSectionIds(sections.map((s) => s.id))
  }

  const searchState = describeJwSearchState({
    hasSearched,
    loading,
    error,
    errorCode,
    totalCount,
    query,
    lastQuery,
    mode,
    searchedMode,
  })

  return (
    <div className="stack">
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor={inputId}>Cerca su jw.org / JW Library</label>
        <div className="row">
          <input
            id={inputId}
            value={query}
            placeholder="Tema o Scrittura… es. Proverbi 3:5-6 oppure tornare alla congregazione"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && runSearch()}
            style={{ flex: 1, minWidth: 180 }}
          />
          <select
            value={mode}
            aria-label="Tipo di ricerca su jw.org"
            onChange={(e) => setMode(e.target.value as JwSearchMode)}
          >
            {JW_SEARCH_MODES.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
          <button className="btn" type="button" onClick={() => void runSearch()} disabled={loading || !query.trim()}>
            <span className="row" style={{ gap: 6 }}>
              <Search size={16} /> {loading ? 'Sto cercando…' : 'Cerca'}
            </span>
          </button>
        </div>
      </div>

      <p className="muted jw-search-state" style={{ margin: 0 }}>
        {jwSearchModeHelp(mode)}
      </p>
      {searchState.kind === 'cercando' ? (
        <BusyStatus message={searchState.message} />
      ) : searchState.kind !== 'errore' && searchState.kind !== 'offline' ? (
        <p className="muted jw-search-state" role="status" aria-live="polite">
          {searchState.message}
        </p>
      ) : null}

      {!compact && (
        <details className="jw-suggested-topics">
          <summary>Temi suggeriti</summary>
        <div className="chip-row">
          {SUGGESTED_TOPICS.map((t) => (
            <button
              key={t}
              className="chip"
              type="button"
              onClick={() => {
                setQuery(t)
                void runSearch(t)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        </details>
      )}

      {enableSaveForLater && query.trim() && (
        <button className="btn discreto" type="button" onClick={saveCurrentSearch}>
          <span className="row" style={{ gap: 6 }}>
            <BookmarkPlus size={14} /> Salva questa ricerca
          </span>
        </button>
      )}

      {error && (
        <div className="stack" style={{ gap: '0.5rem' }}>
          <p className="error-text" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
          <button
            className="btn secondary small"
            type="button"
            disabled={loading || !lastQuery}
            onClick={() => void runSearch(lastQuery)}
          >
            Riprova
          </button>
        </div>
      )}
      {toast && <p className="muted">{toast}</p>}

      {queriesUsed.length > 1 && (
        <p className="muted search-meta">
          Ricerche tematiche: {queriesUsed.map((q) => `«${q}»`).join(' · ')}
        </p>
      )}

      {sections.length > 0 && (
        <div className="row search-list-tools" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="muted" style={{ fontSize: '0.9rem' }}>
            {totalCount} risultati in {sections.length} temi
          </span>
          {reduced ? (
            <button className="btn secondary small" type="button" onClick={expandAll}>
              Espandi tutto
            </button>
          ) : (
            <button className="btn secondary small" type="button" onClick={reduceList}>
              <ListCollapse size={14} /> Riduci elenco
            </button>
          )}
        </div>
      )}

      <div className="search-sections">
        {sections.map((sec) => {
          const label = sec.label || SECTION_LABELS[sec.id]
          const isOpen = !reduced || openSectionIds.includes(sec.id)
          return (
            <section
              key={sec.id}
              className={`search-section ${isOpen ? 'is-open' : 'is-collapsed'}`}
            >
              <button
                type="button"
                className="search-section-head search-section-toggle"
                onClick={() => {
                  if (!reduced) {
                    // In modalità espansa, «Riduci elenco» via toggle singolo
                    setReduced(true)
                    setOpenSectionIds([sec.id])
                    return
                  }
                  toggleSection(sec.id)
                }}
                aria-expanded={isOpen}
              >
                <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <ChevronDown
                    size={16}
                    className={`search-chevron ${isOpen ? 'open' : ''}`}
                    aria-hidden
                  />
                  <h3>{label}</h3>
                </span>
                <span className="badge">{sec.items.length}</span>
              </button>
              {isOpen && (
                <div className="list">
                  {pageOf(sec.items, visibleBySection[sec.id] ?? SECTION_PAGE_SIZE).visible.map((r) => {
                    const bible =
                      extractBibleCode(r.url) ||
                      extractBibleCode(r.wolUrl) ||
                      (r.kind === 'bible' ? parseScriptureLabel(r.title).bible : undefined)
                    return (
                      <div className="list-item" key={`${sec.id}-${r.id}-${r.url}`}>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <strong>{decodeHtmlEntities(r.title)}</strong>
                          <span className="badge">{kindLabel(r.kind)}</span>
                        </div>
                        {r.context && (
                          <p className="muted result-context" style={{ margin: 0 }}>
                            {decodeHtmlEntities(r.context)}
                          </p>
                        )}
                        {r.snippet && (
                          <p className="muted" style={{ margin: 0 }}>
                            {decodeHtmlEntities(r.snippet)}
                          </p>
                        )}
                        <JwOpenButtons
                          url={r.url}
                          wolUrl={r.wolUrl}
                          lank={r.lank}
                          docid={r.docid}
                          bible={bible}
                          language={language}
                          compact={compact}
                          webLabel={bible ? r.title : undefined}
                        />
                        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                          {onCreateCard && (
                            <button
                              className="btn secondary"
                              type="button"
                              onClick={() => onCreateCard(r)}
                            >
                              <span className="row" style={{ gap: 6 }}>
                                <Plus size={14} /> Crea scheda
                              </span>
                            </button>
                          )}
                          {enableSaveForLater && (
                            <button
                              className="btn secondary"
                              type="button"
                              onClick={() => saveForLater(r)}
                            >
                              <span className="row" style={{ gap: 6 }}>
                                <BookmarkPlus size={14} /> Salva per dopo
                              </span>
                            </button>
                          )}
                          {onAddResource && (
                            <button className="btn" type="button" onClick={() => add(r)}>
                              <span className="row" style={{ gap: 6 }}>
                                <Plus size={14} /> Aggiungi allo studio
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                  <ShowMoreButton
                    remaining={
                      pageOf(sec.items, visibleBySection[sec.id] ?? SECTION_PAGE_SIZE).remaining
                    }
                    label="Mostra altri risultati"
                    onShowMore={() =>
                      setVisibleBySection((prev) => ({
                        ...prev,
                        [sec.id]: (prev[sec.id] ?? SECTION_PAGE_SIZE) + SECTION_PAGE_SIZE,
                      }))
                    }
                  />
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function kindLabel(kind: ContentKind) {
  switch (kind) {
    case 'video':
      return 'Video'
    case 'audio':
      return 'Audio'
    case 'article':
      return 'Articolo'
    case 'book':
      return 'Libro'
    case 'brochure':
      return 'Opuscolo'
    case 'bible':
      return 'Bibbia'
    case 'index':
      return 'Indice'
    default:
      return 'jw.org'
  }
}
