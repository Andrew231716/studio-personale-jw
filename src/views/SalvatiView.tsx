import { useMemo, useState } from 'react'
import { BookmarkPlus, NotebookPen, Trash2 } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { JwSearch } from '../components/JwSearch'
import { SectionProgress } from '../components/SectionProgress'
import { useAppStore } from '../store/useAppStore'
import type { ContentKind, SavedResource } from '../types'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'
import {
  findSavedDuplicate,
  isJwUrl,
  linkHost,
  parsePastedLink,
  savedResourceMatches,
} from '../lib/savedLink'

function kindLabel(kind: ContentKind, url?: string) {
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
      return isJwUrl(url) ? 'jw.org' : 'Link esterno'
  }
}

export function SalvatiView() {
  const setStudied = useAppStore((s) => s.setSavedResourceStudied)
  const [studyFilter, setStudyFilter] = useState('all')
  const language = useAppStore((s) => s.settings.language)
  const topics = useAppStore((s) => s.topics)
  const savedResources = useAppStore((s) => s.savedResources)
  const savedSearches = useAppStore((s) => s.savedSearches)
  const removeSavedResource = useAppStore((s) => s.removeSavedResource)
  const removeSavedResources = useAppStore((s) => s.removeSavedResources)
  const removeSavedSearch = useAppStore((s) => s.removeSavedSearch)
  const addTopic = useAppStore((s) => s.addTopic)
  const saveResource = useAppStore((s) => s.saveResource)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const setView = useAppStore((s) => s.setView)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)

  const [selected, setSelected] = useState<string[]>([])
  const [targetTopicId, setTargetTopicId] = useState('')
  const [newTopicTitle, setNewTopicTitle] = useState('')
  const [seedQuery, setSeedQuery] = useState<string | undefined>()
  const [seedNonce, setSeedNonce] = useState(0)
  const [hint, setHint] = useState('')
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [visibleSaved, setVisibleSaved] = useState(LIST_PAGE_SIZE)
  const [visibleSearches, setVisibleSearches] = useState(LIST_PAGE_SIZE)
  const [pasteLink, setPasteLink] = useState('')
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteNote, setPasteNote] = useState('')
  const [pasteError, setPasteError] = useState('')
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: togli i filtri, così il risultato si vede.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (
    (searchLanding?.kind === 'materiale' || searchLanding?.kind === 'ricerca') &&
    searchLanding.request !== handledLanding
  ) {
    setHandledLanding(searchLanding.request)
    setQuery('')
    setStudyFilter('all')
    setVisibleSaved(Number.MAX_SAFE_INTEGER)
    setVisibleSearches(Number.MAX_SAFE_INTEGER)
  }

  function savePastedLink() {
    const parsed = parsePastedLink(pasteLink, pasteTitle, pasteNote)
    if (!parsed.ok) {
      setPasteError(parsed.message)
      return
    }
    const duplicate = findSavedDuplicate(savedResources, parsed.resource)
    if (duplicate) {
      setPasteError(`Questo link è già in «Da leggere»: «${duplicate.title}». Non l’ho aggiunto due volte.`)
      return
    }
    const saved = saveResource(parsed.resource)
    if (!saved) {
      setPasteError('Questo link è già in «Da leggere». Non l’ho aggiunto due volte.')
      return
    }
    setPasteLink('')
    setPasteTitle('')
    setPasteNote('')
    setPasteError('')
    setQuery('')
    setStudyFilter('all')
    setHint(
      isJwUrl(saved.url)
        ? `Salvato in «Da leggere»: «${saved.title}» (jw.org).`
        : `Salvato in «Da leggere»: «${saved.title}» (${linkHost(saved.url)}).`,
    )
  }

  function removeOneResource(id: string, title: string) {
    const snapshot = {
      savedResources: useAppStore.getState().savedResources,
      trash: useAppStore.getState().trash,
    }
    removeSavedResource(id)
    setSelected((prev) => prev.filter((x) => x !== id))
    setHint(`«${title}» rimosso da Da leggere.`)
    showUndoToast(`«${title}» rimosso da Da leggere.`, () => useAppStore.setState(snapshot))
  }

  function removeOneSearch(id: string, text: string) {
    const snapshot = { savedSearches: useAppStore.getState().savedSearches }
    removeSavedSearch(id)
    setHint(`Ricerca «${text}» rimossa.`)
    showUndoToast(`Ricerca «${text}» rimossa.`, () => useAppStore.setState(snapshot))
  }
  const filteredSaved = savedResources.filter(
    (resource) =>
      savedResourceMatches(resource, query) &&
      (studyFilter === 'all' || Boolean(resource.studied) === (studyFilter === 'done')),
  )
  const pagedSaved = pageOf(filteredSaved, visibleSaved)
  const pagedSearches = pageOf(savedSearches, visibleSearches)

  const selectedItems = useMemo(
    () => savedResources.filter((r) => selected.includes(r.id)),
    [savedResources, selected],
  )

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function attachToTopic(topicId: string, items: SavedResource[]) {
    if (!topicId || !items.length) return
    const topic = topics.find((t) => t.id === topicId)
    if (!topic) return
    const existingKeys = new Set(
      topic.resources.map((r) => `${r.url}|${r.lank || ''}|${r.docid || ''}`),
    )
    const toAdd = items
      .filter((r) => !existingKeys.has(`${r.url}|${r.lank || ''}|${r.docid || ''}`))
      .map(({ savedAt: _s, sourceQuery: _q, ...rest }) => rest)
    if (!toAdd.length) {
      setHint(`Questi materiali sono già presenti in «${topic.title}».`)
      return
    }
    updateTopic(topicId, { resources: [...topic.resources, ...toAdd] })
    setActiveTopic(topicId)
    setHint(
      toAdd.length === 1
        ? `Aggiunto 1 materiale allo studio «${topic.title}».`
        : `Aggiunti ${toAdd.length} materiali allo studio «${topic.title}».`,
    )
    setSelected([])
  }

  function createStudyFromSelected() {
    const items = selectedItems
    if (!items.length) return
    const title =
      newTopicTitle.trim() ||
      (items.length === 1 ? items[0].title : `Studio da ${items.length} materiali salvati`)
    const id = addTopic(title, items.map((i) => i.title).join('; '))
    updateTopic(id, {
      resources: items.map(({ savedAt: _s, sourceQuery: _q, ...rest }) => rest),
      status: 'da_iniziare',
    })
    setSelected([])
    setNewTopicTitle('')
    setView('studio')
  }

  return (
    <div className="stack" style={selected.length > 0 ? { paddingBottom: '12rem' } : undefined}>
      <SectionProgress section="salvati" />
      <section className="panel">
        <h2 className="page-title">Da leggere</h2>
        <p className="muted" style={{ margin: '0.35rem 0 0' }}>
          Articoli, video e ricerche salvati per dopo. Quando vuoi, li leggi o li aggiungi a uno studio.
        </p>
        {hint && (
          <p className="muted" role="status" aria-live="polite">
            {hint}
          </p>
        )}
        <div className="field" style={{ marginTop: '1rem' }}>
          <label htmlFor="paste-link">Incolla un link</label>
          <p className="muted" style={{ margin: '0.25rem 0 0.5rem' }}>
            Puoi salvare un link di jw.org oppure di un altro sito: il pulsante
            dirà sempre dove porta davvero.
          </p>
          <input
            id="paste-link"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://…"
            value={pasteLink}
            onChange={(e) => { setPasteLink(e.target.value); setPasteError('') }}
          />
        </div>
        <div className="field">
          <label htmlFor="paste-title">Titolo (se lo lasci vuoto lo ricavo dal link)</label>
          <input
            id="paste-title"
            value={pasteTitle}
            onChange={(e) => setPasteTitle(e.target.value)}
            placeholder="Titolo del materiale"
          />
        </div>
        <div className="field">
          <label htmlFor="paste-note">Nota o descrizione (facoltativa, si può cercare)</label>
          <input
            id="paste-note"
            value={pasteNote}
            onChange={(e) => setPasteNote(e.target.value)}
            placeholder="Perché lo hai salvato?"
          />
        </div>
        {pasteError && (
          <p className="error-text" role="alert">{pasteError}</p>
        )}
        <button className="btn" type="button" disabled={!pasteLink.trim()} onClick={savePastedLink}>
          Salva il link in «Da leggere»
        </button>
        <h3>Materiale salvato ({savedResources.length})</h3>
        <div className="list">
          {savedResources.length === 0 && (
            <div className="empty">
              Nessun articolo o video salvato. Usa “Salva per dopo” nei risultati di ricerca.
            </div>
          )}
          <input type="search" aria-label="Cerca materiali salvati per titolo, nota o descrizione" placeholder="Cerca per titolo, nota o descrizione"
            value={query} onChange={(event) => { setQuery(event.target.value); setVisibleSaved(LIST_PAGE_SIZE) }} />
          <select aria-label="Stato del materiale" value={studyFilter} onChange={(e) => { setStudyFilter(e.target.value); setVisibleSaved(LIST_PAGE_SIZE) }}>
            <option value="all">Tutti i materiali</option>
            <option value="pending">Da leggere</option>
            <option value="done">Letti</option>
          </select>
          {savedResources.length > 0 && filteredSaved.length === 0 && (
            <div className="empty" role="status">
              Nessun materiale con questa ricerca o questo stato.
            </div>
          )}
          {pagedSaved.visible.map((r) => (
            <div className="list-item" key={r.id} id={`studio-search-materiale-${r.id}`} tabIndex={-1}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.id)}
                    onChange={() => toggle(r.id)}
                    style={{ marginTop: 4 }}
                  />
                  <span>
                    <strong>{r.title}</strong>
                    <span className="badge" style={{ marginLeft: 8 }}>
                      {kindLabel(r.kind, r.url)}
                    </span>
                    <span className="badge" style={{ marginLeft: 8 }}>
                      {r.studied ? 'Letto ✓' : 'Da leggere'}
                    </span>
                  </span>
                </label>
                <AltroMenu ariaLabel={`Altro: altre azioni per ${r.title}`}>
                  <button type="button" aria-pressed={Boolean(r.studied)} onClick={() => setStudied(r.id, !r.studied)}>
                    {r.studied ? 'Segna come da leggere' : 'Segna come letto'}
                  </button>
                  <button type="button" className="danger" aria-label={`Rimuovi ${r.title}`} onClick={() => removeOneResource(r.id, r.title)}>
                    <Trash2 size={14} /> Rimuovi materiale
                  </button>
                </AltroMenu>
              </div>
              {r.notes && (
                <p className="muted" style={{ margin: 0 }}>
                  {r.notes}
                </p>
              )}
              {!isJwUrl(r.url) && (
                <p className="muted" style={{ margin: 0 }}>
                  Link esterno: {linkHost(r.url)}
                </p>
              )}
              {r.sourceQuery && (
                <p className="muted result-context" style={{ margin: 0 }}>
                  Da ricerca: «{r.sourceQuery}»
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
        </div>

        <ShowMoreButton
          remaining={pagedSaved.remaining}
          label="Mostra altri materiali"
          onShowMore={() => setVisibleSaved((count) => count + LIST_PAGE_SIZE)}
        />

        {selected.length > 0 && (
          <div className="stack selection-bar" role="region" aria-label="Materiali selezionati">
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <p className="muted" style={{ margin: 0 }}>
                {selected.length} selezionati
              </p>
              <button
                className="btn discreto danger small"
                type="button"
                onClick={async () => {
                  const ok = await confirmInApp({
                    title: 'Rimuovere i materiali scelti?',
                    message: `${selected.length} materiali verranno tolti da «Da leggere». Subito dopo potrai annullare per qualche secondo; in ogni caso resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni.`,
                    confirmLabel: 'Rimuovi',
                    danger: true,
                  })
                  if (!ok) return
                  const snapshot = { savedResources: useAppStore.getState().savedResources, trash: useAppStore.getState().trash }
                  removeSavedResources(selected)
                  setSelected([])
                  setHint('Materiali rimossi da «Da leggere».')
                  showUndoToast('Materiali rimossi.', () => useAppStore.setState(snapshot))
                }}
              >
                <Trash2 size={14} /> Elimina selezionati
              </button>
            </div>
            <div className="field">
              <label htmlFor="saved-new-topic">Nuovo studio da selezione</label>
              <div className="row">
                <input
                  id="saved-new-topic"
                  value={newTopicTitle}
                  onChange={(e) => setNewTopicTitle(e.target.value)}
                  placeholder="Titolo dello studio"
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button className="btn" type="button" onClick={createStudyFromSelected}>
                  <span className="row" style={{ gap: 6 }}>
                    <NotebookPen size={14} /> Crea studio
                  </span>
                </button>
              </div>
            </div>
            {topics.length > 0 && (
              <div className="field">
                <label htmlFor="saved-target-topic">Oppure aggiungi a uno studio esistente</label>
                <div className="row">
                  <select
                    id="saved-target-topic"
                    value={targetTopicId}
                    onChange={(e) => setTargetTopicId(e.target.value)}
                    style={{ flex: 1 }}
                  >
                    <option value="">Scegli argomento…</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn discreto"
                    type="button"
                    disabled={!targetTopicId}
                    onClick={() => attachToTopic(targetTopicId, selectedItems)}
                  >
                    <span className="row" style={{ gap: 6 }}>
                      <BookmarkPlus size={14} /> Aggiungi
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <h3 style={{ marginTop: '1.4rem' }}>Ricerche salvate ({savedSearches.length})</h3>
        <div className="list">
          {savedSearches.length === 0 && (
            <div className="empty">Nessuna ricerca salvata.</div>
          )}
          {pagedSearches.visible.map((s) => (
            <div className="list-item" key={s.id} id={`studio-search-ricerca-${s.id}`} tabIndex={-1}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>«{s.query}»</strong>
                <AltroMenu ariaLabel={`Altro: altre azioni per la ricerca ${s.query}`}>
                  <button type="button" className="danger" onClick={() => removeOneSearch(s.id, s.query)}>
                    <Trash2 size={14} /> Rimuovi ricerca salvata
                  </button>
                </AltroMenu>
              </div>
              {s.note && (
                <p className="muted" style={{ margin: 0 }}>
                  {s.note}
                </p>
              )}
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                {new Date(s.createdAt).toLocaleString('it-IT', {
                  timeZone: 'Europe/Rome',
                })}{' '}
                (Europe/Rome)
                {typeof s.resultCount === 'number' ? ` · ${s.resultCount} risultati` : ''}
              </p>
              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  setSeedQuery(s.query)
                  setSeedNonce((n) => n + 1)
                  setShowSearch(true)
                  setHint(`Rilancio la ricerca «${s.query}» qui sotto, in «Cerca su jw.org».`)
                }}
              >
                Usa di nuovo
              </button>
            </div>
          ))}
          <ShowMoreButton
            remaining={pagedSearches.remaining}
            label="Mostra altre ricerche salvate"
            onShowMore={() => setVisibleSearches((count) => count + LIST_PAGE_SIZE)}
          />
        </div>
      </section>
      <section className="panel">
        <div className="section-head">
          <div>
            <h3>Cerca su jw.org</h3>
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              La ricerca parte chiusa: aprila solo quando vuoi cercare qualcosa di nuovo da salvare.
            </p>
          </div>
        </div>

        <button
          className="btn secondary"
          type="button"
          aria-expanded={showSearch}
          onClick={() => setShowSearch((value) => !value)}
        >
          {showSearch ? 'Chiudi la ricerca' : 'Apri la ricerca su jw.org'}
        </button>
        {showSearch && (
        <JwSearch
          language={language}
          enableSaveForLater
          seedQuery={seedQuery}
          seedNonce={seedNonce}
          onPickQuery={() => setHint('')}
        />
        )}
      </section>
    </div>
  )
}
