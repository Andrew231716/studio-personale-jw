import { useEffect, useMemo, useState } from 'react'
import {
  BookmarkPlus,
  BookMarked,
  NotebookPen,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { AiSendNotice } from '../components/AiSendNotice'
import { BibleReadingGuide } from '../components/BibleReadingGuide'
import { AltroMenu } from '../components/AltroMenu'
import { ExpandableField } from '../components/ExpandableField'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { SectionProgress } from '../components/SectionProgress'
import { clampReadingIndex, markReadingDone, nextUnreadIndex } from '../lib/simpleFlows'
import {
  BIBLE_KIND_LABELS,
  BIBLE_READING_SUGGESTIONS,
  CATALOG_PAGE_SIZE,
  createBibleReadingPlan,
  enrichBibleReadingPlan,
  filterCatalog,
  pageCatalog,
  searchBibleTopic,
  type BibleCatalogEntry,
} from '../lib/bibleReading'
import { buildBibleReadingGuide, findReadingNotebook, getBibleReadingStatus, mergeReadingIntoNotebook, sortBibleReadingPlans } from '../lib/bibleReadingGuide'
import { uid } from '../lib/id'
import { preloadChapter, readChapterHtml } from '../lib/bibleText'
import {
  chapterRefFromBibleCode,
  gentleEnrichmentMessage,
  resumeChapterIndex,
  versesFromChapterHtml,
  type ChapterVerse,
} from '../lib/chapterReader'
import { parseScriptureLabel } from '../lib/bibleRefs'
import { idbHasChapter } from '../lib/bibleOfflineDb'
import { useAppStore } from '../store/useAppStore'
import type { BibleReadingKind, BibleReadingPlan, BibleScriptureRef, StudyResource } from '../types'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

export function LettureBibbiaView() {
  const language = useAppStore((s) => s.settings.language)
  const plans = useAppStore((s) => s.bibleReadingPlans)
  const target = useAppStore((s) => s.bibleReadingTarget)
  const orderedPlans = useMemo(() => sortBibleReadingPlans(plans), [plans])
  const pushBiblePlan = useAppStore((s) => s.pushBibleReadingPlan)
  const updateBiblePlan = useAppStore((s) => s.updateBibleReadingPlan)
  const removeBiblePlan = useAppStore((s) => s.removeBibleReadingPlan)
  const saveResource = useAppStore((s) => s.saveResource)
  const addTopic = useAppStore((s) => s.addTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const setView = useAppStore((s) => s.setView)

  const [kind, setKind] = useState<BibleReadingKind>('personaggio')
  const [catalogFilter, setCatalogFilter] = useState('')
  const [query, setQuery] = useState('Abramo')
  const [loadingPlan, setLoadingPlan] = useState<{ id: string; phase: 'fonti' | 'riflessioni' } | null>(null)
  const busy = loadingPlan !== null
  const [searchBusy, setSearchBusy] = useState(false)
  const [visibleVerses, setVisibleVerses] = useState(LIST_PAGE_SIZE)
  const [visibleResources, setVisibleResources] = useState(LIST_PAGE_SIZE)
  const [error, setError] = useState('')
  const [enrichmentError, setEnrichmentError] = useState<{ id: string; message: string } | null>(null)
  const readingResume = useAppStore((s) => s.readingResume)
  const setReadingResume = useAppStore((s) => s.setReadingResume)
  const [activeId, setActiveIdState] = useState<string | null>(
    target?.id || readingResume.planId || orderedPlans[0]?.id || null,
  )
  // Percorso e scheda si ricordano: riaprendo Letture si torna dove eri.
  const setActiveId = (id: string | null) => {
    setActiveIdState(id)
    setReadingResume({ planId: id })
  }
  const [handledRequest, setHandledRequest] = useState(target?.request)
  const [reflectionDraft, setReflectionDraft] = useState('')
  const [offlineDownload, setOfflineDownload] = useState<{ id: string; message: string; busy: boolean } | null>(null)
  const [searchVerses, setSearchVerses] = useState<BibleScriptureRef[]>([])
  const [searchResources, setSearchResources] = useState<StudyResource[]>([])
  // 15 · Letture pulite: si apre sul capitolo da leggere; piano e catalogo in «Altro».
  const [tab, setTabState] = useState<'lettura' | 'catalogo' | 'ricerca' | 'piano'>(
    orderedPlans.length ? readingResume.tab : 'catalogo',
  )
  const setTab = (next: 'lettura' | 'catalogo' | 'ricerca' | 'piano') => {
    setTabState(next)
    setReadingResume({ tab: next })
  }
  const [catalogVisible, setCatalogVisible] = useState(CATALOG_PAGE_SIZE)
  const [readingPick, setReadingPick] = useState<{ planId: string; index: number } | null>(null)
  const [planMsg, setPlanMsg] = useState('')
  const [searchFailed, setSearchFailed] = useState(false)
  const [chapterReader, setChapterReader] = useState<{
    label: string
    verses: ChapterVerse[]
    fromSaved: boolean
  } | null>(null)
  const [chapterReaderError, setChapterReaderError] = useState('')
  const [chapterReaderBusy, setChapterReaderBusy] = useState(false)
  const [preparedChapters, setPreparedChapters] = useState<Set<string>>(new Set())
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri proprio quel percorso in «Leggi».
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (searchLanding?.kind === 'lettura' && searchLanding.request !== handledLanding) {
    setHandledLanding(searchLanding.request)
    setActiveIdState(searchLanding.id)
    setTabState(searchLanding.readingTab ?? 'lettura')
    setReflectionDraft('')
  }

  if (target && target.request !== handledRequest) {
    setHandledRequest(target.request)
    setActiveIdState(target.id)
    setTabState('lettura')
    setReflectionDraft('')
  }

  const active = plans.find((p) => p.id === activeId) || orderedPlans[0] || null
  const guide = active ? buildBibleReadingGuide(active) : null
  const status = active ? getBibleReadingStatus(active) : null
  const linkedTopic = useAppStore((s) => active ? findReadingNotebook(active, s.topics) : undefined)
  const openNotebookTopic = useAppStore((s) => s.openNotebookTopic)

  useEffect(() => {
    if (!target) return
    const plan = useAppStore.getState().bibleReadingPlans.find((item) => item.id === target.id)
    if (plan) {
      const next = getBibleReadingStatus(plan).next
      const element = document.getElementById(next || `studio-search-lettura-${target.id}`)
      element?.focus({ preventScroll: true })
      element?.scrollIntoView({ block: 'start' })
    }
    useAppStore.setState({ bibleReadingTarget: null })
  }, [target])
  const readingTexts = guide?.readings.map((reading) => reading.text) || []
  const completedReadings = active?.studyProgress?.completedReadings || []
  const firstUnread = nextUnreadIndex(readingTexts, completedReadings)
  const savedChapterIndex = active ? readingResume.chapterByPlan[active.id] : undefined
  const readingIndex =
    active && readingPick?.planId === active.id
      ? clampReadingIndex(readingPick.index, readingTexts.length)
      : resumeChapterIndex(savedChapterIndex, firstUnread, readingTexts.length)
  const currentReading = guide?.readings[readingIndex] || null
  const finishedCount = readingTexts.filter((text) => completedReadings.includes(text)).length
  const allReadingsDone = readingTexts.length > 0 && firstUnread === -1

  function pickReading(index: number) {
    if (!active) return
    const next = clampReadingIndex(index, readingTexts.length)
    setReadingPick({ planId: active.id, index: next })
    // Ricorda dove sei in questo percorso: riaprendo torni qui,
    // anche se stai rileggendo un capitolo già finito.
    setReadingResume({
      chapterByPlan: { ...readingResume.chapterByPlan, [active.id]: next },
    })
    setChapterReader(null)
    setChapterReaderError('')
  }

  async function openChapterReader(label: string, bibleCode?: string) {
    const ref = chapterRefFromBibleCode(bibleCode)
    if (!ref || chapterReaderBusy) return
    setChapterReaderBusy(true)
    setChapterReaderError('')
    try {
      const { html, fromSaved } = await readChapterHtml({
        bookNum: ref.book,
        chapter: ref.chapter,
        language,
      })
      const verses = versesFromChapterHtml(html, ref.book, ref.chapter)
      if (!verses.length) {
        setChapterReaderError(
          'Non sono riuscito a mostrare il testo di questo capitolo qui. Puoi aprirlo con i pulsanti qui sopra.',
        )
        return
      }
      setPreparedChapters((prev) => new Set(prev).add(`${ref.book}:${ref.chapter}`))
      setChapterReader({ label, verses, fromSaved })
    } catch (e) {
      setChapterReaderError(
        toSimpleError(e, 'Capitolo non disponibile qui in questo momento. Riprova tra poco.'),
      )
    } finally {
      setChapterReaderBusy(false)
    }
  }

  // Quali capitoli del percorso sono già preparati senza rete.
  useEffect(() => {
    let cancelled = false
    const refs = (active?.scriptures || [])
      .map((scr) => chapterRefFromBibleCode(scr.bible))
      .filter(Boolean) as Array<{ book: number; chapter: number }>
    void (async () => {
      const prepared = new Set<string>()
      for (const ref of refs) {
        if (await idbHasChapter(language, ref.book, ref.chapter)) {
          prepared.add(`${ref.book}:${ref.chapter}`)
        }
      }
      if (!cancelled && prepared.size) {
        setPreparedChapters((prev) => new Set([...prev, ...prepared]))
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, language])

  function finishChapter() {
    if (!active || !currentReading) return
    const completed = markReadingDone(completedReadings, currentReading.text)
    const latest = useAppStore.getState().bibleReadingPlans.find((plan) => plan.id === active.id)
    updateBiblePlan(active.id, {
      studyProgress: { ...latest?.studyProgress, completedReadings: completed },
    })
    const next = nextUnreadIndex(readingTexts, completed)
    pickReading(next === -1 ? readingIndex : next)
  }

  const catalog = useMemo(
    () => filterCatalog(kind, catalogFilter),
    [kind, catalogFilter],
  )
  // Catalogo a pagine: i 66 libri non si renderizzano tutti insieme.
  const catalogPage = pageCatalog(catalog, catalogVisible)

  async function generate(q = query, entry?: BibleCatalogEntry) {
    const text = (entry?.label || q).trim()
    if (!text || busy) return
    setError('')
    const base = createBibleReadingPlan({ kind, query: text, language, entry })
    pushBiblePlan(base)
    setActiveId(base.id)
    setQuery(base.query)
    setTab('lettura')
    await enrichPlan(base, entry?.query || text)
  }

  async function enrichPlan(base: BibleReadingPlan, searchQuery: string, retry = false) {
    if (busy) return
    setEnrichmentError(null)
    if (!navigator.onLine) {
      setEnrichmentError({ id: base.id, message: gentleEnrichmentMessage(true) })
      return
    }
    setLoadingPlan({ id: base.id, phase: 'fonti' })
    let generatedText = base.plan
    const currentPlan = () => useAppStore.getState().bibleReadingPlans.find((item) => item.id === base.id)
    try {
      const enrichment = await enrichBibleReadingPlan(base, searchQuery, language, (sources) => {
        const current = currentPlan()
        if (current) {
          const keepText = retry || current.plan !== generatedText
          const resources = [...current.resources]
          for (const resource of sources.resources) {
            if (!resources.some((item) => item.url === resource.url)) resources.push(resource)
          }
          updateBiblePlan(base.id, {
            resources,
            scriptures: sources.scriptures,
            plan: keepText ? current.plan : sources.plan,
          })
          if (!keepText) generatedText = sources.plan
        }
        setLoadingPlan({ id: base.id, phase: 'riflessioni' })
      })
      const current = currentPlan()
      if (enrichment && current) {
        const keepText = retry || current.plan !== generatedText
        updateBiblePlan(base.id, {
          title: !retry && current.title === base.title ? enrichment.title : current.title,
          plan: keepText && current.plan.trim()
            ? `${current.plan}\n\nApprofondimento AI\n${enrichment.plan}`
            : enrichment.plan,
          aiEnriched: true,
        })
      }
    } catch {
      // Niente errore tecnico sopra un percorso già salvato: messaggio
      // semplice e gentile, il percorso si può già leggere.
      setEnrichmentError({ id: base.id, message: gentleEnrichmentMessage(false) })
    } finally {
      setLoadingPlan(null)
    }
  }

  async function runSearch(q = query) {
    const text = q.trim()
    if (!text || searchBusy) return
    setSearchBusy(true)
    setError('')
    setSearchFailed(false)
    setTab('ricerca')
    try {
      const res = await searchBibleTopic({ query: text, language })
      setSearchVerses(res.verses)
      setSearchResources(res.resources)
      if (!res.verses.length && !res.resources.length) {
        setError('Nessun risultato su jw.org. Prova un altro termine.')
      }
    } catch (e) {
      setSearchFailed(true)
      setError(toSimpleError(e, 'Ricerca su jw.org non riuscita. Controlla la connessione e riprova.'))
    } finally {
      setSearchBusy(false)
    }
  }

  function addReflection() {
    if (!active || !reflectionDraft.trim()) return
    const reflections = [
      {
        id: uid('bref'),
        text: reflectionDraft.trim(),
        createdAt: new Date().toISOString(),
      },
      ...(active.reflections || []),
    ]
    updateBiblePlan(active.id, { reflections })
    setReflectionDraft('')
  }

  function removeReflection(id: string) {
    if (!active) return
    const before = active.reflections || []
    updateBiblePlan(active.id, {
      reflections: before.filter((r) => r.id !== id),
    })
    showUndoToast('Riflessione eliminata.', () =>
      updateBiblePlan(active.id, { reflections: before }),
    )
  }

  async function removePlan(plan: BibleReadingPlan) {
    const ok = await confirmInApp({
      title: 'Eliminare questo percorso?',
      message: `«${plan.title}» va nel Cestino (Impostazioni → I tuoi dati → Cestino) per 30 giorni, con riflessioni e progressi di lettura: da lì puoi ripristinarlo. Subito dopo puoi anche annullare.`,
      confirmLabel: 'Elimina percorso',
      danger: true,
    })
    if (!ok) return
    const before = useAppStore.getState()
    const snapshot = { bibleReadingPlans: before.bibleReadingPlans, trash: before.trash }
    removeBiblePlan(plan.id)
    if (activeId === plan.id) setActiveId(null)
    setPlanMsg(`Percorso «${plan.title}» eliminato: resta nel Cestino per 30 giorni.`)
    showUndoToast(`Percorso «${plan.title}» eliminato.`, () =>
      useAppStore.setState(snapshot),
    )
  }

  /**
   * La copia nel Quaderno non si aggiorna da sola: questo pulsante
   * porta le novità del percorso (risposte, diario libero, azione,
   * Scritture, materiali) senza duplicare e senza toccare le
   * modifiche fatte nel Quaderno.
   */
  function updateNotebookCopy() {
    if (!active || !linkedTopic) return
    if (active.notebookTopicId !== linkedTopic.id) {
      updateBiblePlan(active.id, { notebookTopicId: linkedTopic.id })
    }
    const { patch, added } = mergeReadingIntoNotebook(active, linkedTopic, uid)
    if (added > 0) updateTopic(linkedTopic.id, patch)
    setPlanMsg(
      added > 0
        ? `Copia nel Quaderno aggiornata: ${added} ${added === 1 ? 'novità aggiunta' : 'novità aggiunte'}.`
        : 'La copia nel Quaderno è già aggiornata: nessuna novità da aggiungere.',
    )
  }

  function savePlanAsStudy() {
    if (!active || !guide) return
    if (linkedTopic) {
      if (active.notebookTopicId !== linkedTopic.id) updateBiblePlan(active.id, { notebookTopicId: linkedTopic.id })
      openNotebookTopic(linkedTopic.id)
      return
    }
    const guidedReflections = Object.entries(active.studyProgress?.answers || {})
      .filter(([, response]) => response.trim())
      .map(([prompt, response]) => ({ id: uid('ref'), prompt, response: response.trim() }))
    const action = active.studyProgress?.action?.trim()
    const reflectionBlock = (active.reflections || [])
      .map((r, i) => `${i + 1}. ${r.text}`)
      .join('\n')
    const scriptureBlock = (active.scriptures || [])
      .map((s) => `• ${s.label}`)
      .join('\n')
    const interest = [
      active.blurb || '',
      active.plan.slice(0, 400),
      scriptureBlock ? `\nScritture:\n${scriptureBlock}` : '',
      reflectionBlock ? `\nLe mie riflessioni:\n${reflectionBlock}` : '',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000)

    const id = addTopic(
      active.title,
      `Percorso di lettura (${BIBLE_KIND_LABELS[active.kind]}): ${active.query}`,
    )
    updateBiblePlan(active.id, { notebookTopicId: id })
    updateTopic(id, {
      interest,
      resources: active.resources,
      objectives: [
        `Completare il percorso: ${active.query}`,
        ...(action ? [action] : []),
        ...(active.reflections || []).slice(0, 3).map((r) => r.text.slice(0, 120)),
      ],
      reflections: [
        ...guidedReflections,
        ...(active.reflections || []).map((r) => ({
          id: uid('ref'),
          prompt: 'Dal percorso di lettura Bibbia',
          response: r.text,
        })),
      ],
      ...(action ? { practices: [{ id: uid('practice'), action, tried: Boolean(active.studyProgress?.actionDone), outcome: '' }] } : {}),
      status: 'da_iniziare',
    })
    setView('studio')
  }

  return (
    <div className="stack">
      <SectionProgress section="lettureBibbia" />
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>Letture Bibbia</h2>
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              {tab === 'lettura'
                ? 'Un capitolo alla volta, con calma. Piano completo, catalogo e ricerca sono in «Altro».'
                : 'Catalogo per personaggi, racconti, libri e temi. Cerca su jw.org e prepara un percorso.'}
            </p>
          </div>
          {tab === 'lettura' && (
            <AltroMenu ariaLabel="Altro: altre azioni nelle Letture">
              <button type="button" onClick={() => setTab('piano')}>
                Piano di lettura completo
              </button>
              <button type="button" onClick={() => setTab('catalogo')}>
                Catalogo: scegli cosa leggere
              </button>
              <button type="button" onClick={() => setTab('ricerca')}>
                Cerca su jw.org
              </button>
              {active && (
                <button type="button" onClick={savePlanAsStudy}>
                  <NotebookPen size={14} /> {linkedTopic ? 'Apri nel Quaderno' : 'Salva nel Quaderno'}
                </button>
              )}
              {active && linkedTopic && (
                <button type="button" onClick={updateNotebookCopy}>
                  <NotebookPen size={14} /> Aggiorna copia nel Quaderno
                </button>
              )}
            </AltroMenu>
          )}
        </div>

        {tab !== 'lettura' && (
        <div className="seg-tabs" role="tablist" aria-label="Sezioni letture">
          {(
            [
              ['lettura', 'Leggi'],
              ['catalogo', 'Catalogo'],
              ['ricerca', 'Cerca su jw.org'],
              ['piano', 'Piano completo'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`chip ${tab === id ? 'active' : ''}`}
              onClick={() => {
                setError('')
                setTab(id)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        )}

        {(tab === 'catalogo' || tab === 'ricerca') && (
        <>
        <div className="chip-row" style={{ marginBottom: '0.75rem' }}>
          {(Object.keys(BIBLE_KIND_LABELS) as BibleReadingKind[]).map((k) => (
            <button
              key={k}
              type="button"
              className={`chip ${kind === k ? 'active' : ''}`}
              onClick={() => {
                setKind(k)
                setCatalogFilter('')
                setCatalogVisible(CATALOG_PAGE_SIZE)
                const first = BIBLE_READING_SUGGESTIONS[k][0]
                if (first) setQuery(first.label)
                setTab('catalogo')
              }}
            >
              {BIBLE_KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="bible-q">Cosa vuoi leggere?</label>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input
              id="bible-q"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setCatalogFilter(e.target.value)
                setCatalogVisible(CATALOG_PAGE_SIZE)
              }}
              placeholder="Es. Rut, Salmi, fede, figlio prodigo…"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (tab === 'ricerca') void runSearch()
                  else void generate()
                }
              }}
              style={{ flex: 1, minWidth: 180 }}
            />
            {tab === 'ricerca' ? (
              <button
                className="btn"
                type="button"
                disabled={searchBusy || !query.trim()}
                onClick={() => void runSearch()}
              >
                <Search size={16} />
                {searchBusy ? 'Cerco…' : 'Cerca'}
              </button>
            ) : (
              <button
                className="btn"
                type="button"
                disabled={busy || !query.trim()}
                onClick={() => void generate()}
              >
                <BookMarked size={16} />
                {busy ? 'Preparo…' : 'Prepara percorso'}
              </button>
            )}
          </div>
        </div>
        </>
        )}

        {error && searchFailed ? (
          <ErrorRetry message={error} busy={searchBusy} onRetry={() => void runSearch()} />
        ) : error ? (
          <p className="muted" role="status">{error}</p>
        ) : null}
        <BusyStatus
          message={
            searchBusy
              ? 'Sto cercando su jw.org…'
              : busy
                ? loadingPlan?.phase === 'fonti'
                  ? 'Sto preparando il percorso: cerco fonti su jw.org…'
                  : 'Sto preparando gli spunti di riflessione…'
                : ''
          }
        />
        {planMsg && <p className="muted" role="status">{planMsg}</p>}
      </section>

      {tab === 'lettura' && (
        <section className="panel reading-clean study-jump" id={active ? `studio-search-lettura-${active.id}` : 'reading-plan'} tabIndex={-1}>
          {active && guide ? (
            <>
              <span className="badge">{BIBLE_KIND_LABELS[active.kind]}</span>
              <h3 className="reading-clean-title">{active.title}</h3>
              {orderedPlans.length > 1 && (
                <div className="field reading-plan-picker">
                  <label htmlFor="reading-plan-select">Percorso</label>
                  <select
                    id="reading-plan-select"
                    value={active.id}
                    onChange={(event) => {
                      setActiveId(event.target.value)
                      setReflectionDraft('')
                      setReadingPick(null)
                    }}
                  >
                    {orderedPlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.title}{getBibleReadingStatus(plan).next ? '' : ' · Completato'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {loadingPlan?.id === active.id && (
                <BusyStatus
                  message={loadingPlan.phase === 'fonti'
                    ? 'Sto preparando il percorso: cerco fonti su jw.org… Puoi già leggere.'
                    : 'Sto preparando gli spunti di riflessione… Puoi già leggere.'}
                />
              )}
              {enrichmentError?.id === active.id && !busy && (
                <ErrorRetry
                  message={enrichmentError.message}
                  onRetry={() => void enrichPlan(active, active.query, true)}
                />
              )}
              <p className="reading-clean-progress">
                {readingTexts.length
                  ? `Capitolo ${readingIndex + 1} di ${readingTexts.length} · ${finishedCount} finiti`
                  : 'Nessun capitolo nel percorso'}
                {status ? ` · ${status.label}` : ''}
              </p>
              {readingTexts.length > 0 && (
                <div className="session-progress" aria-hidden style={{ marginTop: '0.6rem' }}>
                  <div
                    className="session-progress-bar"
                    style={{ width: `${(finishedCount / readingTexts.length) * 100}%` }}
                  />
                </div>
              )}
              {guide.intro && <p className="muted reading-clean-intro">{guide.intro}</p>}
              {currentReading ? (
                <>
                  <p className="reading-clean-text">{currentReading.text}</p>
                  {currentReading.scripture && (
                    <JwOpenButtons
                      url={currentReading.scripture.url}
                      bible={currentReading.scripture.bible}
                      webLabel={currentReading.scripture.label}
                      language={language}
                    />
                  )}
                  {completedReadings.includes(currentReading.text) && (
                    <p className="muted">Questo capitolo è già finito. Puoi rileggerlo con calma.</p>
                  )}
                  {currentReading.scripture &&
                    chapterRefFromBibleCode(currentReading.scripture.bible) &&
                    (() => {
                      const ref = chapterRefFromBibleCode(currentReading.scripture.bible)!
                      const prepared = preparedChapters.has(`${ref.book}:${ref.chapter}`)
                      return (
                        <div style={{ marginTop: '0.75rem' }}>
                          <button
                            type="button"
                            className="btn secondary"
                            disabled={chapterReaderBusy}
                            onClick={() =>
                              void openChapterReader(
                                currentReading.scripture!.label,
                                currentReading.scripture!.bible,
                              )
                            }
                          >
                            {chapterReaderBusy
                              ? 'Apro il capitolo…'
                              : prepared
                                ? 'Leggi il capitolo qui, anche senza rete'
                                : 'Leggi il capitolo qui'}
                          </button>
                          <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                            {prepared
                              ? 'Questo capitolo è già preparato sul telefono: si legge qui anche senza connessione.'
                              : 'Il testo si apre qui nella sezione; con «Prepara per leggere senza rete» nel Piano completo resta sul telefono anche offline.'}
                          </p>
                        </div>
                      )
                    })()}
                  {chapterReaderError && (
                    <p className="error-text" role="alert">{chapterReaderError}</p>
                  )}
                  {chapterReader && (
                    <div className="chapter-reader" style={{ marginTop: '1rem' }}>
                      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                        <h4 style={{ margin: 0 }}>{chapterReader.label}</h4>
                        <button
                          type="button"
                          className="btn discreto small"
                          onClick={() => setChapterReader(null)}
                        >
                          Chiudi il capitolo
                        </button>
                      </div>
                      <p className="muted" style={{ margin: '0.35rem 0' }}>
                        {chapterReader.fromSaved
                          ? 'Testo salvato sul telefono (jw.org): lo leggi anche senza rete.'
                          : 'Testo da jw.org, ora salvato sul telefono per leggerlo anche senza rete.'}
                      </p>
                      <div className="chapter-reader-text">
                        {chapterReader.verses.map((verse) => (
                          <p key={verse.verse} style={{ margin: '0.45rem 0' }}>
                            <strong>{verse.verse}</strong> {verse.text}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="empty">
                  Questo percorso non ha capitoli da spuntare.
                  <div style={{ marginTop: '0.8rem' }}>
                    <button type="button" className="btn" onClick={() => setTab('piano')}>
                      Apri il Piano completo
                    </button>
                  </div>
                </div>
              )}
              {allReadingsDone && (
                <div className="stack" style={{ marginTop: '1rem' }}>
                  <p className="muted" style={{ margin: 0 }}>
                    Hai finito tutti i capitoli. Ora puoi rispondere alle domande nel Piano
                    completo.
                  </p>
                  <button type="button" className="btn secondary" onClick={() => setTab('piano')}>
                    Vai alle domande
                  </button>
                </div>
              )}
              {currentReading && (
                <div className="session-bottom-bar reading-bottom-bar">
                  <button
                    type="button"
                    className="btn discreto reading-prev"
                    disabled={readingIndex <= 0}
                    onClick={() => pickReading(readingIndex - 1)}
                  >
                    ← Prima
                  </button>
                  {completedReadings.includes(currentReading.text) &&
                  readingIndex < readingTexts.length - 1 ? (
                    <button
                      type="button"
                      className="btn reading-done"
                      onClick={() => pickReading(readingIndex + 1)}
                    >
                      Capitolo dopo →
                    </button>
                  ) : allReadingsDone ? (
                    <button
                      type="button"
                      className="btn reading-done"
                      onClick={() => setTab('piano')}
                    >
                      Vai alle domande
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn reading-done"
                      onClick={finishChapter}
                    >
                      Capitolo finito ✓
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              Nessun percorso ancora. Scegli cosa leggere dal Catalogo.
              <div style={{ marginTop: '0.8rem' }}>
                <button type="button" className="btn" onClick={() => setTab('catalogo')}>
                  Apri il Catalogo
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'catalogo' && (
        <section className="panel">
          <h3>
            {BIBLE_KIND_LABELS[kind]} — {catalogPage.total} voci
          </h3>
          <p className="muted">
            Tocca una voce per preparare il percorso con scritture apribili e materiali jw.org.
            {kind === 'libro' && ' Cerca un libro qui sopra, oppure scorri con «Mostra altri».'}
          </p>
          <div className="list">
            {catalogPage.visible.map((entry) => (
              <div className="list-item" key={entry.label}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <strong>{entry.label}</strong>
                    <p className="muted" style={{ margin: '0.25rem 0' }}>
                      {entry.blurb}
                    </p>
                    {entry.scriptures && entry.scriptures.length > 0 && (
                      <div
                        className="stack"
                        style={{ gap: 6, marginTop: 6 }}
                      >
                        {entry.scriptures.slice(0, 4).map((scr) => (
                          <JwOpenButtons
                            key={scr.bible + scr.label}
                            bible={scr.bible}
                            language={language}
                            compact
                            webLabel={scr.label}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    className="btn discreto"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setQuery(entry.label)
                      void generate(entry.query, entry)
                    }}
                  >
                    {busy ? 'Sto preparando…' : 'Percorso'}
                  </button>
                </div>
              </div>
            ))}
            {catalogPage.total === 0 && (
              <div className="empty">
                Nessuna voce del catalogo corrisponde alla ricerca.
                <div style={{ marginTop: '0.8rem' }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setCatalogFilter('')
                      setQuery('')
                      setCatalogVisible(CATALOG_PAGE_SIZE)
                    }}
                  >
                    Mostra tutto il catalogo
                  </button>
                </div>
              </div>
            )}
          </div>
          {catalogPage.remaining > 0 && (
            <div className="row" style={{ marginTop: '0.85rem' }}>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setCatalogVisible((count) => count + CATALOG_PAGE_SIZE)}
              >
                Mostra altri ({catalogPage.remaining} ancora)
              </button>
              <span className="muted">
                {catalogPage.visible.length} di {catalogPage.total} voci
              </span>
            </div>
          )}
        </section>
      )}

      {tab === 'ricerca' && (
        <div className="split">
          <section className="panel">
            <h3>Scritture e libri (jw.org)</h3>
            <p className="muted">Apri direttamente in JW Library o sul sito.</p>
            <div className="list">
              {pageOf(searchVerses, visibleVerses).visible.map((v) => (
                <div className="list-item" key={v.id}>
                  <strong>{v.label}</strong>
                  {v.note && (
                    <p className="muted" style={{ margin: 0 }}>
                      {v.note}
                    </p>
                  )}
                  <JwOpenButtons
                    url={v.url}
                    bible={v.bible}
                    language={language}
                    webLabel={v.label}
                  />
                </div>
              ))}
              {searchVerses.length === 0 && (
                <div className="empty">Cerca un personaggio, un racconto o un tema su jw.org.</div>
              )}
              <ShowMoreButton
                remaining={pageOf(searchVerses, visibleVerses).remaining}
                label="Mostra altre Scritture"
                onShowMore={() => setVisibleVerses((count) => count + LIST_PAGE_SIZE)}
              />
            </div>
          </section>
          <section className="panel">
            <h3>Articoli e video collegati</h3>
            <div className="list">
              {pageOf(searchResources, visibleResources).visible.map((r) => (
                <div className="list-item" key={r.id}>
                  <strong>{r.title}</strong>
                  {r.notes && (
                    <p className="muted" style={{ margin: 0 }}>
                      {r.notes.slice(0, 140)}
                    </p>
                  )}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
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
                    <button
                      className="chip"
                      type="button"
                      onClick={() => {
                        const saved = saveResource(r, query)
                        setPlanMsg(saved ? `Salvato in Da leggere: ${r.title}` : 'Già presente in Da leggere.')
                      }}
                    >
                      <BookmarkPlus size={14} /> Salva
                    </button>
                  </div>
                </div>
              ))}
              {searchResources.length === 0 && (
                <div className="empty">I materiali pubblicati appariranno qui dopo la ricerca.</div>
              )}
              <ShowMoreButton
                remaining={pageOf(searchResources, visibleResources).remaining}
                label="Mostra altri materiali"
                onShowMore={() => setVisibleResources((count) => count + LIST_PAGE_SIZE)}
              />
            </div>
            {(searchVerses.length > 0 || searchResources.length > 0) && (
              <button
                className="btn secondary"
                type="button"
                style={{ marginTop: '0.75rem' }}
                disabled={busy}
                onClick={() => void generate(query)}
              >
                Crea percorso di lettura da questa ricerca
              </button>
            )}
          </section>
        </div>
      )}

      {tab === 'piano' && (
        <div className="split split-main-first">
          <section className="panel study-jump" id={active ? `studio-search-lettura-${active.id}` : 'reading-plan'} tabIndex={-1}>
            <button type="button" className="btn discreto small" onClick={() => setTab('lettura')}>
              ← Torna alla lettura pulita
            </button>
            {active ? (
              <div className="stack">
                <div className="section-head">
                  <div>
                    {loadingPlan?.id === active.id && (
                      <p className="muted" role="status">
                        {loadingPlan.phase === 'fonti' ? 'Cerco fonti su jw.org…' : 'Preparo gli spunti di riflessione…'}
                      </p>
                    )}
                    <span className="badge">{BIBLE_KIND_LABELS[active.kind]}</span>
                    <h3 style={{ margin: '0.4rem 0 0' }}>{active.title}</h3>
                    {active.blurb && <p className="muted">{active.blurb}</p>}
                    {!active.aiEnriched && (
                      <AiSendNotice what="il titolo e la ricerca di questo percorso di lettura, quando tocchi «Aggiungi approfondimento AI» nel menu «Altro»," />
                    )}
                  </div>
                  <AltroMenu ariaLabel="Altro: altre azioni per il percorso di lettura">
                    {!active.aiEnriched && (
                      <button type="button" disabled={busy} onClick={() => void enrichPlan(active, active.query, true)}>
                        {enrichmentError?.id === active.id ? 'Riprova approfondimento AI' : 'Aggiungi approfondimento AI'}
                      </button>
                    )}
                    {enrichmentError?.id === active.id && (
                      <button type="button" onClick={() => setView('impostazioni')}>
                        Impostazioni AI
                      </button>
                    )}
                    {active.resources[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          let added = 0
                          for (const r of active.resources) {
                            if (saveResource(r, active.query)) added += 1
                          }
                          setPlanMsg(added
                            ? `${added} ${added === 1 ? 'materiale salvato' : 'materiali salvati'} in Da leggere.`
                            : 'Questi materiali sono già in Da leggere.')
                        }}
                      >
                        <BookmarkPlus size={14} /> Salva tutti i materiali
                      </button>
                    )}
                  </AltroMenu>
                </div>
                {enrichmentError?.id === active.id && (
                  <ErrorRetry
                    message={enrichmentError.message}
                    busy={busy}
                    onRetry={() => void enrichPlan(active, active.query, true)}
                  />
                )}
                {orderedPlans.length > 1 && (
                  <div className="field">
                    <label htmlFor="reading-saved">Percorsi salvati</label>
                    <select id="reading-saved" value={active.id} onChange={(event) => {
                      setActiveId(event.target.value)
                      setReflectionDraft('')
                    }}>
                      {orderedPlans.map((plan) => (
                        <option key={plan.id} value={plan.id}>{plan.title}{getBibleReadingStatus(plan).next ? '' : ' · Completato'}</option>
                      ))}
                    </select>
                  </div>
                )}
                {status?.next && (
                  <a className="btn secondary" href={`#${status.next}`}>
                    {status.label}
                  </a>
                )}
                {guide && (
                  <BibleReadingGuide
                    guide={guide}
                    progress={active.studyProgress}
                    language={language}
                    onProgress={(patch) => {
                      const latest = useAppStore.getState().bibleReadingPlans.find((plan) => plan.id === active.id)
                      if (latest) updateBiblePlan(active.id, { studyProgress: { ...latest.studyProgress, ...patch } })
                    }}
                  />
                )}

                <details className="bible-study-details">
                  <summary>Testo completo e scritture collegate</summary>
                  <div className="stack">
                    <ExpandableField
                      label="Titolo percorso"
                      value={active.title}
                      onChange={(value) => updateBiblePlan(active.id, { title: value })}
                      rows={1}
                    />
                    <ExpandableField
                      label="Piano di lettura (modificabile)"
                      value={active.plan}
                      onChange={(value) => updateBiblePlan(active.id, { plan: value })}
                      rows={12}
                      narrate
                      previewCapped
                    />

                    <h4>Scritture da aprire</h4>
                    {!!active.scriptures?.length && (
                      <button type="button" className="btn secondary small" disabled={offlineDownload?.busy}
                        onClick={async () => {
                          const id = active.id
                          setOfflineDownload({ id, message: 'Controllo i capitoli…', busy: true })
                          let available = 0
                          const chapters = new Set<string>()
                          for (const scripture of active.scriptures || []) {
                            const code = scripture.bible || parseScriptureLabel(scripture.label).bible
                            if (code && /^\d{7,8}$/.test(code)) chapters.add(code.slice(0, -3))
                          }
                          for (const chapterCode of chapters) {
                            const bookNum = Number(chapterCode.slice(0, -3))
                            const chapter = Number(chapterCode.slice(-3))
                            try {
                              if (!await idbHasChapter(language, bookNum, chapter)) {
                                await preloadChapter({ bookNum, chapter, language })
                              }
                              if (await idbHasChapter(language, bookNum, chapter)) available++
                            } catch { /* Prosegue con gli altri capitoli. */ }
                          }
                          if (available > 0) {
                            const prepared = new Set<string>()
                            for (const chapterCode of chapters) {
                              const bookNum = Number(chapterCode.slice(0, -3))
                              const chapter = Number(chapterCode.slice(-3))
                              if (await idbHasChapter(language, bookNum, chapter)) {
                                prepared.add(`${bookNum}:${chapter}`)
                              }
                            }
                            setPreparedChapters((prev) => new Set([...prev, ...prepared]))
                          }
                          setOfflineDownload({ id, busy: false, message: chapters.size
                            ? `${available} di ${chapters.size} capitoli preparati: ora li leggi qui nella sezione, anche senza rete, con «Leggi qui, anche senza rete».`
                            : 'Nessun capitolo riconoscibile nel percorso.' })
                        }}>{offlineDownload?.busy ? 'Sto preparando…' : 'Prepara per leggere senza rete'}</button>
                    )}
                    {offlineDownload?.id === active.id && <p role="status">{offlineDownload.message}</p>}
                    <div className="list">
                      {(active.scriptures || []).map((scr) => {
                        const ref = chapterRefFromBibleCode(scr.bible)
                        const prepared = ref
                          ? preparedChapters.has(`${ref.book}:${ref.chapter}`)
                          : false
                        return (
                          <div className="list-item" key={scr.id}>
                            <JwOpenButtons
                              url={scr.url}
                              bible={scr.bible}
                              language={language}
                              webLabel={scr.label}
                            />
                            {ref && (
                              <div style={{ marginTop: 6 }}>
                                <button
                                  type="button"
                                  className="btn secondary small"
                                  disabled={chapterReaderBusy}
                                  onClick={() => void openChapterReader(scr.label, scr.bible)}
                                >
                                  {prepared
                                    ? 'Leggi qui, anche senza rete'
                                    : 'Leggi il capitolo qui'}
                                </button>
                                {prepared && (
                                  <span className="badge" style={{ marginLeft: 8 }}>
                                    Preparato senza rete
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                      {!active.scriptures?.length && (
                        <div className="empty">Nessuna Scrittura collegata ancora.</div>
                      )}
                    </div>
                    {chapterReaderError && (
                      <p className="error-text" role="alert">{chapterReaderError}</p>
                    )}
                    {chapterReader && (
                      <div className="chapter-reader" style={{ marginTop: '1rem' }}>
                        <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                          <h4 style={{ margin: 0 }}>{chapterReader.label}</h4>
                          <button
                            type="button"
                            className="btn discreto small"
                            onClick={() => setChapterReader(null)}
                          >
                            Chiudi il capitolo
                          </button>
                        </div>
                        <p className="muted" style={{ margin: '0.35rem 0' }}>
                          {chapterReader.fromSaved
                            ? 'Testo salvato sul telefono (jw.org): lo leggi anche senza rete.'
                            : 'Testo da jw.org, ora salvato sul telefono per leggerlo anche senza rete.'}
                        </p>
                        <div className="chapter-reader-text">
                          {chapterReader.verses.map((verse) => (
                            <p key={verse.verse} style={{ margin: '0.45rem 0' }}>
                              <strong>{verse.verse}</strong> {verse.text}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </details>

                <h4>Diario libero del percorso</h4>
                <p className="muted" style={{ margin: '0 0 0.5rem' }}>
                  Appunti liberi su questo percorso. Sono diversi dalle risposte
                  alle domande dello Studio guidato qui sopra: quelle restano
                  nelle domande, questi restano nel diario libero.
                </p>
                <div className="field">
                  <textarea
                    value={reflectionDraft}
                    onChange={(e) => setReflectionDraft(e.target.value)}
                    placeholder="Cosa imparo su Geova? Cosa posso applicare questa settimana?"
                    rows={3}
                  />
                </div>
                <button
                  className="btn discreto"
                  type="button"
                  disabled={!reflectionDraft.trim()}
                  onClick={addReflection}
                >
                  <span className="row" style={{ gap: 6 }}>
                    <Plus size={14} /> Aggiungi riflessione
                  </span>
                </button>
                <div className="list">
                  {(active.reflections || []).map((r) => (
                    <div className="list-item" key={r.id}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <p style={{ margin: 0, flex: 1 }}>{r.text}</p>
                        <button
                          className="btn discreto danger"
                          type="button"
                          aria-label="Elimina riflessione"
                          onClick={() => removeReflection(r.id)}
                        >
                          <Trash2 size={14} /> Elimina
                        </button>
                      </div>
                    </div>
                  ))}
                  {!active.reflections?.length && (
                    <div className="empty">Nessun appunto nel diario libero. Scrivi qui sopra la prima riflessione.</div>
                  )}
                </div>

                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button className="btn" type="button" onClick={savePlanAsStudy}>
                    <span className="row" style={{ gap: 6 }}>
                      <NotebookPen size={14} /> {linkedTopic ? 'Apri nel Quaderno' : 'Salva nel Quaderno'}
                    </span>
                  </button>
                  {linkedTopic && (
                    <button className="btn secondary" type="button" onClick={updateNotebookCopy}>
                      Aggiorna copia nel Quaderno
                    </button>
                  )}
                </div>
                {linkedTopic && (
                  <p className="muted" style={{ margin: '0.45rem 0 0' }}>
                    La copia nel Quaderno non si aggiorna da sola: «Aggiorna copia»
                    aggiunge le novità senza duplicare e senza toccare le tue
                    modifiche nel Quaderno.
                  </p>
                )}
              </div>
            ) : (
              <div className="empty">
                Nessun percorso ancora. Scegli una voce dal Catalogo per iniziare.
                <div style={{ marginTop: '0.8rem' }}>
                  <button type="button" className="btn" onClick={() => setTab('catalogo')}>
                    Apri il Catalogo
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Fonti jw.org</h3>
            <div className="list">
              {(active?.resources || []).map((r) => (
                <div className="list-item" key={r.id}>
                  <strong>{r.title}</strong>
                  {r.notes && (
                    <p className="muted" style={{ margin: 0 }}>
                      {r.notes.slice(0, 160)}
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
              {!active?.resources.length && (
                <div className="empty">
                  {loadingPlan?.id === active?.id && loadingPlan ? 'Ricerca in corso…' : 'Nessuna fonte aggiuntiva per questo percorso.'}
                </div>
              )}
            </div>

            <h3 style={{ marginTop: '1.25rem' }}>Percorsi salvati ({plans.length})</h3>
            <div className="list">
              {plans.length === 0 && <div className="empty">Nessun percorso ancora.</div>}
              {orderedPlans.map((p) => (
                <div
                  className={`list-item ${active?.id === p.id ? 'active' : ''}`}
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setActiveId(p.id)
                    setReflectionDraft('')
                    setTab('lettura')
                    window.setTimeout(
                      () =>
                        document
                          .getElementById(`studio-search-lettura-${p.id}`)
                          ?.scrollIntoView({ block: 'start' }),
                      60,
                    )
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveId(p.id)}
                >
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <strong>{p.title}</strong>
                    <button
                      className="btn discreto danger"
                      type="button"
                      aria-label={`Elimina percorso ${p.title}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        void removePlan(p)
                      }}
                    >
                      <Trash2 size={14} /> Elimina
                    </button>
                  </div>
                  <span className="badge">{BIBLE_KIND_LABELS[p.kind]}</span>
                  {(p.reflections?.length || 0) > 0 && (
                    <span className="muted"> · {p.reflections!.length} riflessioni</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
