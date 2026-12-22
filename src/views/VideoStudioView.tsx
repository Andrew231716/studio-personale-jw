import { useEffect, useMemo, useState } from 'react'
import {
  BookmarkPlus,
  Captions,
  Check,
  FolderOpen,
  NotebookPen,
  Pencil,
  PlayCircle,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { AiSendNotice } from '../components/AiSendNotice'
import { AltroMenu } from '../components/AltroMenu'
import { StepFlow } from '../components/SimpleFlow'
import { VIDEO_STEPS, canOpenVideoStep } from '../lib/simpleFlows'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { ExpandableField } from '../components/ExpandableField'
import { SectionProgress } from '../components/SectionProgress'
import { TranscriptKaraoke } from '../components/TranscriptKaraoke'
import {
  fetchLatestVideos,
  fetchMediaByLank,
  resolveVideoLink,
  searchJw,
  type LatestMediaItem,
  type PageVideoChoice,
} from '../lib/jwApi'
import { uid } from '../lib/id'
import { buildVideoStudyGuide, type VideoStudyGuide } from '../lib/videoStudyGuide'
import {
  buildTranscriptFromCues,
  cueTimeToSeconds,
  cuesDurationSeconds,
  filterCuesByTimeRange,
  formatClock,
  redistributeTranscriptToCues,
  resolveTimeRange,
  type VttCue,
} from '../lib/vtt'
import { useAppStore } from '../store/useAppStore'
import type { SavedVideoTranscript } from '../types'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

type Phase = 'pick' | 'transcript' | 'guide'

export function VideoStudioView() {
  const language = useAppStore((s) => s.settings.language)
  const addTopic = useAppStore((s) => s.addTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const setView = useAppStore((s) => s.setView)
  const startSession = useAppStore((s) => s.startSession)
  const saveResource = useAppStore((s) => s.saveResource)
  const savedTranscripts = useAppStore((s) => s.savedVideoTranscripts)
  const saveVideoTranscript = useAppStore((s) => s.saveVideoTranscript)
  const updateVideoTranscript = useAppStore((s) => s.updateVideoTranscript)
  const removeVideoTranscript = useAppStore((s) => s.removeVideoTranscript)

  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [visibleSaved, setVisibleSaved] = useState(LIST_PAGE_SIZE)
  const [visibleVideos, setVisibleVideos] = useState(LIST_PAGE_SIZE)
  const [paste, setPaste] = useState('')
  const [latest, setLatest] = useState<LatestMediaItem[]>([])
  const [searchHits, setSearchHits] = useState<
    Array<{ title: string; url: string; lank?: string; snippet: string }>
  >([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [phase, setPhase] = useState<Phase>('pick')

  const [videoTitle, setVideoTitle] = useState('')
  const [lank, setLank] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [progressiveUrl, setProgressiveUrl] = useState('')
  const [allCues, setAllCues] = useState<VttCue[]>([])
  const [startMin, setStartMin] = useState('0')
  const [endMin, setEndMin] = useState('')
  const [showTimed, setShowTimed] = useState(false)
  const [showKaraoke, setShowKaraoke] = useState(true)
  const [guide, setGuide] = useState<VideoStudyGuide | null>(null)
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null)
  const [editingTranscript, setEditingTranscript] = useState(false)
  const [draftTranscript, setDraftTranscript] = useState('')
  const [mediaRefreshBusy, setMediaRefreshBusy] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(false)
  const [pageChoices, setPageChoices] = useState<{
    pageTitle: string
    language: string
    videos: PageVideoChoice[]
  } | null>(null)
  const [failedAction, setFailedAction] = useState<{ message: string; retry: () => void } | null>(null)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri l'elenco delle salvate, evidenziata.
  useEffect(() => {
    if (searchLanding?.kind !== 'video') return
    setPhase('pick')
    setResultsOpen(true)
    setVisibleSaved(Number.MAX_SAFE_INTEGER)
  }, [searchLanding])

  async function loadLatest() {
    try {
      const items = await fetchLatestVideos(language)
      setLatest(items.filter((v) => v.lank))
      setFailedAction(null)
    } catch (e) {
      setLatest([])
      setFailedAction({
        message: `Video recenti non disponibili: ${toSimpleError(e, 'controlla la connessione e riprova.')}`,
        retry: () => void loadLatest(),
      })
    }
  }

  const totalSec = useMemo(() => cuesDurationSeconds(allCues), [allCues])

  // Intervallo invertito messo in ordine, ma dichiarato (Pacchetto 7).
  const range = useMemo(
    () => resolveTimeRange(startMin, endMin, totalSec),
    [startMin, endMin, totalSec],
  )

  const filtered = useMemo(() => {
    if (!allCues.length) return { cues: [] as VttCue[], transcript: '', timedText: '' }
    const cues = filterCuesByTimeRange(allCues, range.startSec, range.endSec || totalSec)
    const built = buildTranscriptFromCues(cues)
    return { cues, ...built }
  }, [allCues, range.startSec, range.endSec, totalSec])

  useEffect(() => {
    void loadLatest()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  async function runSearch() {
    const q = query.trim()
    if (!q || busy) return
    setBusy('search')
    setError('')
    setFailedAction(null)
    try {
      const results = await searchJw(q, { language, filter: 'videos' })
      const hits = results
        .filter((r) => r.lank)
        .slice(0, 12)
        .map((r) => ({
          title: r.title,
          url: r.url,
          lank: r.lank,
          snippet: r.snippet,
        }))
      setSearchHits(hits)
      // I risultati si vedono subito: elenco aperto, non nascosto in «Altro».
      setResultsOpen(true)
      setHint(hits.length
        ? `Trovati ${hits.length} video: sono qui sotto, in «Risultati video», prima delle trascrizioni salvate.`
        : `Nessun video trovato per «${q}». Prova con altre parole.`)
      if (hits.length) {
        window.setTimeout(() => {
          document
            .getElementById('video-search-results')
            ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }, 80)
      }
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Ricerca video non riuscita. Controlla la connessione e riprova.'),
        retry: () => void runSearch(),
      })
      setSearchHits([])
    } finally {
      setBusy('')
    }
  }

  async function loadTranscript(from: string, titleHint = '', languageOverride = '') {
    if (busy) return
    setBusy('transcript')
    setError('')
    setFailedAction(null)
    setHint('')
    setGuide(null)
    setActiveSavedId(null)
    setPageChoices(null)
    try {
      const resolved = await resolveVideoLink(from, languageOverride || language)
      if (resolved.kind === 'choices') {
        // Pagina JW.org con più video: scelta chiara, mai il primo in silenzio.
        setPageChoices({
          pageTitle: resolved.pageTitle,
          language: resolved.language,
          videos: resolved.videos,
        })
        setHint(
          `In questa pagina JW.org ci sono ${resolved.videos.length} video: scegli quale trascrivere qui sotto.`,
        )
        return
      }
      const result = resolved
      setPageChoices(null)
      const duration = cuesDurationSeconds(result.cues)
      setVideoTitle(result.media.title || titleHint || 'Video JW')
      setLank(result.media.lank)
      setVideoUrl(result.media.url)
      setProgressiveUrl(result.media.progressiveUrl || '')
      setAllCues(result.cues)
      setStartMin('0')
      setEndMin(duration ? String(Math.ceil(duration / 60)) : '')
      setShowKaraoke(true)
      setPhase('transcript')
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Trascrizione non disponibile per questo video. Controlla il link e riprova.'),
        retry: () => void loadTranscript(from, titleHint, languageOverride),
      })
    } finally {
      setBusy('')
    }
  }

  async function refreshProgressiveUrl(forLank = lank, savedId = activeSavedId) {
    const key = forLank.trim()
    if (!key || mediaRefreshBusy) return ''
    setMediaRefreshBusy(true)
    try {
      const media = await fetchMediaByLank(key, language)
      const url = media.progressiveUrl || ''
      if (url) {
        setProgressiveUrl(url)
        if (savedId) updateVideoTranscript(savedId, { progressiveUrl: url })
      }
      return url
    } catch {
      return ''
    } finally {
      setMediaRefreshBusy(false)
    }
  }

  async function openSavedTranscript(entry: SavedVideoTranscript) {
    setError('')
    setHint('')
    setGuide(null)
    setEditingTranscript(false)
    setVideoTitle(entry.title)
    setLank(entry.lank)
    setVideoUrl(entry.sourceUrl)
    setProgressiveUrl(entry.progressiveUrl || '')
    setAllCues(entry.cues || [])
    const start = entry.rangeStartSec || 0
    const end = entry.rangeEndSec || cuesDurationSeconds(entry.cues || [])
    const fmtInput = (sec: number) => {
      const m = Math.floor(sec / 60)
      const s = Math.floor(sec % 60)
      return s ? `${m}:${String(s).padStart(2, '0')}` : String(m)
    }
    setStartMin(fmtInput(start))
    setEndMin(fmtInput(end))
    setShowKaraoke(true)
    setActiveSavedId(entry.id)
    setPhase('transcript')
    setHint(`Trascrizione riaperta: ${entry.title}`)
    // URL progressive spesso scadono: rinnova sempre da lank
    if (entry.lank) {
      const url = await refreshProgressiveUrl(entry.lank, entry.id)
      if (!url && !entry.progressiveUrl) {
        setError('Audio del video non trovato. Riapri il video da jw.org e riprova.')
      }
    }
  }

  function startEditTranscript() {
    setShowKaraoke(false)
    setShowTimed(false)
    setDraftTranscript(filtered.transcript)
    setEditingTranscript(true)
  }

  function cancelEditTranscript() {
    setEditingTranscript(false)
    setDraftTranscript('')
  }

  function saveTranscriptEdit() {
    const nextCues = redistributeTranscriptToCues(filtered.cues, draftTranscript)
    if (!nextCues.length) {
      setError('Niente da salvare: trascrizione vuota.')
      return
    }
    const start = range.startSec
    const end = range.endSec || totalSec
    const kept = allCues.filter((c) => {
      const cs = cueTimeToSeconds(c.start)
      const ce = cueTimeToSeconds(c.end)
      return !(ce >= start && cs <= end)
    })
    const merged = [...kept, ...nextCues].sort(
      (a, b) => cueTimeToSeconds(a.start) - cueTimeToSeconds(b.start),
    )
    setAllCues(merged)
    setEditingTranscript(false)
    setDraftTranscript('')
    setError('')
    if (activeSavedId) {
      const built = buildTranscriptFromCues(merged)
      updateVideoTranscript(activeSavedId, {
        cues: merged,
        transcript: built.transcript,
        timedText: built.timedText,
      })
      setHint('Trascrizione modificata e salvata.')
    } else {
      setHint('Trascrizione aggiornata. Tocca «Salva trascrizione qui» per tenerla.')
    }
  }

  function saveCurrentTranscript() {
    if (!allCues.length || !filtered.transcript.trim()) {
      setError('Nessuna trascrizione da salvare in questo intervallo.')
      return
    }
    const built = buildTranscriptFromCues(allCues)
    const saved = saveVideoTranscript({
      id: activeSavedId || undefined,
      title: videoTitle.trim() || 'Video JW',
      lank,
      sourceUrl: videoUrl,
      progressiveUrl: progressiveUrl || undefined,
      language,
      cues: allCues,
      transcript: built.transcript,
      timedText: built.timedText,
      rangeStartSec: range.startSec,
      rangeEndSec: range.endSec || totalSec,
    })
    setActiveSavedId(saved.id)
    setError('')
    setHint(
      `Trascrizione salvata in Video → studio · intervallo ${formatClock(saved.rangeStartSec)}–${formatClock(saved.rangeEndSec)}.`,
    )
  }

  function resetFullRange() {
    setStartMin('0')
    setEndMin(totalSec ? String(Math.ceil(totalSec / 60)) : '')
    setGuide(null)
  }

  async function createGuide() {
    if (!filtered.transcript.trim()) {
      setError('Nessun testo in questo intervallo. Controlla da/a minuto.')
      return
    }
    if (busy) return
    setBusy('guide')
    setError('')
    setFailedAction(null)
    try {
      const built = await buildVideoStudyGuide({
        videoTitle: videoTitle.trim() || 'Video JW',
        transcript: filtered.transcript,
      })
      setGuide(built)
      if (built.localReason) setHint(`Guida preparata in locale. ${built.localReason}`)
      setPhase('guide')
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Guida non generata. Riprova tra poco.'),
        retry: () => void createGuide(),
      })
    } finally {
      setBusy('')
    }
  }

  function saveToNotebook(openSession = false, excerptOnly = false) {
    if (!guide && !excerptOnly) return
    const rangeLabel = `${formatClock(range.startSec)}–${formatClock(range.endSec)}`
    const notebookTitle = videoTitle.trim() || guide?.title.trim() || 'Video JW'
    const interest = [
      excerptOnly ? '' : guide?.summary,
      '',
      `Fonte video JW: ${notebookTitle}`,
      `Intervallo trascrizione: ${rangeLabel}`,
      videoUrl ? `Link del video: ${videoUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n')

    const id = addTopic(notebookTitle, interest)
    updateTopic(id, {
      title: notebookTitle,
      objectives: excerptOnly ? [] : guide?.objectives || [],
      reflections: excerptOnly ? [{ id: uid('reflection'), prompt: `Estratto · ${rangeLabel}`, response: filtered.transcript }] : guide?.reflections || [],
      questions: excerptOnly ? [] : guide?.questions || [],
      practices: excerptOnly ? [] : guide?.practices || [],
      transcript: filtered.transcript,
      transcriptMeta: {
        lank,
        videoTitle: notebookTitle,
        sourceUrl: videoUrl,
        createdAt: new Date().toISOString(),
        rangeStartSec: range.startSec,
        rangeEndSec: range.endSec,
      },
      resources: [
        {
          id: uid('res'),
          title: notebookTitle,
          url: videoUrl,
          kind: 'video',
          lank,
          notes: `Trascrizione sottotitoli jw.org · intervallo ${rangeLabel}`,
          libraryUrl: lank
            ? `jwlibrary:///finder?wtlocale=${encodeURIComponent(language)}&lank=${encodeURIComponent(lank)}`
            : undefined,
        },
      ],
      status: 'in_corso',
    })
    if (openSession) {
      startSession(id)
      setView('sessione')
    } else {
      setView('studio')
    }
  }

  const rangeLabel = `${formatClock(range.startSec)}–${formatClock(range.endSec || totalSec)}`
  // 16 · Video a 3 passi: 1 link, 2 leggi/guarda, 3 salva gli appunti.
  const videoStep = phase === 'pick' ? 1 : phase === 'transcript' ? 2 : 3
  function goVideoStep(step: number) {
    if (!canOpenVideoStep(step, allCues.length > 0, Boolean(guide))) return
    setPhase(step === 1 ? 'pick' : step === 2 ? 'transcript' : 'guide')
  }

  return (
    <div className="stack">
      <SectionProgress section="videoStudio" />
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>Video → studio</h2>
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              Tre passi semplici: incolla il link, leggi e guarda, salva gli appunti nel Quaderno.
            </p>
          </div>
          <AltroMenu ariaLabel="Altro: altre azioni in Video">
            <button
              type="button"
              onClick={() => {
                if (showSearch && phase === 'pick') {
                  setShowSearch(false)
                  return
                }
                // La ricerca sta nel passo 1: ci si torna e il campo si vede.
                setShowSearch(true)
                setPhase('pick')
                window.setTimeout(() => {
                  const input = document.getElementById('video-q')
                  input?.scrollIntoView({ block: 'center' })
                  input?.focus({ preventScroll: true })
                }, 60)
              }}
            >
              {showSearch && phase === 'pick' ? 'Nascondi ricerca video' : 'Cerca un video su jw.org'}
            </button>
          </AltroMenu>
        </div>

        <StepFlow
          steps={[...VIDEO_STEPS]}
          current={videoStep}
          onSelect={goVideoStep}
          canSelect={(step) => canOpenVideoStep(step, allCues.length > 0, Boolean(guide))}
          ariaLabel="Passi per studiare un video"
        />
        <p className="muted step-hint">
          Passo {videoStep} di 3 ·{' '}
          {phase === 'pick'
            ? 'Incolla il link di un video di jw.org, oppure di una pagina JW.org che contiene un video.'
            : phase === 'transcript'
              ? 'Leggi e guarda la trascrizione. Intervallo e altre azioni sono in «Altro».'
              : 'Controlla gli appunti e salvali nel Quaderno.'}
        </p>

        {phase === 'pick' && (
        <>
        <div className="field">
          <label htmlFor="video-paste">Incolla il link del video</label>
          <div className="row">
            <input
              id="video-paste"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !busy && paste.trim() && void loadTranscript(paste)}
              placeholder="Link video o pagina con video, da jw.org o JW Library"
              style={{ flex: 1, minWidth: 180 }}
            />
            <button
              className="btn"
              type="button"
              disabled={Boolean(busy) || !paste.trim()}
              onClick={() => void loadTranscript(paste)}
            >
              <span className="row" style={{ gap: 6 }}>
                <Captions size={16} />
                {busy === 'transcript' ? 'Sto preparando…' : 'Trascrivi'}
              </span>
            </button>
          </div>
        </div>

        {(showSearch || query.trim()) && (
        <div className="field">
          <label htmlFor="video-q">Cerca video su jw.org</label>
          <div className="row">
            <input
              id="video-q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Es. pazienza, famiglia, ministero…"
              onKeyDown={(e) => e.key === 'Enter' && void runSearch()}
              style={{ flex: 1, minWidth: 180 }}
            />
            <button
              className="btn secondary"
              type="button"
              disabled={Boolean(busy) || !query.trim()}
              onClick={() => void runSearch()}
            >
              <span className="row" style={{ gap: 6 }}>
                <Search size={16} />
                {busy === 'search' ? 'Sto cercando…' : 'Cerca'}
              </span>
            </button>
          </div>
        </div>
        )}
        </>
        )}

        <BusyStatus
          message={
            busy === 'search'
              ? 'Sto cercando video su jw.org…'
              : busy === 'transcript'
                ? 'Sto preparando la trascrizione…'
                : busy === 'guide'
                  ? 'Sto preparando la guida di studio…'
                  : ''
          }
        />
        {failedAction && (
          <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={Boolean(busy)} />
        )}
        {error && <p className="muted" role="status">{error}</p>}
        {hint && !error && (
          <p className="muted" role="status" aria-live="polite" style={{ marginTop: '0.65rem' }}>
            {hint}
          </p>
        )}

        {phase === 'pick' && pageChoices && (
          <div className="stack" style={{ gap: '0.65rem', marginTop: '0.85rem' }}>
            <h3 style={{ margin: 0 }}>
              {pageChoices.pageTitle
                ? `Video nella pagina «${pageChoices.pageTitle}»`
                : 'Video in questa pagina'}
            </h3>
            {pageChoices.videos.map((video) => (
              <div className="list-item" key={video.lank}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                  <strong>{video.title || 'Video JW'}</strong>
                  {video.duration ? <span className="badge">{video.duration}</span> : null}
                </div>
                {!video.hasSubtitles && (
                  <p className="muted" style={{ margin: 0 }}>
                    Senza sottotitoli: non si può trascrivere.
                  </p>
                )}
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={Boolean(busy) || !video.hasSubtitles}
                    onClick={() => void loadTranscript(video.lank, video.title, pageChoices.language)}
                  >
                    <span className="row" style={{ gap: 6 }}>
                      <Captions size={14} /> Trascrivi questo
                    </span>
                  </button>
                </div>
              </div>
            ))}
            <button
              className="btn discreto"
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                setPageChoices(null)
                setHint('')
              }}
            >
              Annulla: incolla un altro link
            </button>
          </div>
        )}
      </section>

      {phase === 'pick' && (savedTranscripts.length > 0 || searchHits.length > 0 || latest.length > 0) && (
        <details
          className="panel step-altro"
          open={resultsOpen}
          onToggle={(e) => setResultsOpen((e.target as HTMLDetailsElement).open)}
        >
          <summary>
            {searchHits.length
              ? `Risultati video (${searchHits.length}) e trascrizioni salvate`
              : 'Altro: trascrizioni salvate e video da scegliere'}
          </summary>
          <div className="step-altro-body">
      {searchHits.length > 0 ? (
        <>
      {(searchHits.length > 0 || latest.length > 0) && (
        <section className="panel" id="video-search-results">
          <h3>
            {searchHits.length
              ? `Risultati della ricerca (${searchHits.length})`
              : 'Video recenti'}
          </h3>
          {searchHits.length > 0 && savedTranscripts.length > 0 && (
            <p className="muted" style={{ marginTop: 0 }}>
              I risultati della ricerca stanno qui sopra; le trascrizioni
              salvate sono subito sotto.
            </p>
          )}
          <div className="list">
            {pageOf<Array<{ title: string; url: string; lank?: string; snippet?: string; description?: string; duration?: string; hasSubtitles?: boolean }>[number]>(searchHits.length ? searchHits : latest, visibleVideos).visible.map((v) => {
              const itemLank = 'lank' in v ? v.lank : undefined
              const title = v.title
              const url = v.url
              const snippet =
                'snippet' in v ? v.snippet : 'description' in v ? v.description : ''
              const hasSub = 'hasSubtitles' in v ? Boolean(v.hasSubtitles) : true
              return (
                <div className="list-item" key={`${itemLank || url}-${title}`}>
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <strong>{title}</strong>
                    {'duration' in v && v.duration ? (
                      <span className="badge">{String(v.duration)}</span>
                    ) : null}
                  </div>
                  {snippet ? (
                    <p className="muted" style={{ margin: 0 }}>
                      {snippet.slice(0, 180)}
                    </p>
                  ) : null}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <JwOpenButtons url={url} lank={itemLank} language={language} compact />
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={Boolean(busy) || !itemLank || hasSub === false}
                      onClick={() => void loadTranscript(itemLank || url, title)}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <Captions size={14} /> Trascrivi
                      </span>
                    </button>
                  </div>
                  {hasSub === false && (
                    <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                      Sottotitoli non disponibili per questo video.
                    </p>
                  )}
                </div>
              )
            })}
            <ShowMoreButton
              remaining={pageOf<Array<{ title: string; url: string; lank?: string; snippet?: string; description?: string; duration?: string; hasSubtitles?: boolean }>[number]>(searchHits.length ? searchHits : latest, visibleVideos).remaining}
              label="Mostra altri video"
              onShowMore={() => setVisibleVideos((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}
      {savedTranscripts.length > 0 && (
        <section className="panel">
          <div className="section-head">
            <div>
              <h3>Trascrizioni salvate</h3>
              <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                Restano qui anche dopo aver cambiato sezione. Riaprile quando vuoi.
              </p>
            </div>
            <span className="badge">{savedTranscripts.length}</span>
          </div>
          <div className="list">
            {pageOf(savedTranscripts, visibleSaved).visible.map((t) => {
              const rangeTxt = `${formatClock(t.rangeStartSec)}–${formatClock(t.rangeEndSec)}`
              const when = t.updatedAt
                ? new Date(t.updatedAt).toLocaleString('it-IT')
                : ''
              return (
                <div
                  className={`list-item${activeSavedId === t.id ? ' is-active-saved' : ''}`}
                  key={t.id}
                  id={`studio-search-video-${t.id}`}
                  tabIndex={-1}
                >
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ overflowWrap: 'anywhere' }}>{t.title}</strong>
                    <span className="badge">{rangeTxt}</span>
                  </div>
                  <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                    {(t.transcript || '').slice(0, 160)}
                    {(t.transcript || '').length > 160 ? '…' : ''}
                  </p>
                  {when && (
                    <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.8rem' }}>
                      Salvata: {when}
                    </p>
                  )}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => openSavedTranscript(t)}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <FolderOpen size={14} /> Riapri
                      </span>
                    </button>
                    <JwOpenButtons
                      url={t.sourceUrl}
                      lank={t.lank}
                      language={language}
                      compact
                    />
                    <AltroMenu ariaLabel={`Altro: altre azioni per ${t.title}`}>
                    <button
                      className="danger"
                      type="button"
                      aria-label={`Elimina trascrizione ${t.title}`}
                      onClick={async () => {
                        const ok = await confirmInApp({
                          title: 'Eliminare questa trascrizione?',
                          message: `«${t.title}» (${rangeTxt}) verrà eliminata. Subito dopo potrai annullare per qualche secondo.`,
                          confirmLabel: 'Elimina',
                          danger: true,
                        })
                        if (!ok) return
                        const snapshot = { savedVideoTranscripts: useAppStore.getState().savedVideoTranscripts }
                        removeVideoTranscript(t.id)
                        if (activeSavedId === t.id) setActiveSavedId(null)
                        setHint('Trascrizione eliminata.')
                        showUndoToast('Trascrizione eliminata.', () => useAppStore.setState(snapshot))
                      }}
                    >
                      <Trash2 size={14} /> Elimina trascrizione
                    </button>
                    </AltroMenu>
                  </div>
                </div>
              )
            })}
            <ShowMoreButton
              remaining={pageOf(savedTranscripts, visibleSaved).remaining}
              label="Mostra altre trascrizioni salvate"
              onShowMore={() => setVisibleSaved((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}

        </>
      ) : (
        <>
      {savedTranscripts.length > 0 && (
        <section className="panel">
          <div className="section-head">
            <div>
              <h3>Trascrizioni salvate</h3>
              <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                Restano qui anche dopo aver cambiato sezione. Riaprile quando vuoi.
              </p>
            </div>
            <span className="badge">{savedTranscripts.length}</span>
          </div>
          <div className="list">
            {pageOf(savedTranscripts, visibleSaved).visible.map((t) => {
              const rangeTxt = `${formatClock(t.rangeStartSec)}–${formatClock(t.rangeEndSec)}`
              const when = t.updatedAt
                ? new Date(t.updatedAt).toLocaleString('it-IT')
                : ''
              return (
                <div
                  className={`list-item${activeSavedId === t.id ? ' is-active-saved' : ''}`}
                  key={t.id}
                  id={`studio-search-video-${t.id}`}
                  tabIndex={-1}
                >
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ overflowWrap: 'anywhere' }}>{t.title}</strong>
                    <span className="badge">{rangeTxt}</span>
                  </div>
                  <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                    {(t.transcript || '').slice(0, 160)}
                    {(t.transcript || '').length > 160 ? '…' : ''}
                  </p>
                  {when && (
                    <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.8rem' }}>
                      Salvata: {when}
                    </p>
                  )}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => openSavedTranscript(t)}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <FolderOpen size={14} /> Riapri
                      </span>
                    </button>
                    <JwOpenButtons
                      url={t.sourceUrl}
                      lank={t.lank}
                      language={language}
                      compact
                    />
                    <AltroMenu ariaLabel={`Altro: altre azioni per ${t.title}`}>
                    <button
                      className="danger"
                      type="button"
                      aria-label={`Elimina trascrizione ${t.title}`}
                      onClick={async () => {
                        const ok = await confirmInApp({
                          title: 'Eliminare questa trascrizione?',
                          message: `«${t.title}» (${rangeTxt}) verrà eliminata. Subito dopo potrai annullare per qualche secondo.`,
                          confirmLabel: 'Elimina',
                          danger: true,
                        })
                        if (!ok) return
                        const snapshot = { savedVideoTranscripts: useAppStore.getState().savedVideoTranscripts }
                        removeVideoTranscript(t.id)
                        if (activeSavedId === t.id) setActiveSavedId(null)
                        setHint('Trascrizione eliminata.')
                        showUndoToast('Trascrizione eliminata.', () => useAppStore.setState(snapshot))
                      }}
                    >
                      <Trash2 size={14} /> Elimina trascrizione
                    </button>
                    </AltroMenu>
                  </div>
                </div>
              )
            })}
            <ShowMoreButton
              remaining={pageOf(savedTranscripts, visibleSaved).remaining}
              label="Mostra altre trascrizioni salvate"
              onShowMore={() => setVisibleSaved((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}

      {(searchHits.length > 0 || latest.length > 0) && (
        <section className="panel" id="video-search-results">
          <h3>
            {searchHits.length
              ? `Risultati della ricerca (${searchHits.length})`
              : 'Video recenti'}
          </h3>
          {searchHits.length > 0 && savedTranscripts.length > 0 && (
            <p className="muted" style={{ marginTop: 0 }}>
              I risultati della ricerca stanno qui sopra; le trascrizioni
              salvate sono subito sotto.
            </p>
          )}
          <div className="list">
            {pageOf<Array<{ title: string; url: string; lank?: string; snippet?: string; description?: string; duration?: string; hasSubtitles?: boolean }>[number]>(searchHits.length ? searchHits : latest, visibleVideos).visible.map((v) => {
              const itemLank = 'lank' in v ? v.lank : undefined
              const title = v.title
              const url = v.url
              const snippet =
                'snippet' in v ? v.snippet : 'description' in v ? v.description : ''
              const hasSub = 'hasSubtitles' in v ? Boolean(v.hasSubtitles) : true
              return (
                <div className="list-item" key={`${itemLank || url}-${title}`}>
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                    <strong>{title}</strong>
                    {'duration' in v && v.duration ? (
                      <span className="badge">{String(v.duration)}</span>
                    ) : null}
                  </div>
                  {snippet ? (
                    <p className="muted" style={{ margin: 0 }}>
                      {snippet.slice(0, 180)}
                    </p>
                  ) : null}
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <JwOpenButtons url={url} lank={itemLank} language={language} compact />
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={Boolean(busy) || !itemLank || hasSub === false}
                      onClick={() => void loadTranscript(itemLank || url, title)}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <Captions size={14} /> Trascrivi
                      </span>
                    </button>
                  </div>
                  {hasSub === false && (
                    <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                      Sottotitoli non disponibili per questo video.
                    </p>
                  )}
                </div>
              )
            })}
            <ShowMoreButton
              remaining={pageOf<Array<{ title: string; url: string; lank?: string; snippet?: string; description?: string; duration?: string; hasSubtitles?: boolean }>[number]>(searchHits.length ? searchHits : latest, visibleVideos).remaining}
              label="Mostra altri video"
              onShowMore={() => setVisibleVideos((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </section>
      )}
        </>
      )}
          </div>
        </details>
      )}

      {phase === 'transcript' && allCues.length > 0 && (
        <section className="panel">
          <div className="section-head">
            <div>
              <h3>{videoTitle}</h3>
              <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                Trascrizione dai sottotitoli ufficiali jw.org

                {totalSec ? ` · durata ${formatClock(totalSec)}` : ''}
              </p>
            </div>
            <JwOpenButtons url={videoUrl} lank={lank} language={language} compact />
          </div>

          {editingTranscript ? (
            <textarea
              className="transcript-box"
              value={draftTranscript}
              onChange={(e) => setDraftTranscript(e.target.value)}
              rows={14}
              placeholder="Modifica la trascrizione…"
            />
          ) : showKaraoke ? (
            <TranscriptKaraoke
              cues={filtered.cues}
              progressiveUrl={progressiveUrl || undefined}
              startSec={range.startSec}
              endSec={range.endSec || totalSec}
              title={videoTitle}
              resumeKey={lank || activeSavedId || undefined}
              onMediaError={() => {
                if (lank) void refreshProgressiveUrl(lank, activeSavedId)
              }}
            />
          ) : (
            <textarea
              className="transcript-box"
              readOnly
              value={showTimed ? filtered.timedText : filtered.transcript}
              rows={14}
              placeholder="Nessun testo in questo intervallo…"
            />
          )}

          <AiSendNotice what="la trascrizione di questo video, quando tocchi «Crea guida di studio»," />
          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.75rem' }}>
            <button
              className="btn"
              type="button"
              disabled={Boolean(busy) || !filtered.transcript.trim()}
              onClick={() => void createGuide()}
            >
              <span className="row" style={{ gap: 6 }}>
                <NotebookPen size={16} />
                {busy === 'guide' ? 'Sto preparando la guida…' : 'Crea guida di studio'}
              </span>
            </button>
          </div>
          <details className="step-altro" style={{ marginTop: '0.5rem' }}>
            <summary>Altro: intervallo, vista, modifica e salvataggi</summary>
            <div className="step-altro-body">
          <div className="range-picker">
            <div className="field">
              <label htmlFor="from-min">Da (minuti o m:ss)</label>
              <input
                id="from-min"
                type="text"
                value={startMin}
                onChange={(e) => {
                  // Solo cifre, due punti e punto/virgola (es. 5, 5:30, 5.5)
                  const next = e.target.value.replace(/[^\d:.,]/g, '')
                  setStartMin(next)
                  setGuide(null)
                }}
                placeholder="0 oppure 2:30"
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
            </div>
            <div className="field">
              <label htmlFor="to-min">A (minuti o m:ss)</label>
              <input
                id="to-min"
                type="text"
                value={endMin}
                onChange={(e) => {
                  const next = e.target.value.replace(/[^\d:.,]/g, '')
                  setEndMin(next)
                  setGuide(null)
                }}
                placeholder={
                  totalSec
                    ? formatClock(totalSec).replace(/^0:/, '') || String(Math.ceil(totalSec / 60))
                    : 'es. 8:00'
                }
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
              />
            </div>
            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <span className="muted" style={{ visibility: 'hidden' }} aria-hidden="true">
                reset
              </span>
              <button className="btn discreto" type="button" onClick={resetFullRange}>
                Intero video
              </button>
            </div>
          </div>
          {range.notice && (
            <p className="muted" role="status" style={{ marginTop: '0.5rem' }}>
              {range.notice}
            </p>
          )}
          <p className="muted search-meta">
            Intervallo attivo: {rangeLabel}
            {filtered.cues.length
              ? ` · ${filtered.cues.length} segmenti`
              : ' · nessun testo in questo intervallo'}
            . Puoi scrivere i minuti (`5`) oppure `m:ss` (`5:30`).
          </p>

          <div className="chip-row">
            <button
              className={`chip${showKaraoke && !editingTranscript ? ' active' : ''}`}
              type="button"
              disabled={editingTranscript}
              onClick={() => setShowKaraoke(true)}
            >
              Voce + parole
            </button>
            <button
              className={`chip${!showKaraoke && !showTimed && !editingTranscript ? ' active' : ''}`}
              type="button"
              disabled={editingTranscript}
              onClick={() => {
                setShowKaraoke(false)
                setShowTimed(false)
              }}
            >
              Testo continuo
            </button>
            <button
              className={`chip${!showKaraoke && showTimed && !editingTranscript ? ' active' : ''}`}
              type="button"
              disabled={editingTranscript}
              onClick={() => {
                setShowKaraoke(false)
                setShowTimed(true)
              }}
            >
              Con tempi
            </button>
            <button
              className="chip"
              type="button"
              onClick={() => {
                setPhase('pick')
                setGuide(null)
                setAllCues([])
                setProgressiveUrl('')
                setEditingTranscript(false)
              }}
            >
              Cambia video
            </button>
          </div>

          <div
            className="row"
            style={{ justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: '0.35rem' }}
          >
            {!editingTranscript ? (
              <button
                type="button"
                className="btn secondary small"
                disabled={!filtered.transcript.trim()}
                onClick={startEditTranscript}
              >
                <Pencil size={14} /> Modifica trascrizione
              </button>
            ) : (
              <>
                <button type="button" className="btn small" onClick={saveTranscriptEdit}>
                  <Check size={14} /> Salva testo
                </button>
                <button
                  type="button"
                  className="btn secondary small"
                  onClick={cancelEditTranscript}
                >
                  <X size={14} /> Annulla
                </button>
              </>
            )}
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.75rem' }}>
            <button
              className="btn discreto"
              type="button"
              disabled={!filtered.transcript.trim()}
              onClick={saveCurrentTranscript}
            >
              <span className="row" style={{ gap: 6 }}>
                <Save size={16} />
                {activeSavedId ? 'Aggiorna trascrizione salvata' : 'Salva trascrizione qui'}
              </span>
            </button>
            <AltroMenu ariaLabel="Altro: altre azioni per la trascrizione">
              <button type="button" disabled={!filtered.transcript.trim()} onClick={() => saveToNotebook(false, true)}>
                Salva intervallo nel Quaderno · {rangeLabel}
              </button>
            <button
              type="button"
              onClick={() => {
                const saved = saveResource({
                  id: uid('res'),
                  title: `${videoTitle} (${rangeLabel})`,
                  url: videoUrl,
                  kind: 'video',
                  lank,
                  notes: `Video JW · intervallo ${rangeLabel}`,
                })
                setHint(
                  saved
                    ? `Video salvato in Da leggere: ${videoTitle} (${rangeLabel})`
                    : 'Questo video era già in Da leggere',
                )
              }}
            >
              <span className="row" style={{ gap: 6 }}>
                <BookmarkPlus size={16} /> Salva per dopo
              </span>
            </button>
            </AltroMenu>
          </div>
            </div>
          </details>
          {hint && (
            <p className="muted" style={{ margin: '0.65rem 0 0' }}>
              {hint}
            </p>
          )}
        </section>
      )}

      {phase === 'guide' && guide && (
        <section className="panel">
          <h3>{videoTitle.trim() || guide.title}</h3>
          <p className="muted" style={{ margin: '0.35rem 0 0.85rem' }}>
            Guida di studio · intervallo {rangeLabel}. Puoi modificare i campi prima di salvare.
          </p>

          {/* Campi conformi al Quaderno: testo intero visibile, tocco per modificare. */}
          <ExpandableField
            label="Riassunto"
            value={guide.summary}
            placeholder="Riassunto della guida…"
            onChange={(value) => setGuide({ ...guide, summary: value })}
            narrate
          />

          <div className="stack" style={{ gap: '0.85rem' }}>
            <h4 style={{ margin: '0.4rem 0 0' }}>Obiettivi</h4>
            {guide.objectives.map((o, idx) => (
              <ExpandableField
                key={`obj-${idx}`}
                label={`Obiettivo ${idx + 1}`}
                value={o}
                placeholder="Scrivi l’obiettivo…"
                onChange={(value) => {
                  const objectives = [...guide.objectives]
                  objectives[idx] = value
                  setGuide({ ...guide, objectives })
                }}
              />
            ))}
            <h4 style={{ margin: '0.4rem 0 0' }}>Riflessioni</h4>
            {guide.reflections.map((r, idx) => (
              <ExpandableField
                key={r.id}
                label={`Riflessione ${idx + 1} — domanda`}
                value={r.prompt}
                placeholder="Domanda di riflessione…"
                onChange={(value) =>
                  setGuide({
                    ...guide,
                    reflections: guide.reflections.map((x) =>
                      x.id === r.id ? { ...x, prompt: value } : x,
                    ),
                  })
                }
              />
            ))}
            <h4 style={{ margin: '0.4rem 0 0' }}>Domande</h4>
            {guide.questions.map((q, idx) => (
              <ExpandableField
                key={q.id}
                label={`Domanda ${idx + 1}`}
                value={q.question}
                placeholder="Scrivi la domanda…"
                onChange={(value) =>
                  setGuide({
                    ...guide,
                    questions: guide.questions.map((x) =>
                      x.id === q.id ? { ...x, question: value } : x,
                    ),
                  })
                }
              />
            ))}
            <h4 style={{ margin: '0.4rem 0 0' }}>Pratiche</h4>
            {guide.practices.map((p, idx) => (
              <ExpandableField
                key={p.id}
                label={`Pratica ${idx + 1}`}
                value={p.action}
                placeholder="Cosa vuoi provare…"
                onChange={(value) =>
                  setGuide({
                    ...guide,
                    practices: guide.practices.map((x) =>
                      x.id === p.id ? { ...x, action: value } : x,
                    ),
                  })
                }
              />
            ))}
          </div>

          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '1rem' }}>
            <button className="btn" type="button" onClick={() => saveToNotebook(false)}>
              <span className="row" style={{ gap: 6 }}>
                <NotebookPen size={16} /> Salva gli appunti nel Quaderno
              </span>
            </button>
          </div>
          <details className="step-altro" style={{ marginTop: '0.5rem' }}>
            <summary>Altro: salva e apri Sessione, o torna indietro</summary>
            <div className="step-altro-body">
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn discreto" type="button" onClick={() => saveToNotebook(true)}>
                  <span className="row" style={{ gap: 6 }}>
                    <PlayCircle size={16} /> Salva e apri Sessione
                  </span>
                </button>
                <button className="btn discreto" type="button" onClick={() => setPhase('transcript')}>
                  ← Indietro: trascrizione
                </button>
              </div>
            </div>
          </details>
        </section>
      )}
    </div>
  )
}
