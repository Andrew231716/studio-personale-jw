import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookMarked,
  FileText,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Timer,
  Trash2,
  WifiOff,
  NotebookPen,
  Download,
  ListTree,
  Subtitles,
  CloudUpload,
  CloudDownload,
  Cloud,
  X,
} from 'lucide-react'
import {
  ScriptureAssist,
  type ScriptureAssistHandle,
} from '../components/ScriptureAssist'
import { DiscourseLivePreview } from '../components/DiscourseLivePreview'
import { SectionProgress } from '../components/SectionProgress'
import { DiscourseTrialPanel } from '../components/DiscourseTrialPanel'
import { CopyTextButton } from '../components/CopyTextButton'
import { HowItWorks } from '../components/HowItWorks'
import {
  TOTAL_BIBLE_CHAPTERS,
  chaptersForBook,
  findScriptureRefsInText,
  downloadFullOfflineBible,
  downloadOfflineBiblePack,
  getCachedChapterCount,
  getCachedVerseCount,
  getOfflineBibleStats,
} from '../lib/bibleText'
import { polishDiscourseText, structureDiscourseWithAi } from '../lib/discourseAi'
import { askAi } from '../lib/ai'
import {
  downloadDiscoursePreachOutline,
  downloadDiscourseText,
  exportDiscourseEpub,
  exportDiscoursePdf,
} from '../lib/exportDiscourse'
import { createLivePolishController, type LivePolishController } from '../lib/discourseLivePolish'
import {
  alignPracticeTexts,
  missingWordsPreview,
} from '../lib/discoursePracticeAlign'
import {
  enqueueTranscription,
  listPendingTranscriptions,
  processTranscriptionQueue,
} from '../lib/discourseOfflineQueue'
import { detectSpokenSectionCue } from '../lib/jwSpeechLexicon'
import { reviseDiscourseForExport } from '../lib/exportRevise'
import { AiSendNotice, ExportAiConsent } from '../components/AiSendNotice'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus, ErrorRetry, SavedNote } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { shareOrDownloadFile } from '../lib/saveFile'
import {
  SECTION_KIND_LABEL,
  ensureSections,
  flattenSectionBodies,
  joinSections,
  sectionDurationSeconds,
  sectionIndexForElapsed,
} from '../lib/discourseStructure'
import {
  discourseDurationLabel,
  discourseDurationNoticeSeen,
  durationInputValues,
  durationPatchFromRecordings,
  formatDurationSeconds,
  isPresetDurationShape,
  manualDurationPatch,
  markDiscourseDurationNoticeSeen,
  migrateDiscourseDuration,
  sumRecordingSeconds,
} from '../lib/discourseDuration'
import {
  buildDiscourseTextCopy,
  buildFullTranscriptText,
  transcribedClips,
} from '../lib/discourseCopy'
import { createDiscourseCapture } from '../lib/discourseCapture'
import {
  countSectionRecordings,
  deleteDiscourseRecording,
  formatRecordingDuration,
  getDiscourseRecordingBlob,
  listDiscourseRecordings,
  mediaRecorderSupported,
  saveDiscourseRecording,
  sumSectionRecordingDurationMs,
  updateDiscourseRecording,
  type DiscourseRecordingMeta,
} from '../lib/discourseRecordings'
import {
  deleteICloudDiscourseRecording,
  downloadICloudDiscourseAudio,
  iCloudAudioAvailable,
  mergeLocalAndICloudRecordings,
  syncDiscourseRecordingsToICloud,
  uploadDiscourseRecordingToICloud,
} from '../lib/icloud'
import { transcribeDiscourseAudio, type TranscriptSegment } from '../lib/discourseTranscribe'
import { refineDiscourseSpeechText } from '../lib/discourseTextRefine'
import {
  appendDictatedChunk,
  speechDictationSupportNote,
  speechDictationSupported,
} from '../lib/speechDictation'
import { uid } from '../lib/id'
import {
  discourseModesFor,
  loadDiscourseModeFor,
  saveDiscourseModeFor,
  type DiscourseMode,
} from '../lib/discourseMode'
import {
  DISCOURSE_KIND_LABELS,
  discourseKindLabel,
  discourseKindOf,
  discourseSectionsIntroSeen,
  formatDiscourseDay,
  groupDiscoursesByDate,
  markDiscourseSectionsIntroSeen,
  parseTalkDate,
  sortDiscourses,
} from '../lib/discourseList'
import type {
  DiscourseKind,
  DiscourseNote,
  DiscourseSection,
  DiscourseSectionKind,
} from '../types'
import { useAppStore } from '../store/useAppStore'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { pageOf } from '../lib/listPage'

const LIST_PAGE_SIZE = 30

export function DiscorsoView() {
  const notes = useAppStore((s) => s.discourseNotes)
  const activeId = useAppStore((s) => s.activeDiscourseId)
  // Sezione mostrata nella lista: «I miei discorsi» o «Discorsi ascoltati».
  // All'apertura segue il discorso attivo (anche dalla ricerca globale).
  const [listKind, setListKind] = useState<DiscourseKind>(() => {
    const active = notes.find((n) => n.id === activeId)
    return active ? discourseKindOf(active) : 'mio'
  })
  // Modi uno alla volta, ricordati per sezione sul dispositivo:
  // miei Scrivi/Prova/Registra, ascoltati Appunti/Registra.
  const [mode, setModeState] = useState<DiscourseMode>(() =>
    loadDiscourseModeFor(listKind),
  )
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE)
  // Trascrizione pigra: chiusa non disegna testo e campi; una aperta alla volta.
  const [openTranscriptId, setOpenTranscriptId] = useState<string | null>(null)
  const [visibleRecordings, setVisibleRecordings] = useState<Record<string, number>>({})
  const [visibleMinistryNotes, setVisibleMinistryNotes] = useState(8)
  const [showSectionsIntro, setShowSectionsIntro] = useState(
    () => !discourseSectionsIntroSeen(),
  )
  const [blockViews, setBlockViews] = useState<Record<string, { tab?: number; compare?: number; collapsed?: boolean }>>(() => {
    try { return JSON.parse(localStorage.getItem('jw-discourse-block-views') || '{}') || {} }
    catch { return {} }
  })
  useEffect(() => {
    try { localStorage.setItem('jw-discourse-block-views', JSON.stringify(blockViews)) }
    catch { /* Il blocco resta utilizzabile quando lo spazio locale non è disponibile. */ }
  }, [blockViews])
  const [captureSeconds, setCaptureSeconds] = useState(0)
  const [capturePaused, setCapturePaused] = useState(false)
  const [micRetrySectionId, setMicRetrySectionId] = useState<string | null>(null)
  const [recordingsLoaded, setRecordingsLoaded] = useState(false)
  const [showDurationNotice, setShowDurationNotice] = useState(false)
  const [durationDraft, setDurationDraft] = useState({ minutes: '', seconds: '' })
  const language = useAppStore((s) => s.settings.language)
  const ministryNotes = useAppStore((s) => s.ministryNotes)
  const addNote = useAppStore((s) => s.addDiscourseNote)
  const updateNote = useAppStore((s) => s.updateDiscourseNote)
  const removeNote = useAppStore((s) => s.removeDiscourseNote)
  const setActive = useAppStore((s) => s.setActiveDiscourse)
  const addTopic = useAppStore((s) => s.addTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const setView = useAppStore((s) => s.setView)

  const note = useMemo(() => {
    const active = notes.find((n) => n.id === activeId)
    if (active && discourseKindOf(active) === listKind) return active
    // Sezione senza discorso attivo (o attivo nell'altra sezione):
    // si apre il più recente di questa sezione, se c'è.
    return sortDiscourses(notes.filter((n) => discourseKindOf(n) === listKind))[0] || null
  }, [notes, activeId, listKind])
  const noteKind: DiscourseKind = note ? discourseKindOf(note) : listKind
  const isAscoltato = noteKind === 'ascoltato'
  const modeOptions = discourseModesFor(noteKind)

  function setMode(next: DiscourseMode) {
    setModeState(next)
    saveDiscourseModeFor(listKind, next)
  }

  const [titleDraft, setTitleDraft] = useState('')
  const [sections, setSections] = useState<DiscourseSection[]>([])
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [saveHint, setSaveHint] = useState('')
  const [livePolishOn, setLivePolishOn] = useState(() => {
    try { return localStorage.getItem('jw-discourse-live-polish') === '1' }
    catch { return false }
  })
  useEffect(() => {
    try { localStorage.setItem('jw-discourse-live-polish', livePolishOn ? '1' : '0') }
    catch { /* ignore */ }
  }, [livePolishOn])
  const [livePolishBusy, setLivePolishBusy] = useState(false)
  const [practiceDiff, setPracticeDiff] = useState<{
    sectionId: string
    summary: string
    missing: string[]
    items: ReturnType<typeof alignPracticeTexts>['items']
  } | null>(null)
  const [queueCount, setQueueCount] = useState(0)
  const [listening, setListening] = useState(false)
  const livePolishRef = useRef<LivePolishController | null>(null)
  useEffect(() => {
    if (!listening) return
    // Il tempo mostrato viene dall'orologio della registrazione:
    // in pausa resta fermo, come la durata che verrà salvata.
    const tick = () =>
      setCaptureSeconds(Math.floor(capture.current.elapsedMs() / 1000))
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [listening, capturePaused])
  const [captureSectionId, setCaptureSectionId] = useState<string | null>(null)
  const [captureSaving, setCaptureSaving] = useState(false)
  const [partial, setPartial] = useState('')
  const [micError, setMicError] = useState('')
  const [micLevel, setMicLevel] = useState(0)
  const [polishBusy, setPolishBusy] = useState(false)
  const [polishHint, setPolishHint] = useState('')
  // Struttura proposta dall'AI in attesa: sostituisce i blocchi solo
  // se Andrea tocca «Sostituisci i blocchi». Con «Annulla» resta tutto.
  const [pendingStructure, setPendingStructure] = useState<{
    noteId: string
    sections: DiscourseSection[]
    source: string
    inWords: number
    outWords: number
  } | null>(null)
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [practiceOn, setPracticeOn] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [packBusy, setPackBusy] = useState(false)
  const [packMsg, setPackMsg] = useState('')
  const [fullBusy, setFullBusy] = useState(false)
  const [offlineChapters, setOfflineChapters] = useState(0)
  const fullAbortRef = useRef<AbortController | null>(null)
  const [exportBusy, setExportBusy] = useState<string | null>(null)
  const [exportAiConsent, setExportAiConsent] = useState(false)
  const [recordings, setRecordings] = useState<DiscourseRecordingMeta[]>([])
  const [playUrl, setPlayUrl] = useState<string | null>(null)
  const [playId, setPlayId] = useState<string | null>(null)
  const [recHint, setRecHint] = useState('')
  const [structureBusy, setStructureBusy] = useState(false)
  const [transcribeBusyId, setTranscribeBusyId] = useState<string | null>(null)
  const [transcriptLanguage, setTranscriptLanguage] = useState('auto')
  const [importing, setImporting] = useState(false)
  const [audioAnalysis, setAudioAnalysis] = useState<{ id: string; answer: string } | null>(null)
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [failedAction, setFailedAction] = useState<{ message: string; retry: () => void } | null>(null)
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: sezione giusta, elenco aperto fino a quel discorso.
  useEffect(() => {
    if (searchLanding?.kind !== 'discorso') return
    const target = useAppStore.getState().discourseNotes.find((n) => n.id === searchLanding.id)
    if (!target) return
    setSearch('')
    setVisibleCount(10000)
    setListKind(discourseKindOf(target))
    setActive(target.id)
  }, [searchLanding, setActive])
  const [playbackRate, setPlaybackRate] = useState(1)
  const [timingAdvice, setTimingAdvice] = useState<{ sectionId: string; text: string } | null>(null)
  const playerRef = useRef<HTMLVideoElement | null>(null)
  const requestedPlaybackTime = useRef(0)

  const capture = useRef(createDiscourseCapture(language === 'E' ? 'en-US' : 'it-IT'))
  const editorRefs = useRef<Record<string, HTMLTextAreaElement | null>>({})
  const scriptureAssistRef = useRef<ScriptureAssistHandle | null>(null)
  const practiceStarted = useRef<number | null>(null)
  const sectionsRef = useRef(sections)
  const activeSectionIdRef = useRef(activeSectionId)
  const visibleNoteId = useRef(note?.id)
  visibleNoteId.current = note?.id
  const playUrlRef = useRef<string | null>(null)
  sectionsRef.current = sections
  activeSectionIdRef.current = activeSectionId

  const micOk = speechDictationSupported()
  const canRecord = mediaRecorderSupported()
  const supportNote = speechDictationSupportNote()
  const captureOk = canRecord

  const bodyJoined = useMemo(
    () =>
      sections
        .map((s) => s.body)
        .filter(Boolean)
        .join('\n\n'),
    [sections],
  )

  /** Testo per popup/evidenziazioni, inclusa la dettatura in corso. */
  const scriptureLiveText = useMemo(() => {
    if (!listening || !captureSectionId || !partial.trim()) return bodyJoined
    return sections
      .map((s) => {
        if (s.id !== captureSectionId) return s.body
        const base = s.body.trimEnd()
        return base ? `${base} ${partial.trim()}` : partial.trim()
      })
      .filter(Boolean)
      .join('\n\n')
  }, [bodyJoined, sections, listening, captureSectionId, partial])

  const counts = useMemo(
    () => ({
      mio: notes.filter((n) => discourseKindOf(n) === 'mio').length,
      ascoltato: notes.filter((n) => discourseKindOf(n) === 'ascoltato').length,
    }),
    [notes],
  )
  const searching = search.trim().length > 0
  // La ricerca cerca in entrambe le sezioni; ogni risultato dice la sua.
  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    return sortDiscourses(
      notes.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          (n.speaker || '').toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          (n.sections || []).some((section) => section.body.toLowerCase().includes(q)),
      ),
    )
  }, [notes, search])
  const dateGroups = useMemo(
    () =>
      groupDiscoursesByDate(notes.filter((n) => discourseKindOf(n) === listKind)),
    [notes, listKind],
  )
  const listTotal = searching
    ? searchResults.length
    : dateGroups.reduce((sum, group) => sum + group.notes.length, 0)

  const practiceIndex = practiceOn
    ? sectionIndexForElapsed(sections, elapsed)
    : -1

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  useEffect(() => {
    void getOfflineBibleStats(language).then((s) => setOfflineChapters(s.chaptersIndexed))
  }, [language, packMsg])

  // Apertura da fuori (ricerca globale, Ministero): la lista segue la
  // sezione del discorso attivo e lo rende visibile anche oltre i primi 30.
  useEffect(() => {
    const active = notes.find((n) => n.id === activeId)
    if (!active) return
    const kind = discourseKindOf(active)
    if (kind !== listKind) setListKind(kind)
    const index = sortDiscourses(notes.filter((n) => discourseKindOf(n) === kind))
      .findIndex((n) => n.id === active.id)
    if (index >= 0) {
      setVisibleCount((count) => Math.max(count, index + 1))
    }
    // Solo quando cambia il discorso attivo: non a ogni modifica dei dati.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  // Cambiando sezione si riprende il modo ricordato per quella sezione.
  useEffect(() => {
    setModeState(loadDiscourseModeFor(listKind))
    if (listKind === 'ascoltato') setPracticeOn(false)
  }, [listKind])

  // Migrazione una tantum dei vecchi 8 minuti preimpostati: solo il
  // blocco unico libero a 8 minuti senza registrazioni e senza prove
  // perde l'obiettivo inventato; scelte diverse restano. Si salva
  // senza toccare updatedAt: è una migrazione, non una modifica.
  const migrationCheckedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    const candidates = notes.filter(
      (item) => !item.durationMigrated && !migrationCheckedRef.current.has(item.id),
    )
    if (!candidates.length) return
    candidates.forEach((item) => migrationCheckedRef.current.add(item.id))
    void (async () => {
      const migrated = new Map<string, DiscourseNote>()
      const snapshots = new Map<string, DiscourseNote>()
      for (const candidate of candidates) {
        const current = useAppStore
          .getState()
          .discourseNotes.find((item) => item.id === candidate.id)
        if (!current || current.durationMigrated) continue
        let hasRecordings = false
        if (isPresetDurationShape(current)) {
          // Senza accesso alle registrazioni non si decide alla cieca:
          // la migrazione di questo discorso aspetta la prossima apertura.
          if (typeof indexedDB === 'undefined') {
            migrationCheckedRef.current.delete(current.id)
            continue
          }
          const local = await listDiscourseRecordings(current.id)
          hasRecordings =
            (await mergeLocalAndICloudRecordings(current.id, local)).length > 0
        }
        const hasTrials = useAppStore
          .getState()
          .discourseTrials.some((trial) => trial.discourseId === current.id)
        const result = migrateDiscourseDuration(current, { hasRecordings, hasTrials })
        if (result.changed) {
          migrated.set(current.id, result.note)
          snapshots.set(current.id, current)
        }
      }
      if (!migrated.size) return
      let appliedCleared = 0
      useAppStore.setState((state) => ({
        discourseNotes: state.discourseNotes.map((item) => {
          const next = migrated.get(item.id)
          if (!next || item.durationMigrated) return item
          // Se nel frattempo Andrea ha modificato il discorso, non
          // sovrascrivere: la migrazione si rivaluta alla prossima apertura.
          if (item.updatedAt !== snapshots.get(item.id)?.updatedAt) {
            migrationCheckedRef.current.delete(item.id)
            return item
          }
          if (next.sections !== item.sections) appliedCleared++
          return next
        }),
      }))
      const activeMigrated = visibleNoteId.current
        ? migrated.get(visibleNoteId.current)
        : undefined
      const activeApplied =
        activeMigrated &&
        useAppStore
          .getState()
          .discourseNotes.find((item) => item.id === activeMigrated.id) ===
          activeMigrated
      if (activeApplied && activeMigrated.sections) {
        sectionsRef.current = activeMigrated.sections
        setSections(activeMigrated.sections)
      }
      if (appliedCleared > 0 && !discourseDurationNoticeSeen()) {
        setShowDurationNotice(true)
      }
    })()
  }, [notes])

  // Caselle minuti/secondi della durata: seguono il discorso aperto e
  // gli aggiornamenti dalla registrazione, senza disturbare la scrittura.
  const durationDraftRef = useRef({ minutes: '', seconds: '' })
  const durationDraftNoteRef = useRef<string | null>(null)
  const durationSavedRef = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!note) return
    if (
      durationDraftNoteRef.current !== note.id ||
      durationSavedRef.current !== note.durationSeconds
    ) {
      durationDraftNoteRef.current = note.id
      durationSavedRef.current = note.durationSeconds
      durationDraftRef.current = durationInputValues(note)
      setDurationDraft(durationDraftRef.current)
    }
  }, [note])

  useEffect(() => {
    if (!note) {
      setTitleDraft('')
      setSections([])
      setActiveSectionId(null)
      return
    }
    setTitleDraft(note.title)
    const secs = ensureSections(note)
    setSections(secs)
    setActiveSectionId(secs[0]?.id || null)
  }, [note?.id])

  useEffect(() => {
    return () => {
      capture.current.stop()
      if (playUrlRef.current) URL.revokeObjectURL(playUrlRef.current)
    }
  }, [])

  useEffect(() => {
    if (!note?.id) {
      setRecordings([])
      return
    }
    let active = true
    setRecordings([])
    setRecordingsLoaded(false)
    if (playUrlRef.current) URL.revokeObjectURL(playUrlRef.current)
    playUrlRef.current = null
    setPlayId(null)
    setPlayUrl(null)
    void listDiscourseRecordings(note.id).then(async (items) => {
      const merged = await mergeLocalAndICloudRecordings(note.id, items)
      if (!active) return
      setRecordings(merged)
      setRecordingsLoaded(true)
      // Se la durata viene dalle registrazioni, resta allineata alla
      // loro somma (es. clip eliminata su un altro dispositivo).
      const current = useAppStore
        .getState()
        .discourseNotes.find((item) => item.id === note.id)
      if (current?.durationSource === 'registrazione') {
        syncDiscourseDuration(note.id, merged)
      }
      const sectionIds = new Set(
        merged.map((item) => item.sectionId).filter((id): id is string => Boolean(id)),
      )
      for (const sectionId of sectionIds) {
        syncSectionRecordedSum(note.id, sectionId, merged)
      }
    })
    return () => { active = false }
  }, [note?.id])

  useEffect(() => {
    if (!practiceOn) return
    if (practiceStarted.current == null) {
      practiceStarted.current = Date.now() - elapsed * 1000
    }
    const id = window.setInterval(() => {
      if (practiceStarted.current == null) return
      setElapsed(Math.floor((Date.now() - practiceStarted.current) / 1000))
    }, 250)
    return () => window.clearInterval(id)
  }, [practiceOn])

  function persistSections(next: DiscourseSection[]) {
    if (!note) return
    sectionsRef.current = next
    setSections(next)
    updateNote(note.id, { sections: next, body: joinSections(next) })
  }

  function patchSavedSection(noteId: string, id: string, patch: Partial<DiscourseSection>) {
    const latest = visibleNoteId.current === noteId
      ? sectionsRef.current
      : useAppStore.getState().discourseNotes.find((item) => item.id === noteId)?.sections
    if (!latest?.some((section) => section.id === id)) return
    const next = latest.map((section) => {
      if (section.id !== id) return section
      const merged = { ...section, ...patch }
      if ('recordedDurationMs' in patch && patch.recordedDurationMs == null) {
        delete merged.recordedDurationMs
      }
      if ('minutes' in patch && patch.minutes == null) {
        delete merged.minutes
      }
      return merged
    })
    if (visibleNoteId.current === noteId) {
      sectionsRef.current = next
      setSections(next)
    }
    updateNote(noteId, { sections: next, body: joinSections(next) })
  }

  /** Aggiorna solo la somma tempi prova; lascia intatto Obiettivo (min). */
  function syncSectionRecordedSum(
    noteId: string,
    sectionId: string,
    items: DiscourseRecordingMeta[],
  ) {
    const total = sumSectionRecordingDurationMs(items, sectionId)
    patchSavedSection(noteId, sectionId, {
      recordedDurationMs: total > 0 ? total : undefined,
    })
  }

  function patchSection(id: string, patch: Partial<DiscourseSection>) {
    if (note) patchSavedSection(note.id, id, patch)
  }

  /**
   * Allinea la durata del discorso alla somma di tutte le sue
   * registrazioni, solo se non è impostata a mano. Con zero clip e
   * fonte «registrazione» torna «non impostata».
   */
  function syncDiscourseDuration(noteId: string, items: DiscourseRecordingMeta[]) {
    const current = useAppStore
      .getState()
      .discourseNotes.find((item) => item.id === noteId)
    if (!current) return
    const patch = durationPatchFromRecordings(
      current,
      items.filter((item) => item.discourseId === noteId),
    )
    if (patch) updateNote(noteId, patch)
  }

  /** Durata scritta a mano: si salva da sola mentre Andrea scrive. */
  function changeDuration(part: 'minutes' | 'seconds', value: string) {
    const clean = value.replace(/\D/g, '').slice(0, part === 'seconds' ? 2 : 3)
    // Ref sempre aggiornata: minuti e secondi modificati in rapida
    // successione non devono sovrascriversi a vicenda.
    const next = { ...durationDraftRef.current, [part]: clean }
    durationDraftRef.current = next
    setDurationDraft(next)
    if (!note) return
    const patch = manualDurationPatch(next.minutes, next.seconds)
    durationSavedRef.current = patch.durationSeconds
    updateNote(note.id, patch)
  }

  function normalizeDurationDraft() {
    const current = useAppStore
      .getState()
      .discourseNotes.find((item) => item.id === note?.id)
    if (current) {
      durationDraftRef.current = durationInputValues(current)
      setDurationDraft(durationDraftRef.current)
    }
  }

  async function runPolish(sectionId?: string) {
    if (!note || polishBusy) return
    const noteId = note.id
    const latest = new Map<string, DiscourseRecordingMeta>()
    for (const recording of recordings) {
      if (recording.sectionId && !latest.has(recording.sectionId)) {
        latest.set(recording.sectionId, recording)
      }
    }
    const candidates = sections.filter((section) => (!sectionId || section.id === sectionId)
      && (section.body.trim() || latest.has(section.id)))
    if (!candidates.length) {
      setPolishHint('Scrivi o registra almeno un blocco.')
      return
    }
    setPolishBusy(true)
    setPolishHint('')
    setFailedAction(null)
    let failed = 0
    try {
      for (let i = 0; i < candidates.length; i++) {
        const section = candidates[i]
        const recording = latest.get(section.id)
        let done = false
        for (let attempt = 0; attempt < 3 && !done; attempt++) {
          try {
            if (i > 0 || attempt > 0) {
              await new Promise((r) => window.setTimeout(r, attempt === 0 ? 900 : 4000 * attempt))
            }
            setPolishHint(
              `Sistemo blocco ${i + 1}/${candidates.length}${attempt ? ` · tentativo ${attempt + 1}` : ''}…`,
            )
            const input = recording
              ? recording.transcript || await readRecordingTranscript(recording.id)
              : section.body
            const result = await polishDiscourseText(input, { forceLocal: !online })
            patchSavedSection(noteId, section.id, {
              revision: { ...result, recordingId: recording?.id },
            })
            done = true
          } catch (e) {
            const msg = e instanceof Error ? e.message : ''
            const quota = /limite|429|quota|riprova/i.test(msg)
            if (!quota || attempt === 2) {
              failed++
              done = true
            }
          }
        }
      }
      if (failed) {
        setPolishHint('')
        setFailedAction({
          message: `${failed} ${failed === 1 ? 'blocco non è stato sistemato' : 'blocchi non sono stati sistemati'}. Il testo originale resta come hai scritto. Riprova tra poco.`,
          retry: () => void runPolish(sectionId),
        })
      } else {
        setPolishHint('Revisioni pronte nei riquadri dei blocchi.')
      }
    } finally {
      setPolishBusy(false)
    }
  }

  function appendDictation(noteId: string, sid: string, chunk: string) {
    const current = sectionsRef.current.find((section) => section.id === sid)?.body || ''
    if (visibleNoteId.current !== noteId) return
    const cue = detectSpokenSectionCue(chunk)
    if (cue) {
      const section = sectionsRef.current.find((item) => item.id === sid)
      if (section && section.kind === 'libera') {
        patchSavedSection(noteId, sid, {
          kind: cue,
          title: section.title.trim() || SECTION_KIND_LABEL[cue],
        })
        setRecHint(`Rilevato passaggio: ${SECTION_KIND_LABEL[cue]}`)
      }
    }
    const next = appendDictatedChunk(current, chunk)
    if (next === current) return
    patchSavedSection(noteId, sid, { body: next })
    livePolishRef.current?.notify(next)
    requestAnimationFrame(() => {
      const ta = editorRefs.current[sid]
      if (ta) {
        ta.scrollTop = ta.scrollHeight
      }
    })
  }

  function ensureLivePolish(noteId: string, sectionId: string) {
    livePolishRef.current?.cancel()
    livePolishRef.current = createLivePolishController({
      enabled: () => livePolishOn,
      online: () => online,
      onBusy: setLivePolishBusy,
      onHint: setRecHint,
      onResult: (text) => {
        if (visibleNoteId.current !== noteId) return
        patchSavedSection(noteId, sectionId, { body: text })
      },
    })
  }

  function toggleMic(sectionId: string) {
    setMicError('')
    setRecHint('')
    setMicRetrySectionId(sectionId)
    if (listening) {
      setCaptureSaving(true)
      setCapturePaused(false)
      capture.current.stop()
      setListening(false)
      setPartial('')
      setMicLevel(0)
      return
    }
    if (!note) {
      setMicError('Crea o apri un discorso prima di dettare.')
      return
    }
    if (!captureOk) {
      setMicError(
        supportNote ||
          'Microfono non disponibile. Serve un browser con registrazione audio (Chrome/Safari/Edge).',
      )
      return
    }
    const section = sectionsRef.current.find((item) => item.id === sectionId)
    if (!section || captureSaving) return
    const noteId = note.id
    // Discorso ascoltato: solo audio e trascrizione, niente dettatura
    // negli appunti.
    const dictate = discourseKindOf(note) === 'mio'
    setCapturePaused(false)
    setCaptureSeconds(0)
    setCaptureSectionId(section.id)
    setActiveSectionId(section.id)
    if (dictate) ensureLivePolish(noteId, sectionId)
    capture.current = createDiscourseCapture(language === 'E' ? 'en-US' : 'it-IT', {
      dictate,
    })
    void capture.current.start({
      discourseId: noteId,
      sectionId,
      title: section.title.trim() || titleDraft.trim() || undefined,
    }, {
      onPartial: (t) => { if (dictate) setPartial(t) },
      onFinal: (t) => {
        if (dictate) appendDictation(noteId, sectionId, t)
        setPartial('')
      },
      onLevel: setMicLevel,
      onError: (msg) => {
        // Microfono negato o non disponibile: istruzioni semplici e
        // pulsante Riprova, nessuna sessione appesa.
        setMicError(msg)
        setListening(false)
        setCapturePaused(false)
        setCaptureSaving(false)
        setCaptureSectionId(null)
        setPartial('')
        setMicLevel(0)
      },
      onCancelled: () => {
        livePolishRef.current?.cancel()
        setCaptureSaving(false)
        setCaptureSectionId(null)
        setListening(false)
        setCapturePaused(false)
        setPartial('')
        setMicLevel(0)
        setRecHint(
          'Registrazione annullata: nessuna registrazione salvata, durata del discorso invariata.',
        )
      },
      onWarning: (msg) => setRecHint(msg),
      onEnd: () => {
        void (async () => {
          if (!dictate) {
            // Ascoltato: gli appunti restano come li hai scritti tu.
            setCaptureSaving(false)
            setCaptureSectionId(null)
            setListening(false)
            setCapturePaused(false)
            setPartial('')
            setMicLevel(0)
            return
          }
          const current = sectionsRef.current.find((item) => item.id === sectionId)?.body || ''
          let refined = refineDiscourseSpeechText(current)
          if (livePolishOn && online && refined.trim()) {
            setRecHint('Rifinisco punteggiatura e grammatica con AI…')
            try {
              const polished = await polishDiscourseText(refined)
              refined = polished.text || refined
            } catch {
              /* locale già applicato */
            }
          } else {
            await livePolishRef.current?.flush()
          }
          if (refined && visibleNoteId.current === noteId) {
            patchSavedSection(noteId, sectionId, { body: refined })
          }
          livePolishRef.current?.cancel()
          setCaptureSaving(false)
          setCaptureSectionId(null)
          setListening(false)
          setCapturePaused(false)
          setPartial('')
          setMicLevel(0)
          setRecHint(
            'Dettatura terminata: testo raffinato (tono/punteggiatura, termini JW, scritture).',
          )
        })()
      },
      onRecordingSaved: (meta) => {
        if (visibleNoteId.current !== noteId) return
        setRecordings((prev) => {
          const next = [meta, ...prev.filter((r) => r.id !== meta.id)]
          syncSectionRecordedSum(noteId, sectionId, next)
          syncDiscourseDuration(noteId, next)
          const totalSeconds = sumRecordingSeconds(next)
          const current = useAppStore
            .getState()
            .discourseNotes.find((item) => item.id === noteId)
          setRecHint(
            current?.durationSource === 'manuale' && current.durationSeconds
              ? `Registrazione salvata. Registrato ${formatDurationSeconds(totalSeconds)} · Durata impostata ${formatDurationSeconds(current.durationSeconds)}: non l’ho cambiata.`
              : `Registrazione salvata. Durata dalla registrazione: ${formatDurationSeconds(totalSeconds)}.${
                  !online
                    ? ' Trascrizione in coda.'
                    : dictate
                      ? ''
                      : ' Tocca «Trascrivi» per leggerla.'
                }`,
          )
          return next
        })
        if (!online) {
          enqueueTranscription(meta.id, noteId, 'In attesa di rete')
          setQueueCount(listPendingTranscriptions().length)
        }
      },
      onRecordingError: (msg) => setRecHint(msg),
    })
    setListening(true)
    if (!online) {
      setRecHint(
        'Senza rete: registro l’audio sul telefono. Il testo automatico e la trascrizione riprendono quando torna la rete.',
      )
    }
  }

  function toggleCapturePause() {
    if (capturePaused) {
      if (capture.current.resume()) {
        setCapturePaused(false)
        setRecHint('Registrazione ripresa.')
      }
    } else if (capture.current.pause()) {
      setCapturePaused(true)
      setPartial('')
      setMicLevel(0)
      setRecHint('Registrazione in pausa: il tempo in pausa non conta nella durata.')
    }
  }

  async function cancelCapture() {
    if (!listening) return
    // In pausa mentre Andrea decide: il tempo della conferma non conta.
    const wasPaused = capturePaused
    if (!wasPaused && capture.current.pause()) setCapturePaused(true)
    const ok = await confirmInApp({
      title: 'Annullare la registrazione?',
      message: isAscoltato
        ? 'La registrazione in corso non verrà salvata e la durata del discorso resta com’è.'
        : 'La registrazione in corso non verrà salvata e la durata del discorso resta com’è. Il testo già dettato nel blocco resta.',
      confirmLabel: 'Annulla registrazione',
      cancelLabel: 'Continua a registrare',
      danger: true,
    })
    if (!ok) {
      if (!wasPaused && capture.current.resume()) setCapturePaused(false)
      return
    }
    capture.current.cancel()
  }

  async function playRecording(id: string, start?: number) {
    if (playId === id && start != null && playerRef.current) {
      playerRef.current.currentTime = start
      void playerRef.current.play().catch(() => {})
      return
    }
    const noteId = visibleNoteId.current
    if (playUrlRef.current) {
      URL.revokeObjectURL(playUrlRef.current)
      playUrlRef.current = null
    }
    if (playId === id) {
      setPlayId(null)
      setPlayUrl(null)
      return
    }
    const blob = await getDiscourseRecordingBlob(id)
    if (visibleNoteId.current !== noteId) return
    if (!blob) {
      setRecHint('Registrazione non trovata su questo dispositivo.')
      return
    }
    const url = URL.createObjectURL(blob)
    requestedPlaybackTime.current = start ?? 0
    playUrlRef.current = url
    setPlayUrl(url)
    setPlayId(id)
  }

  async function removeRecording(id: string) {
    const recording = recordings.find((item) => item.id === id)
    if (recording?.iCloudRecordName && iCloudAudioAvailable()) {
      const alsoCloud = await confirmInApp({
        title: 'Eliminare anche la copia su iCloud?',
        message: 'Se tocchi «Solo questo dispositivo», la copia su iCloud resta e potrai ritrovarla.',
        confirmLabel: 'Elimina anche da iCloud',
        cancelLabel: 'Solo questo dispositivo',
        danger: true,
      })
      if (alsoCloud) {
        try {
          await deleteICloudDiscourseRecording(recording.iCloudRecordName)
        } catch (e) {
          setRecHint(toSimpleError(e, 'Eliminazione da iCloud non riuscita. Riprova tra poco.'))
        }
      }
    }
    const discourseId = recording?.discourseId
    const durationWasFromRecordings =
      discourseId != null &&
      useAppStore.getState().discourseNotes.find((item) => item.id === discourseId)
        ?.durationSource === 'registrazione'
    await deleteDiscourseRecording(id)
    setRecordings((prev) => {
      const next = prev.filter((r) => r.id !== id)
      if (recording?.sectionId && recording.discourseId) {
        syncSectionRecordedSum(recording.discourseId, recording.sectionId, next)
      }
      if (discourseId) {
        // Ricalcola solo se la durata viene dalle registrazioni;
        // senza clip torna «non impostata». A mano non si tocca.
        syncDiscourseDuration(discourseId, next)
        if (durationWasFromRecordings) {
          setRecHint(
            next.length
              ? `Registrazione eliminata. Durata dalla registrazione: ${formatDurationSeconds(sumRecordingSeconds(next))}.`
              : 'Registrazione eliminata. Senza registrazioni, la durata torna non impostata.',
          )
        }
      }
      return next
    })
    if (playId === id) {
      if (playUrlRef.current) URL.revokeObjectURL(playUrlRef.current)
      playUrlRef.current = null
      setPlayId(null)
      setPlayUrl(null)
    }
  }

  async function downloadRecording(id: string) {
    const blob = await getDiscourseRecordingBlob(id)
    if (!blob) {
      setRecHint('Registrazione non trovata su questo dispositivo.')
      return
    }
    const meta = recordings.find((r) => r.id === id)
    const mime = meta?.mimeType || blob.type
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
    const name = meta?.title?.replace(/[\\/:*?"<>|]/g, '-').trim() || `discorso-${(meta?.createdAt || id).slice(0, 19).replace(/[:T]/g, '-')}`
    try {
      const result = await shareOrDownloadFile(blob, meta?.fileName || `${name}.${ext}`, meta?.title || 'Registrazione')
      setRecHint(result.message)
    } catch {
      setRecHint('Salvataggio della registrazione non riuscito. Tocca di nuovo per riprovare.')
    }
  }

  function addSection(kind: DiscourseSectionKind = 'libera') {
    const next: DiscourseSection = {
      id: uid('dsec'),
      kind: 'libera',
      title: kind === 'libera' ? '' : SECTION_KIND_LABEL[kind],
      body: '',
      // Nessun obiettivo preimpostato per il nuovo blocco.
    }
    persistSections([...sections, next])
    setActiveSectionId(next.id)
  }

  async function runStructureAnalyze() {
    const startingSections = sectionsRef.current
    const full =
      flattenSectionBodies(startingSections) || joinSections(startingSections)
    if (!full.trim()) {
      setPolishHint('Scrivi o detta qualcosa prima di analizzare la struttura.')
      return
    }
    if (structureBusy) return
    setStructureBusy(true)
    setFailedAction(null)
    setPolishHint(
      `Analizzo tutto il testo (${full.trim().split(/\s+/).length} parole) in introduzione, punti e conclusione…`,
    )
    try {
      const { sections: next, source } = await structureDiscourseWithAi(full, {
        forceLocal: !online,
      })
      if (visibleNoteId.current !== note?.id || sectionsRef.current !== startingSections) {
        setPolishHint('Il discorso è cambiato. Avvia di nuovo l’analisi.')
        return
      }
      const outWords = flattenSectionBodies(next).split(/\s+/).filter(Boolean).length
      const inWords = full.trim().split(/\s+/).filter(Boolean).length
      // Anteprima prima di sostituire: i blocchi attuali restano
      // finché Andrea non tocca «Sostituisci i blocchi».
      setPendingStructure({
        noteId: note.id,
        sections: next,
        source,
        inWords,
        outWords,
      })
      setPolishHint(
        `Struttura proposta pronta (${outWords}/${inWords} parole conservate): guardala qui sotto e scegli se sostituire i blocchi.`,
      )
      requestAnimationFrame(() => {
        document
          .getElementById('discourse-structure-preview')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    } catch (e) {
      setPolishHint('')
      setFailedAction({
        message: toSimpleError(e, 'Analisi della struttura non riuscita. Il testo resta come hai scritto.'),
        retry: () => void runStructureAnalyze(),
      })
    } finally {
      setStructureBusy(false)
    }
  }

  function saveRevision(sectionId: string) {
    const section = sectionsRef.current.find((item) => item.id === sectionId)
    const text = section?.revision?.text?.trim()
    if (!section || !text) {
      setPolishHint('Nessuna revisione da salvare in questo blocco.')
      return
    }
    patchSection(sectionId, {
      body: text,
      revision: { ...section.revision!, text },
    })
    setSaveHint('Revisione salvata nel testo originale del blocco.')
    window.setTimeout(() => setSaveHint(''), 2500)
  }

  async function readRecordingTranscript(id: string) {
    const blob = await getDiscourseRecordingBlob(id)
    if (!blob) throw new Error('Registrazione non trovata su questo dispositivo.')
    const recording = recordings.find((item) => item.id === id)
    const saveProgress = async (progress: NonNullable<DiscourseRecordingMeta['progress']>) => {
      const saved = await updateDiscourseRecording(id, { progress })
      if (!saved) throw new Error('La registrazione è stata rimossa.')
      setRecordings((items) => items.map((item) => item.id === id ? saved : item))
    }
    const selectedLanguage = recording?.progress?.language || transcriptLanguage
    const { text, segments } = await transcribeDiscourseAudio(blob, {
      language: selectedLanguage,
      resume: recording?.progress,
      saveProgress,
      durationMs: recording?.durationMs,
      forceDecode: Boolean(recording?.fileName),
      onProgress: (part, total, info) =>
        setRecHint(
          info
            ? `Trascrivo ${info.doneMin}/${info.totalMin} min (pezzo ${part}/${total})…`
            : `Trascrivo parte ${part} di ${total}…`,
        ),
      onWait: (seconds) =>
        setRecHint(`Limite AI: attendo ${seconds}s poi riprendo (progresso salvato)…`),
    })
    const saved = await updateDiscourseRecording(id, {
      transcript: text, segments, summary: undefined, translation: undefined, progress: undefined,
    })
    if (saved) setRecordings((current) => current.map((item) => item.id === id ? saved : item))
    return text
  }

  async function importRecording(file: File, sectionId: string) {
    if (!note || importing) return
    const noteId = note.id
    setImporting(true)
    try {
      const durationMs = await readMediaDurationMs(file)
      const saved = await saveDiscourseRecording({
        discourseId: noteId, sectionId, blob: file, fileName: file.name,
        title: file.name.replace(/\.[^.]+$/, ''),
        durationMs,
      })
      if (visibleNoteId.current === noteId) {
        setRecordings((items) => {
          const next = [saved, ...items]
          syncSectionRecordedSum(noteId, sectionId, next)
          // Un file audio importato conta come una registrazione.
          syncDiscourseDuration(noteId, next)
          return next
        })
        const current = useAppStore
          .getState()
          .discourseNotes.find((item) => item.id === noteId)
        setRecHint(
          !saved.durationMs
            ? 'File importato, ma non sono riuscito a leggerne la durata. Premi «Trascrivi» per elaborarlo.'
            : current?.durationSource === 'manuale' && current.durationSeconds
              ? 'File importato. La durata impostata a mano resta com’è. Premi «Trascrivi» per elaborarlo.'
              : 'File importato e contato nella durata del discorso. Premi «Trascrivi» per elaborarlo.',
        )
      }
    } catch {
      setRecHint('Impossibile salvare il file su questo dispositivo.')
    } finally {
      setImporting(false)
    }
  }

  function readMediaDurationMs(file: File): Promise<number | undefined> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file)
      const el = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio')
      el.preload = 'metadata'
      el.onloadedmetadata = () => {
        const ms = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : undefined
        URL.revokeObjectURL(url)
        resolve(ms && ms > 0 ? ms : undefined)
      }
      el.onerror = () => {
        URL.revokeObjectURL(url)
        resolve(undefined)
      }
      el.src = url
    })
  }

  async function exportTranscript(recording: DiscourseRecordingMeta, format: 'txt' | 'srt' | 'summary') {
    const timecode = (seconds: number) => new Date(Math.max(0, seconds) * 1000).toISOString().slice(11, 23).replace('.', ',')
    const segments = recording.segments || []
    const content = format === 'srt'
      ? segments.map((segment, index) => {
          const end = segments[index + 1]?.start ?? Math.max(segment.start + 1, (recording.durationMs ?? 0) / 1000)
          return `${index + 1}\n${timecode(segment.start)} --> ${timecode(end)}\n${segment.speaker}: ${segment.text}`
        }).join('\n\n')
      : format === 'summary' ? recording.summary : recording.transcript
    if (!content) return
    const filename = `${(recording.title || 'trascrizione').replace(/[^\p{L}\p{N} _-]/gu, '-')}${format === 'summary' ? '-riassunto' : ''}.${format === 'srt' ? 'srt' : 'txt'}`
    try {
      const result = await shareOrDownloadFile(
        new Blob([content], { type: 'text/plain;charset=utf-8' }),
        filename,
        recording.title || 'Trascrizione',
      )
      setRecHint(result.message)
    } catch {
      setRecHint('Salvataggio del file non riuscito. Tocca di nuovo per riprovare.')
    }
  }

  async function analyzeAudio(recording: DiscourseRecordingMeta, prompt: string, field?: 'summary' | 'translation') {
    if (!recording.transcript || analysisBusy) return
    setAnalysisBusy(true)
    setRecHint('Sto preparando con l’AI…')
    setFailedAction(null)
    try {
      const parts = recording.transcript.match(/[\s\S]{1,14000}(?:\s|$)|[\s\S]{1,14000}/g) || []
      const answers: string[] = []
      for (const context of parts) {
        answers.push(
          await askAi({
            prompt,
            context,
            maxTokens: 2048,
            promptCharLimit: 4000,
            contextCharLimit: 16_000,
            concise: false,
          }),
        )
      }
      const combined = answers.join('\n\n')
      const answer = answers.length === 1 || field === 'translation' || combined.length > 16_000
        ? combined
        : await askAi({
            prompt: `${prompt}\nUnisci i risultati parziali qui sotto ed elimina le ripetizioni.`,
            context: combined,
            maxTokens: 2048,
            promptCharLimit: 4000,
            contextCharLimit: 20_000,
            concise: false,
          })
      if (field) {
        const saved = await updateDiscourseRecording(recording.id, { [field]: answer })
        if (saved) setRecordings((items) => items.map((item) => item.id === saved.id ? saved : item))
      } else {
        setAudioAnalysis({ id: recording.id, answer })
      }
    } catch (error) {
      setRecHint('')
      setFailedAction({
        message: toSimpleError(error, 'Analisi AI non riuscita. Riprova tra poco.'),
        retry: () => void analyzeAudio(recording, prompt, field),
      })
    } finally {
      setAnalysisBusy(false)
    }
  }

  async function transcribeRecording(id: string) {
    if (transcribeBusyId) return
    setTranscribeBusyId(id)
    setFailedAction(null)
    setRecHint('Sto preparando la trascrizione…')
    try {
      const text = await readRecordingTranscript(id)
      if (text && online) {
        setRecHint('Rifinisco punteggiatura della trascrizione con AI…')
        try {
          const polished = await polishDiscourseText(text)
          const saved = await updateDiscourseRecording(id, { transcript: polished.text })
          if (saved) setRecordings((items) => items.map((item) => (item.id === saved.id ? saved : item)))
        } catch {
          /* testo locale già raffinato in transcribeDiscourseAudio */
        }
      }
      setRecHint(
        'Trascrizione salvata e raffinata (tono, punteggiatura, termini JW, scritture). Puoi modificarla qui sotto o confrontarla con il testo del blocco.',
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Trascrizione non riuscita'
      const simple = toSimpleError(e, 'Trascrizione non riuscita. Riprova tra poco.')
      if (note && (!online || /rete|offline|connessione/i.test(msg))) {
        enqueueTranscription(id, note.id, msg)
        setQueueCount(listPendingTranscriptions().length)
        setRecHint(`${simple} Aggiunta alla coda: riprovo da sola quando torna la rete.`)
      } else {
        setRecHint('')
        setFailedAction({
          message: simple,
          retry: () => void transcribeRecording(id),
        })
      }
    } finally {
      setTranscribeBusyId(null)
    }
  }

  async function runPracticeCompare(section: DiscourseSection) {
    const recording = recordings.find((item) => item.sectionId === section.id && item.transcript)
    if (!recording?.transcript) {
      setRecHint('Serve una trascrizione collegata a questo blocco per confrontare la prova a voce.')
      return
    }
    const aligned = alignPracticeTexts(section.body, recording.transcript)
    setPracticeDiff({
      sectionId: section.id,
      summary: aligned.summary,
      missing: missingWordsPreview(aligned.items),
      items: aligned.items.slice(0, 80),
    })
    setRecHint(aligned.summary)
  }

  useEffect(() => {
    setQueueCount(listPendingTranscriptions().length)
  }, [note?.id, recordings.length])

  useEffect(() => {
    if (!online || !note) return
    let cancelled = false
    void processTranscriptionQueue({
      online,
      discourseId: note.id,
      onProgress: setRecHint,
      transcribe: async (recordingId) => {
        if (cancelled) return
        await readRecordingTranscript(recordingId)
      },
    }).then((done) => {
      if (cancelled || !done) return
      setQueueCount(listPendingTranscriptions().length)
      setRecHint(`Trascrizioni finite da sole: ${done}.`)
    })
    return () => { cancelled = true }
  }, [online, note?.id])

  async function linkRecording(id: string, sectionId: string) {
    try {
      const previous = recordings.find((item) => item.id === id)
      const saved = await updateDiscourseRecording(id, { sectionId })
      if (!saved) return
      setRecordings((current) => {
        const next = current.map((item) => (item.id === id ? saved : item))
        syncSectionRecordedSum(saved.discourseId, sectionId, next)
        if (previous?.sectionId && previous.sectionId !== sectionId) {
          syncSectionRecordedSum(saved.discourseId, previous.sectionId, next)
        }
        return next
      })
    } catch {
      setRecHint('Impossibile collegare la registrazione al blocco.')
    }
  }

  async function saveTranscriptEdit(recording: DiscourseRecordingMeta, text: string, segments?: TranscriptSegment[]) {
    try {
      const saved = await updateDiscourseRecording(recording.id, {
        transcript: text, segments, summary: undefined, translation: undefined,
      })
      if (!saved) throw new Error('Registrazione non trovata.')
      setRecordings((items) => items.map((item) => item.id === saved.id ? saved : item))
      setAudioAnalysis((current) => current?.id === saved.id ? null : current)
      setRecHint('Correzione salvata.')
    } catch {
      setRecHint('Impossibile salvare la correzione.')
    }
  }

  function insertTranscriptPassage(recording: DiscourseRecordingMeta, text: string) {
    if (!recording.sectionId) return
    const section = sectionsRef.current.find((item) => item.id === recording.sectionId)
    if (section) patchSavedSection(recording.discourseId, section.id, {
      body: [section.body.trim(), text.trim()].filter(Boolean).join('\n\n'),
    })
  }

  function transcriptScriptures(text: string) {
    return findScriptureRefsInText(text).map((reference) => {
      const doubtful = reference.chapter > chaptersForBook(reference.bookNum)
        || (reference.verseEnd ?? reference.verse) > 176
        || (reference.verseEnd != null && reference.verseEnd < reference.verse)
      return (
        <button
          key={`${reference.index}-${reference.label}-${reference.matched || 'atom'}`}
          type="button"
          className="btn secondary small"
          onClick={() => scriptureAssistRef.current?.openRef(reference)}
        >
          {reference.label}{doubtful ? ' · Da verificare' : ' · Verifica'}
        </button>
      )
    })
  }

  async function suggestTimingCuts(section: DiscourseSection) {
    if (analysisBusy || section.recordedDurationMs == null || !section.minutes) return
    const source = section.revision?.text || section.body
    if (!source.trim()) return
    setAnalysisBusy(true)
    try {
      const text = await askAi({
        prompt: `Il blocco dura ${formatRecordingDuration(section.recordedDurationMs)} e l’obiettivo è ${section.minutes} minuti. Indica in italiano quali ripetizioni o frasi accorciare, preservando il senso e le scritture. Cita i passaggi da tagliare.`,
        context: source,
      })
      setTimingAdvice({ sectionId: section.id, text })
    } catch (error) {
      setRecHint('')
      setFailedAction({
        message: toSimpleError(error, 'Suggerimenti non disponibili in questo momento.'),
        retry: () => void suggestTimingCuts(section),
      })
    } finally {
      setAnalysisBusy(false)
    }
  }

  async function uploadRecordingToICloud(recording: DiscourseRecordingMeta) {
    setRecHint('Carico audio su iCloud…')
    try {
      const saved = await uploadDiscourseRecordingToICloud(recording)
      setRecordings((items) => items.map((item) => (item.id === saved.id ? saved : item)))
      setRecHint('Audio salvato su iCloud. Lo ritrovi sugli altri dispositivi con lo stesso Apple ID.')
    } catch (e) {
      setRecHint(toSimpleError(e, 'Caricamento su iCloud non riuscito. Riprova tra poco.'))
    }
  }

  async function downloadRecordingFromICloud(recording: DiscourseRecordingMeta) {
    if (!recording.iCloudRecordName) {
      setRecHint('Questa registrazione non ha un riferimento iCloud.')
      return
    }
    setRecHint('Scarico audio da iCloud…')
    try {
      const saved = await downloadICloudDiscourseAudio(recording.iCloudRecordName)
      setRecordings((items) => {
        const without = items.filter((item) => item.id !== saved.id && item.iCloudRecordName !== saved.iCloudRecordName)
        const next = [saved, ...without]
        syncDiscourseDuration(saved.discourseId, next)
        return next
      })
      setRecHint('Audio scaricato su questo dispositivo.')
    } catch (e) {
      setRecHint(toSimpleError(e, 'Scaricamento da iCloud non riuscito. Riprova tra poco.'))
    }
  }

  async function syncAllRecordingsToICloud() {
    if (!note) return
    setRecHint('Sincronizzo gli audio con iCloud…')
    try {
      const result = await syncDiscourseRecordingsToICloud(recordings, (done, total) => {
        setRecHint(`Carico su iCloud ${done}/${total}…`)
      })
      const local = await listDiscourseRecordings(note.id)
      setRecordings(await mergeLocalAndICloudRecordings(note.id, local))
      setRecHint(result.message)
    } catch (e) {
      setRecHint(toSimpleError(e, 'Sincronizzazione audio con iCloud non riuscita. Riprova tra poco.'))
    }
  }

  function renderRecording(recording: DiscourseRecordingMeta, unlinked: boolean) {
    const speakers = [...new Set(recording.segments?.map((segment) => segment.speaker) || [])]
    const transcriptLocked = !!transcribeBusyId || polishBusy || analysisBusy
    const remoteOnly = Boolean(recording.iCloudRemoteOnly)
    const icloudOk = iCloudAudioAvailable()
    return (
      <div className="stack list-item" key={recording.id}>
        <strong>{recording.title || new Date(recording.createdAt).toLocaleString('it-IT')}</strong>
        <small>{formatRecordingDuration(recording.durationMs)}</small>
        {recording.iCloudSyncedAt && !remoteOnly && (
          <small>Su iCloud · {new Date(recording.iCloudSyncedAt).toLocaleString('it-IT')}</small>
        )}
        {remoteOnly && <small>Solo su iCloud — scaricala per ascoltarla qui</small>}
        {recording.progress && <small>Parti salvate {recording.progress.nextPart}/{recording.progress.total}</small>}
        {unlinked && (
          <select aria-label="Collega registrazione a un blocco" value=""
            onChange={(event) => void linkRecording(recording.id, event.target.value)}>
            <option value="" disabled>Collega a un blocco…</option>
            {sections.map((section, index) => (
              <option key={section.id} value={section.id}>{section.title.trim() || `Blocco ${index + 1}`}</option>
            ))}
          </select>
        )}
        <AiSendNotice what="la registrazione audio, quando tocchi «Trascrivi»," />
        <div className="row discourse-recording-actions">
          {!remoteOnly && (
            <button className="btn secondary small" type="button" onClick={() => void playRecording(recording.id)}>
              <Play size={14} /> {playId === recording.id ? 'Chiudi' : 'Ascolta'}
            </button>
          )}
          {!remoteOnly && (
            <button className="btn secondary small" type="button"
              disabled={!online || !!transcribeBusyId || polishBusy}
              onClick={() => void transcribeRecording(recording.id)}>
              <Subtitles size={14} />
              {transcribeBusyId === recording.id ? 'Sto preparando…' : recording.progress ? 'Riprendi' : recording.transcript ? 'Ritrascrivi' : 'Trascrivi'}
            </button>
          )}
          <CopyTextButton
            label="Copia trascrizione"
            text={recording.transcript || ''}
            disabled={!recording.transcript?.trim()}
            disabledReason="Prima tocca Trascrivi"
          />
          {icloudOk && remoteOnly && recording.iCloudRecordName && (
            <button className="btn secondary small" type="button"
              onClick={() => void downloadRecordingFromICloud(recording)}>
              <CloudDownload size={14} /> Scarica da iCloud
            </button>
          )}
          {icloudOk && !remoteOnly && !recording.iCloudSyncedAt && (
            <button className="btn secondary small" type="button"
              onClick={() => void uploadRecordingToICloud(recording)}>
              <CloudUpload size={14} /> Salva su iCloud
            </button>
          )}
          {!remoteOnly && (
            <button className="btn secondary small" type="button" aria-label="Salva o condividi la registrazione"
              onClick={() => void downloadRecording(recording.id)}>
              <Download size={14} />
            </button>
          )}
          <button className="btn secondary small" type="button" aria-label="Elimina registrazione"
            disabled={polishBusy || transcribeBusyId === recording.id}
            onClick={() => void removeRecording(recording.id)}>
            <Trash2 size={14} />
          </button>
        </div>
        {recording.transcript && (
            <details
              className="stack"
              open={openTranscriptId === recording.id}
              onToggle={(e) =>
                setOpenTranscriptId(
                  (e.target as HTMLDetailsElement).open ? recording.id : null,
                )
              }
            >
            <summary>Leggi, modifica e analizza la trascrizione</summary>
            {openTranscriptId === recording.id && (
              <>
            <label className="field">
              <span>Velocità di ascolto</span>
              <select value={playbackRate} onChange={(event) => {
                const rate = Number(event.target.value)
                setPlaybackRate(rate)
                if (playerRef.current) playerRef.current.playbackRate = rate
              }}>
                <option value={0.75}>0,75×</option><option value={1}>1×</option><option value={1.25}>1,25×</option>
              </select>
            </label>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault()
                const text = String(new FormData(event.currentTarget).get('fullTranscript')).trim()
                if (!text) return
                // Testo intero modificato: un solo segmento per restare coerenti
                void saveTranscriptEdit(recording, text, [
                  { start: 0, speaker: speakers[0] || 'Relatore 1', text },
                ])
              }}
            >
              <label className="field">
                <span>Trascrizione completa (modificabile)</span>
                <textarea
                  key={`full-${recording.id}-${recording.transcript.length}`}
                  name="fullTranscript"
                  className="discourse-editor"
                  defaultValue={recording.transcript}
                  aria-label="Trascrizione completa"
                  required
                  rows={8}
                />
              </label>
              <div className="row discourse-recording-actions">
                <button className="btn accent small" type="submit" disabled={transcriptLocked}>
                  <Save size={14} /> Salva trascrizione
                </button>
                {!unlinked && !isAscoltato && (
                  <button
                    type="button"
                    className="btn secondary small"
                    onClick={() => insertTranscriptPassage(recording, recording.transcript || '')}
                  >
                    Usa nel blocco
                  </button>
                )}
              </div>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {transcriptScriptures(recording.transcript)}
              </div>
            </form>
            {!!speakers.length && (
              <form className="stack" onSubmit={(event) => {
                event.preventDefault()
                const values = new FormData(event.currentTarget)
                const from = String(values.get('speaker'))
                const to = String(values.get('newName')).trim()
                if (!to || from === to) return
                const segments = recording.segments?.map((segment) =>
                  segment.speaker === from ? { ...segment, speaker: to } : segment)
                void saveTranscriptEdit(recording, recording.transcript || '', segments)
              }}>
                <label>Relatore <select name="speaker">{speakers.map((speaker) => <option key={speaker}>{speaker}</option>)}</select></label>
                <input name="newName" list={`speakers-${recording.id}`} aria-label="Nuovo nome del relatore" required maxLength={60} />
                <datalist id={`speakers-${recording.id}`}>{speakers.map((speaker) => <option key={speaker} value={speaker} />)}</datalist>
                <button className="btn secondary small" disabled={transcriptLocked}>Rinomina o unisci relatore</button>
              </form>
            )}
            {!!recording.segments?.length && recording.segments.length > 1 && (
              <details>
                <summary>Passaggi con i tempi ({recording.segments.length})</summary>
                {recording.segments.map((segment, index) => (
                  <div className="stack" key={`${segment.start}-${index}`}>
                    <button type="button" className="btn secondary small"
                      onClick={() => void playRecording(recording.id, segment.start)}>
                      {formatTime(Math.floor(segment.start))} · {segment.speaker}
                    </button>
                    <form className="stack" onSubmit={(event) => {
                      event.preventDefault()
                      const text = String(new FormData(event.currentTarget).get('passage')).trim()
                      if (!text) return
                      const segments = recording.segments?.map((item, position) =>
                        position === index ? { ...item, text } : item)
                      if (segments) {
                        void saveTranscriptEdit(
                          recording,
                          segments.map((item) => item.text).join('\n'),
                          segments,
                        )
                      }
                    }}>
                      <textarea
                        key={segment.text}
                        name="passage"
                        defaultValue={segment.text}
                        aria-label="Testo del passaggio"
                        required
                        rows={3}
                      />
                      <div className="row discourse-recording-actions">
                        <button className="btn secondary small" disabled={transcriptLocked}>
                          Salva passaggio
                        </button>
                        {!unlinked && !isAscoltato && (
                          <button
                            type="button"
                            className="btn secondary small"
                            onClick={() => insertTranscriptPassage(recording, segment.text)}
                          >
                            Usa nel blocco
                          </button>
                        )}
                        {transcriptScriptures(segment.text)}
                      </div>
                    </form>
                  </div>
                ))}
              </details>
            )}
            <AiSendNotice what="la trascrizione di questa registrazione (e la tua domanda, se la scrivi), quando tocchi «Riassunto AI», «Traduci» o «Chiedi all’AI»," />
            <div className="row discourse-recording-actions">
              <button type="button" className="btn secondary small" onClick={() => void exportTranscript(recording, 'txt')}>Salva / condividi testo (TXT)</button>
              {!!recording.segments?.length && <button type="button" className="btn secondary small" onClick={() => void exportTranscript(recording, 'srt')}>Salva / condividi sottotitoli con tempi (SRT)</button>}
              <button type="button" className="btn secondary small" disabled={!online || analysisBusy}
                onClick={() => void analyzeAudio(recording, 'Riassumi in italiano la trascrizione fornita. Elenca i punti chiave e i riferimenti biblici citati, se presenti.', 'summary')}>
                {analysisBusy ? 'Sto preparando…' : 'Riassunto AI'}
              </button>
              <button type="button" className="btn secondary small" disabled={!online || analysisBusy}
                onClick={() => void analyzeAudio(recording, `Traduci fedelmente la trascrizione in ${language === 'E' ? 'inglese' : 'italiano'} e restituisci solo la traduzione.`, 'translation')}>
                Traduci in {language === 'E' ? 'inglese' : 'italiano'}
              </button>
            </div>
            {recording.summary && <><h4>Riassunto</h4><p>{recording.summary}</p><button type="button" className="btn secondary small" onClick={() => void exportTranscript(recording, 'summary')}>Salva / condividi riassunto</button></>}
            {recording.translation && <><h4>Traduzione</h4><p>{recording.translation}</p></>}
            <form className="stack" onSubmit={(event) => {
              event.preventDefault()
              const question = String(new FormData(event.currentTarget).get('question') || '').trim()
              if (question) void analyzeAudio(recording, `Rispondi in italiano usando solo la trascrizione fornita. Se manca l’informazione, dillo. Domanda: ${question}`)
            }}>
              <input name="question" aria-label="Domanda sulla registrazione" placeholder="Una domanda sulla registrazione" required maxLength={500} />
              <button type="submit" className="btn secondary small" disabled={!online || analysisBusy}>
                {analysisBusy ? 'Sto preparando…' : 'Chiedi all’AI'}
              </button>
            </form>
            {audioAnalysis?.id === recording.id && <p aria-live="polite">{audioAnalysis.answer}</p>}
              </>
            )}
          </details>
        )}
      </div>
    )
  }

  function removeSection(id: string) {
    if (sections.length <= 1) return
    const updated = sections.filter((s) => s.id !== id)
    persistSections(updated)
    if (activeSectionId === id) setActiveSectionId(updated[0]?.id || null)
  }

  function scrollToEditorOnPhone() {
    if (typeof window === 'undefined' || window.innerWidth > 900) return
    window.requestAnimationFrame(() => {
      document
        .getElementById('discorso-editor')
        ?.scrollIntoView?.({ block: 'start' })
    })
  }

  function createNew(kind: DiscourseKind) {
    if (captureSectionId) return
    setSearch('')
    setVisibleCount(LIST_PAGE_SIZE)
    setListKind(kind)
    const id = addNote(undefined, { kind })
    setActive(id)
    setPolishHint('')
    setSaveHint('')
    scrollToEditorOnPhone()
  }

  function chooseListKind(kind: DiscourseKind) {
    if (captureSectionId || kind === listKind) return
    setVisibleCount(LIST_PAGE_SIZE)
    setListKind(kind)
    // L'editor segue la sezione: si apre il discorso più recente di lì.
    const first = sortDiscourses(notes.filter((n) => discourseKindOf(n) === kind))[0]
    setActive(first?.id ?? null)
  }

  function openNote(target: DiscourseNote) {
    if (captureSectionId) return
    setListKind(discourseKindOf(target))
    setActive(target.id)
    scrollToEditorOnPhone()
  }

  async function moveNote(target: DiscourseNote) {
    if (captureSectionId) return
    const from = discourseKindOf(target)
    const to: DiscourseKind = from === 'mio' ? 'ascoltato' : 'mio'
    const ok = await confirmInApp({
      title: `Spostare in «${DISCOURSE_KIND_LABELS[to]}»?`,
      message: `«${target.title || 'Discorso senza titolo'}» passerà in «${DISCOURSE_KIND_LABELS[to]}». Registrazioni, trascrizioni e prove restano come sono.`,
      confirmLabel: 'Sposta',
    })
    if (!ok) return
    updateNote(target.id, { kind: to })
    setSearch('')
    setListKind(to)
    setActive(target.id)
    showUndoToast(
      `Spostato in «${DISCOURSE_KIND_LABELS[to]}».`,
      () => {
        updateNote(target.id, { kind: from })
        setListKind(from)
        setActive(target.id)
      },
      'Annulla spostamento',
    )
  }

  function fromMinistry(id: string) {
    const m = ministryNotes.find((x) => x.id === id)
    if (!m || captureSectionId) return
    setListKind('mio')
    addNote(m.title || 'Discorso da Ministero', {
      body: m.content,
      sourceMinistryNoteId: m.id,
      kind: 'mio',
    })
  }

  function saveToQuaderno() {
    if (!note) return
    const body = joinSections(sections) || bodyJoined
    const id = addTopic(note.title || 'Discorso', 'Appunti discorso')
    updateTopic(id, {
      interest: body.slice(0, 1200),
      reflections: [
        { id: uid('ref'), prompt: 'Appunti del discorso', response: body },
      ],
      status: 'da_iniziare',
    })
    setView('studio')
  }

  async function runExport(kind: 'pdf' | 'epub' | 'txt') {
    if (!note || exportBusy) return
    setFailedAction(null)
    setExportBusy(kind)
    setPolishHint('Preparo il file sul telefono: il discorso resta come hai scritto…')
    try {
      const draft = {
        ...note,
        sections,
        body: joinSections(sections),
      }
      // Revisione solo nella copia per il file: il discorso salvato
      // non viene mai modificato dall'export.
      const { note: revised, meta } = await reviseDiscourseForExport(draft, language, { aiConsent: exportAiConsent })
      const result = kind === 'pdf'
        ? await exportDiscoursePdf(revised)
        : kind === 'epub'
          ? await exportDiscourseEpub(revised, { language })
          : await downloadDiscourseText(revised)
      setPolishHint(
        result.cancelled
          ? `${result.message} Il discorso resta come hai scritto.`
          : `${meta.message} ${result.message}`,
      )
    } catch (e) {
      setPolishHint('')
      setFailedAction({
        message: toSimpleError(e, `File ${kind.toUpperCase()} non riuscito. Il discorso resta salvato.`),
        retry: () => void runExport(kind),
      })
    } finally {
      setExportBusy(null)
    }
  }

  async function downloadPack() {
    if (!online) {
      setPackMsg('Serve connessione per scaricare il pacchetto.')
      return
    }
    setPackBusy(true)
    setPackMsg('Scarico capitoli frequenti…')
    try {
      const { chapters } = await downloadOfflineBiblePack({
        language,
        maxChaptersPerBook: 8,
        onProgress: (r, label) =>
          setPackMsg(`${Math.round(r * 100)}% · ${label}`),
      })
      const stats = await getOfflineBibleStats(language)
      setOfflineChapters(stats.chaptersIndexed)
      setPackMsg(
        `Pacchetto pronto: ${chapters} capitoli. Senza rete: ${stats.chaptersIndexed}/${TOTAL_BIBLE_CHAPTERS} capitoli · ${getCachedChapterCount()} capitoli aperti di recente · ${getCachedVerseCount()} versetti.`,
      )
    } catch (e) {
      setPackMsg(toSimpleError(e, 'Download non riuscito. Controlla la connessione e riprova.'))
    } finally {
      setPackBusy(false)
    }
  }

  async function downloadFullBible() {
    if (!online) {
      setPackMsg('Serve connessione per scaricare tutta la Bibbia da wol.jw.org.')
      return
    }
    const ctrl = new AbortController()
    fullAbortRef.current = ctrl
    setFullBusy(true)
    setPackMsg('Scarico tutta la Bibbia da wol.jw.org…')
    try {
      const result = await downloadFullOfflineBible({
        language,
        concurrency: 2,
        signal: ctrl.signal,
        onProgress: (info) =>
          setPackMsg(
            `${Math.round(info.ratio * 100)}% · ${info.done}/${info.total} · ${info.label}`,
          ),
      })
      const stats = await getOfflineBibleStats(language)
      setOfflineChapters(stats.chaptersIndexed)
      setPackMsg(
        ctrl.signal.aborted
          ? `Interrotto · senza rete ${stats.chaptersIndexed}/${TOTAL_BIBLE_CHAPTERS} capitoli`
          : `Bibbia salvata: ${result.chapters} nuovi · ${result.skipped} già presenti · ${stats.chaptersIndexed}/${TOTAL_BIBLE_CHAPTERS} capitoli.`,
      )
    } catch (e) {
      setPackMsg(toSimpleError(e, 'Download non riuscito. Controlla la connessione e riprova.'))
    } finally {
      fullAbortRef.current = null
      setFullBusy(false)
    }
  }

  function formatTime(sec: number) {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }

  function renderDiscourseCard(n: DiscourseNote, showSection: boolean) {
    const preview = ensureSections(n)
      .map((section) => section.body.trim())
      .filter(Boolean)
      .join(' · ')
    const destination: DiscourseKind =
      discourseKindOf(n) === 'mio' ? 'ascoltato' : 'mio'
    return (
      <div
        className={`list-item discourse-card ${note?.id === n.id ? 'active' : ''}`}
        key={n.id}
      >
        <button
          type="button"
          id={`studio-search-discorso-${n.id}`}
          className="discourse-card-main"
          disabled={captureSectionId != null}
          onClick={() => openNote(n)}
        >
          <strong>{n.title || 'Senza titolo'}</strong>
          <span className="muted">
            {showSection ? `${discourseKindLabel(n)} · ` : ''}
            {formatDiscourseDay(n)}
            {discourseKindOf(n) === 'ascoltato' && n.speaker?.trim()
              ? ` · Relatore: ${n.speaker.trim()}`
              : ''}
          </span>
          <span className="muted">{discourseDurationLabel(n)}</span>
          <span className="muted">
            {preview
              ? `${preview.slice(0, 90)}${preview.length > 90 ? '…' : ''}`
              : 'Vuoto'}
          </span>
        </button>
        <button
          type="button"
          className="btn secondary small discourse-card-move"
          disabled={captureSectionId != null}
          onClick={() => void moveNote(n)}
        >
          Sposta in {DISCOURSE_KIND_LABELS[destination]}
        </button>
      </div>
    )
  }

  const recordedTotalSeconds = sumRecordingSeconds(recordings)
  const objectiveTotalSeconds = sections.reduce(
    (sum, section) => sum + sectionDurationSeconds(section),
    0,
  )
  const hasTranscripts = transcribedClips(recordings).length > 0
  const visibleSearchResults = searchResults.slice(0, visibleCount)
  let remainingVisible = visibleCount
  const visibleGroups = dateGroups
    .map((group) => {
      const groupNotes = group.notes.slice(0, Math.max(0, remainingVisible))
      remainingVisible -= groupNotes.length
      return { ...group, notes: groupNotes }
    })
    .filter((group) => group.notes.length > 0)

  return (
    <div className="stack discourse-page">
      <div className="page-head">
        <h1 className="page-title">Discorso</h1>
      </div>
      <SectionProgress section="discorso" />

      {showSectionsIntro && (
        <section className="panel discourse-sections-intro" role="status">
          <h3>Ora i discorsi sono in due sezioni</h3>
          <p>
            In <strong>I miei discorsi</strong> ci sono quelli che prepari tu.
            In <strong>Discorsi ascoltati</strong> puoi tenere appunti e
            registrazioni dei discorsi di altri relatori. I discorsi già
            salvati sono in «I miei discorsi»: se uno lo hai ascoltato,
            tocca «Sposta in Discorsi ascoltati» sulla sua scheda.
          </p>
          <button
            className="btn accent"
            type="button"
            onClick={() => {
              markDiscourseSectionsIntroSeen()
              setShowSectionsIntro(false)
            }}
          >
            Ho capito
          </button>
        </section>
      )}

      {showDurationNotice && (
        <section className="panel discourse-sections-intro" role="status">
          <h3>Durata dei discorsi: niente più 8 minuti preimpostati</h3>
          <p>
            Nei discorsi con un solo blocco libero a 8 minuti, senza
            registrazioni o prove, ho tolto gli 8 minuti che l’app metteva
            da sola: ora la durata è «non impostata» e il testo è rimasto
            com’era. Puoi scriverla tu in minuti e secondi, oppure si
            imposta da sola con la somma delle registrazioni. Gli obiettivi
            diversi che avevi scelto sono rimasti.
          </p>
          <button
            className="btn accent"
            type="button"
            onClick={() => {
              markDiscourseDurationNoticeSeen()
              setShowDurationNotice(false)
            }}
          >
            Ho capito
          </button>
        </section>
      )}

      <div className="discourse-layout">
        <section className="panel discourse-list-panel" aria-label="Elenco discorsi">
          <h3>Discorsi</h3>
          <div
            className="discourse-kind-switch"
            role="group"
            aria-label="Sezione dei discorsi"
          >
            {(['mio', 'ascoltato'] as DiscourseKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className="discourse-kind-btn"
                aria-pressed={listKind === kind}
                disabled={captureSectionId != null}
                onClick={() => chooseListKind(kind)}
              >
                {DISCOURSE_KIND_LABELS[kind]} ({counts[kind]})
              </button>
            ))}
          </div>
          <div className="discourse-create-row">
            <button
              className="btn accent"
              type="button"
              disabled={captureSectionId != null}
              onClick={() => createNew('mio')}
            >
              <Plus size={16} /> Nuovo mio discorso
            </button>
            <button
              className="btn secondary"
              type="button"
              disabled={captureSectionId != null}
              onClick={() => createNew('ascoltato')}
            >
              <Plus size={16} /> Nuovo discorso ascoltato
            </button>
          </div>
          <div className="field">
            <label htmlFor="discorso-search">Cerca in entrambe le sezioni</label>
            <input
              id="discorso-search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setVisibleCount(LIST_PAGE_SIZE)
              }}
              placeholder="Titolo, relatore o appunti…"
            />
          </div>
          {searching ? (
            <>
              <p className="muted" role="status">
                {searchResults.length === 0
                  ? 'Nessun discorso trovato.'
                  : `${searchResults.length} ${searchResults.length === 1 ? 'discorso trovato' : 'discorsi trovati'} in entrambe le sezioni.`}
              </p>
              <div className="list">
                {visibleSearchResults.map((n) => renderDiscourseCard(n, true))}
              </div>
            </>
          ) : dateGroups.length === 0 ? (
            <div className="empty">
              {listKind === 'mio'
                ? 'Nessun mio discorso ancora. Tocca «Nuovo mio discorso» per iniziare.'
                : 'Nessun discorso ascoltato ancora. Tocca «Nuovo discorso ascoltato» per iniziare.'}
            </div>
          ) : (
            visibleGroups.map((group) => (
              <div key={group.id} className="discourse-date-group">
                <h4>{group.label}</h4>
                <div className="list">
                  {group.notes.map((n) => renderDiscourseCard(n, false))}
                </div>
              </div>
            ))
          )}
          {visibleCount < listTotal && (
            <button
              className="btn secondary discourse-show-more"
              type="button"
              onClick={() => setVisibleCount((count) => count + LIST_PAGE_SIZE)}
            >
              Mostra altri discorsi ({listTotal - visibleCount} ancora)
            </button>
          )}
        </section>

        <section className="panel discourse-editor-panel" id="discorso-editor">
          <div className="discourse-toolbar">
            <div className="discourse-toolbar-copy">
              <p className="section-kicker">
                Discorso · {DISCOURSE_KIND_LABELS[noteKind]}
              </p>
              <h2>
                {isAscoltato
                  ? mode === 'registra'
                    ? 'Registra il discorso ascoltato'
                    : 'Appunti del discorso ascoltato'
                  : mode === 'scrivi'
                    ? 'Scrivi il discorso'
                    : mode === 'prova'
                      ? 'Prova il discorso'
                      : 'Registra il discorso'}
              </h2>
              <HowItWorks
                steps={
                  isAscoltato
                    ? [
                        'Appunti: scrivi liberamente ciò che vuoi ricordare.',
                        'Registra: solo audio e trascrizione, senza scrivere negli appunti.',
                      ]
                    : [
                        'Scrivi: blocchi e testo, un blocco alla volta.',
                        'Prova: provalo a tempo e guarda come è andata.',
                        'Registra: registrazioni e trascrizione.',
                      ]
                }
              />
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {note && <SavedNote text="Salvato automaticamente mentre scrivi." />}
              {note && (
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() => void moveNote(note)}
                  disabled={captureSectionId != null}
                >
                  Sposta in {DISCOURSE_KIND_LABELS[isAscoltato ? 'mio' : 'ascoltato']}
                </button>
              )}
            </div>
          </div>

          <div
            className="discourse-mode-switch"
            role="group"
            aria-label="Modo del discorso"
            style={{ gridTemplateColumns: `repeat(${modeOptions.length}, minmax(0, 1fr))` }}
          >
            {modeOptions.map((item) => (
              <button
                key={item.id}
                type="button"
                className="discourse-mode-btn"
                aria-pressed={mode === item.id}
                onClick={() => setMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="muted discourse-mode-hint" aria-live="polite">
            {modeOptions.find((item) => item.id === mode)?.hint}
          </p>

          {!online && (
            <p className="muted" style={{ margin: '0 0 0.75rem' }}>
              <WifiOff size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
              Sei senza rete. Puoi scrivere il discorso. L’aiuto intelligente e i versetti nuovi aspettano la rete.
            </p>
          )}
          {saveHint && <p className="muted" role="status" style={{ margin: '0 0 0.75rem' }}>{saveHint}</p>}
          <BusyStatus
            message={
              polishBusy || structureBusy || analysisBusy || livePolishBusy
                ? 'Sto preparando con l’AI… Aspetta un momento.'
                : transcribeBusyId
                  ? 'Sto preparando la trascrizione…'
                  : exportBusy
                    ? `Sto preparando il file ${exportBusy.toUpperCase()}…`
                    : ''
            }
          />
          {failedAction && (
            <ErrorRetry
              message={failedAction.message}
              onRetry={failedAction.retry}
              busy={polishBusy || structureBusy || analysisBusy || Boolean(transcribeBusyId) || Boolean(exportBusy)}
            />
          )}
          {micError && (
            <div className="discourse-mic-error" role="alert">
              <p className="error-text" style={{ margin: 0 }}>{micError}</p>
              {micRetrySectionId && (
                <button
                  className="btn accent small"
                  type="button"
                  disabled={listening || captureSaving}
                  onClick={() => toggleMic(micRetrySectionId)}
                >
                  <RotateCcw size={14} /> Riprova
                </button>
              )}
            </div>
          )}
          {mode === 'registra' && queueCount > 0 && (
            <p className="muted" style={{ margin: '0 0 0.75rem' }}>
              Trascrizioni in attesa: {queueCount}
              {online ? ' · partono da sole' : ' · partono quando torna la rete'}
            </p>
          )}
          {mode === 'registra' && !isAscoltato && supportNote && !micOk && <p className="muted">{supportNote}</p>}

          {!note ? (
            <div className="empty">
              {listKind === 'mio'
                ? 'Nessun mio discorso ancora.'
                : 'Nessun discorso ascoltato ancora.'}
              <div className="discourse-create-row" style={{ marginTop: '0.75rem' }}>
                <button className="btn accent" type="button" onClick={() => createNew('mio')} disabled={captureSectionId != null}>
                  <Plus size={16} /> Nuovo mio discorso
                </button>
                <button className="btn secondary" type="button" onClick={() => createNew('ascoltato')} disabled={captureSectionId != null}>
                  <Plus size={16} /> Nuovo discorso ascoltato
                </button>
              </div>
            </div>
          ) : (
            <div className="stack discourse-editor-stack">
              {mode === 'scrivi' ? (
                <div className="field">
                  <label htmlFor="discorso-title">Titolo</label>
                  <textarea
                    id="discorso-title"
                    className="discourse-title-input"
                    rows={2}
                    value={titleDraft}
                    onChange={(e) => {
                      setTitleDraft(e.target.value)
                      updateNote(note.id, { title: e.target.value })
                    }}
                    placeholder={'Es. Rafforzare la fede\ncome Abramo'}
                  />
                </div>
              ) : (
                <p className="discourse-mode-title">{titleDraft.trim() || 'Senza titolo'}</p>
              )}

              <div className="discourse-talk-fields">
                {isAscoltato && (
                  <div className="field">
                    <label htmlFor="discorso-speaker">Relatore</label>
                    <input
                      id="discorso-speaker"
                      value={note.speaker || ''}
                      onChange={(e) =>
                        updateNote(note.id, { speaker: e.target.value || undefined })
                      }
                      placeholder="Nome del relatore"
                      autoComplete="off"
                    />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="discorso-talk-date">
                    {isAscoltato ? 'Data del discorso ascoltato' : 'Data del discorso'}
                  </label>
                  <input
                    id="discorso-talk-date"
                    type="date"
                    value={parseTalkDate(note.talkDate) ? note.talkDate : ''}
                    onChange={(e) =>
                      updateNote(note.id, { talkDate: e.target.value || undefined })
                    }
                  />
                  <small className="muted">
                    Serve per ordinare l'elenco. Se la lasci vuota, uso il
                    giorno in cui hai creato il discorso.
                  </small>
                </div>
                <div className="field discourse-duration-field">
                  <span id="discorso-duration-label">Durata del discorso</span>
                  <div
                    className="discourse-duration-inputs"
                    role="group"
                    aria-labelledby="discorso-duration-label"
                  >
                    <label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        aria-label="Minuti della durata"
                        placeholder="—"
                        value={durationDraft.minutes}
                        onChange={(e) => changeDuration('minutes', e.target.value)}
                        onBlur={normalizeDurationDraft}
                      />
                      <span className="muted">min</span>
                    </label>
                    <span aria-hidden="true">:</span>
                    <label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        aria-label="Secondi della durata"
                        placeholder="—"
                        value={durationDraft.seconds}
                        onChange={(e) => changeDuration('seconds', e.target.value)}
                        onBlur={normalizeDurationDraft}
                      />
                      <span className="muted">sec</span>
                    </label>
                  </div>
                  <small className="muted">
                    {discourseDurationLabel(note)}. Si salva da sola mentre
                    scrivi. Lascia vuoto per nessuna durata: la prossima
                    registrazione la imposterà da sola. Se la scrivi tu, le
                    registrazioni non la cambiano. Se elimini tutte le registrazioni
                    che avevano impostato la durata, torna non impostata.
                  </small>
                </div>
              </div>

              <div className="row discourse-meta-row">
                <strong>
                  {note.durationSource === 'manuale' &&
                  note.durationSeconds &&
                  recordedTotalSeconds > 0
                    ? `Registrato ${formatDurationSeconds(recordedTotalSeconds)} · Durata impostata ${formatDurationSeconds(note.durationSeconds)}`
                    : `${discourseDurationLabel(note)}${
                        mode === 'registra' && recordedTotalSeconds > 0
                          ? ` · Registrato ${formatDurationSeconds(recordedTotalSeconds)}`
                          : ''
                      }`}
                  {!isAscoltato && objectiveTotalSeconds > 0
                    ? ` · Obiettivo totale ${formatTime(objectiveTotalSeconds)}`
                    : ''}
                </strong>
                {mode === 'scrivi' && (
                  <button className="btn secondary small" type="button" onClick={() => addSection('libera')}>
                    <Plus size={14} /> Blocco
                  </button>
                )}
                {mode === 'prova' && (
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      className={`btn ${practiceOn ? 'danger' : 'accent'}`}
                      type="button"
                      onClick={() => {
                        if (practiceOn) {
                          setPracticeOn(false)
                          practiceStarted.current = null
                        } else {
                          setElapsed(0)
                          practiceStarted.current = Date.now()
                          setPracticeOn(true)
                        }
                      }}
                    >
                      {practiceOn ? <Pause size={16} /> : <Play size={16} />}
                      {practiceOn ? 'Stop prova' : 'Prova a tempo'}
                    </button>
                    {practiceOn && (
                      <span className="discourse-timer" aria-live="polite">
                        <Timer size={16} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {formatTime(elapsed)}
                      </span>
                    )}
                    {practiceOn && (
                      <button
                        className="btn secondary"
                        type="button"
                        aria-label="Ricomincia il timer"
                        onClick={() => {
                          practiceStarted.current = Date.now()
                          setElapsed(0)
                        }}
                      >
                        <RotateCcw size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {(mode === 'registra' || mode === 'scrivi') && (
                <div className="row discourse-copy-row">
                  {mode === 'scrivi' && (
                    <CopyTextButton
                      label={isAscoltato ? 'Copia gli appunti' : 'Copia testo del discorso'}
                      text={() => buildDiscourseTextCopy(note, sections)}
                      disabled={!sections.some((section) => section.body.trim())}
                      disabledReason={
                        isAscoltato ? 'Scrivi prima gli appunti' : 'Scrivi prima il discorso'
                      }
                    />
                  )}
                  {(mode === 'registra' || isAscoltato) && (
                    <CopyTextButton
                      label="Copia tutta la trascrizione"
                      text={() => buildFullTranscriptText(note, recordings)}
                      disabled={!hasTranscripts}
                      disabledReason={
                        !recordingsLoaded
                          ? undefined
                          : recordings.length
                            ? 'Prima tocca Trascrivi'
                            : 'Nessuna registrazione ancora'
                      }
                    />
                  )}
                </div>
              )}

              {mode !== 'prova' && (
              <details className="jw-view-index">
                <summary>Indice dei blocchi</summary>
                <nav aria-label="Blocchi del discorso">
                  {sections.map((section, index) => <button key={section.id} type="button" className="btn secondary small"
                    onClick={() => {
                      setBlockViews((current) => ({ ...current, [section.id]: { ...current[section.id], collapsed: false } }))
                      document.getElementById(`discourse-block-${section.id}`)?.scrollIntoView({ block: 'start' })
                    }}>
                    {section.title || `Blocco ${index + 1}`}
                    {section.minutes ? ` · obiettivo ${section.minutes} min` : ''}
                    {recordings.some((item) => item.sectionId === section.id && item.transcript) && ' · Trascritto'}
                  </button>)}
                </nav>
              </details>
              )}
              {sections.map((s, idx) => {
                const view = blockViews[s.id] || {}
                const setView = (patch: typeof view) => setBlockViews((current) => ({
                  ...current, [s.id]: { ...current[s.id], ...patch },
                }))
                return (
                <div
                  key={s.id}
                  id={`discourse-block-${s.id}`}
                  className={`discourse-section ${practiceIndex === idx ? 'is-active-practice' : ''}`}
                >
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div className="row" style={{ gap: 8, flex: 1, flexWrap: 'wrap' }}>
                      {s.kind !== 'libera' && (
                        <span className="badge">{SECTION_KIND_LABEL[s.kind]}</span>
                      )}
                      {mode === 'scrivi' ? (
                      <input
                        value={s.title}
                        onChange={(e) => patchSection(s.id, { title: e.target.value })}
                        aria-label="Titolo blocco"
                        placeholder={
                          s.kind === 'libera' ? 'Titolo opzionale…' : SECTION_KIND_LABEL[s.kind]
                        }
                        style={{ flex: 1, minWidth: 120 }}
                      />
                      ) : (
                        <strong>{s.title.trim() || `Blocco ${idx + 1}`}</strong>
                      )}
                      {mode === 'scrivi' && !isAscoltato ? (
                      <label className="row" style={{ gap: 4 }}>
                        <span className="muted">Obiettivo (min, facoltativo)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          aria-label="Obiettivo del blocco in minuti (facoltativo, vuoto per nessuno)"
                          placeholder="—"
                          value={s.minutes ?? ''}
                          onChange={(e) => {
                            const clean = e.target.value.replace(/\D/g, '')
                            const minutes = clean
                              ? Math.min(600, Number(clean))
                              : undefined
                            patchSection(s.id, { minutes: minutes || undefined })
                            // Scelta a mano: la migrazione non deve mai
                            // cancellarla come fosse il vecchio preset.
                            if (note && !note.durationMigrated) {
                              updateNote(note.id, { durationMigrated: true })
                            }
                          }}
                          style={{ width: 64 }}
                        />
                      </label>
                      ) : !isAscoltato && s.minutes ? (
                        <span className="muted">Obiettivo {s.minutes} min</span>
                      ) : null}
                      {mode === 'registra' && (() => {
                        const clipCount = countSectionRecordings(recordings, s.id)
                        const recordedMs = sumSectionRecordingDurationMs(recordings, s.id) || s.recordedDurationMs
                        if (!recordedMs) return null
                        return (
                          <span>
                            <Timer size={14} /> Registrato {formatRecordingDuration(recordedMs)}
                            {clipCount > 1 ? ` · ${clipCount} registrazioni` : clipCount === 1 ? ' · 1 registrazione' : ''}
                            {!isAscoltato && s.minutes
                              ? recordedMs > s.minutes * 60_000
                                ? ` · Oltre obiettivo di ${formatRecordingDuration(recordedMs - s.minutes * 60_000)}`
                                : ` · Obiettivo ${s.minutes} min`
                              : ''}
                          </span>
                        )
                      })()}
                    </div>
                    {mode === 'scrivi' && (
                    <button
                      className="btn secondary small"
                      type="button"
                      aria-label="Elimina blocco"
                      disabled={sections.length <= 1 || captureSectionId === s.id}
                      onClick={() => removeSection(s.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                    )}
                  </div>
                  {mode !== 'prova' && (
                  <button type="button" className="btn secondary small" aria-expanded={!view.collapsed}
                    disabled={captureSectionId === s.id && listening}
                    onClick={() => setView({ collapsed: !view.collapsed })}>
                    {view.collapsed ? 'Apri blocco' : 'Comprimi blocco'}
                  </button>
                  )}
                  <div hidden={mode !== 'prova' && view.collapsed} className="stack discourse-block-content">
                  {mode !== 'scrivi' && (
                  <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    {mode === 'registra' && (
                    <>
                    <button
                      className={`btn ${captureSectionId === s.id && listening ? 'danger' : 'accent'}`}
                      type="button"
                      disabled={!captureOk || captureSaving || structureBusy || (listening && captureSectionId !== s.id)}
                      onClick={() => toggleMic(s.id)}
                    >
                      {listening && captureSectionId === s.id
                        ? <><MicOff size={16} /> Ferma</>
                        : <><Mic size={16} /> {captureSaving && captureSectionId === s.id ? 'Salvo…' : countSectionRecordings(recordings, s.id) ? 'Aggiungi registrazione' : isAscoltato ? 'Registra' : 'Detta e registra'}</>}
                    </button>
                    {listening && captureSectionId === s.id && (
                      <>
                        <button
                          className="btn secondary"
                          type="button"
                          aria-pressed={capturePaused}
                          onClick={toggleCapturePause}
                        >
                          {capturePaused ? <Play size={16} /> : <Pause size={16} />}{' '}
                          {capturePaused ? 'Riprendi' : 'Pausa'}
                        </button>
                        <button
                          className="btn secondary"
                          type="button"
                          onClick={() => void cancelCapture()}
                        >
                          <X size={16} /> Annulla registrazione
                        </button>
                      </>
                    )}
                    </>
                    )}
                    {mode === 'prova' && (
                    <button
                      type="button"
                      className="btn secondary small"
                      disabled={!recordings.some((item) => item.sectionId === s.id && item.transcript)}
                      onClick={() => runPracticeCompare(s)}
                    >
                      Confronta prova↔testo
                    </button>
                    )}
                  </div>
                  )}
                  {listening && captureSectionId === s.id && (
                    <>
                      <p className="muted" role="status" style={{ margin: 0 }}>
                        {capturePaused
                          ? `Registrazione in pausa · ${formatTime(captureSeconds)} — il tempo in pausa non conta. Tocca Riprendi per continuare.`
                          : `Sto registrando · ${formatTime(captureSeconds)}`}
                      </p>
                      {partial && !capturePaused && <p className="muted discourse-partial">In corso · {partial}</p>}
                      <div className="mic-level" aria-hidden>
                        <span style={{ width: `${Math.round(micLevel * 100)}%` }} />
                      </div>
                    </>
                  )}
                  {mode === 'prova' && practiceDiff?.sectionId === s.id && (
                    <div className="stack">
                      <p className="muted" style={{ margin: 0 }}>{practiceDiff.summary}</p>
                      {!!practiceDiff.missing.length && (
                        <p className="muted" style={{ margin: 0 }}>
                          Saltate: {practiceDiff.missing.join(', ')}
                          {practiceDiff.missing.length >= 12 ? '…' : ''}
                        </p>
                      )}
                      <div className="discourse-practice-diff" aria-label="Differenze prova">
                        {practiceDiff.items.map((item, index) => (
                          <span key={`${item.type}-${index}`} className={item.type}>
                            {item.type === 'missing' ? item.expected : item.actual || item.expected}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {mode === 'scrivi' && (
                    <>
                    <div className="stack discourse-version">
                      <strong>Testo originale</strong>
                      <textarea
                        ref={(el) => {
                          editorRefs.current[s.id] = el
                        }}
                        className="discourse-editor"
                        value={s.body}
                        aria-label="Testo originale"
                        rows={idx === 0 ? 8 : 6}
                        placeholder={
                          isAscoltato
                            ? 'Scrivi i tuoi appunti su questo discorso…'
                            : s.kind === 'libera'
                              ? 'Scrivi liberamente. Poi in «Altro» puoi ordinare i blocchi con l’AI: introduzione, punti e conclusione.'
                              : s.kind === 'introduzione'
                                ? 'Apri con una domanda o una scrittura… es. Pr 14:12'
                                : 'Scrivi qui…'
                        }
                        onFocus={() => setActiveSectionId(s.id)}
                        onChange={(e) => {
                          setActiveSectionId(s.id)
                          patchSection(s.id, { body: e.target.value })
                        }}
                      />
                      {(s.body.trim() || (listening && captureSectionId === s.id && partial.trim())) && (
                        <>
                          <DiscourseLivePreview
                            text={
                              listening && captureSectionId === s.id && partial.trim()
                                ? `${s.body.trimEnd()}${s.body.trim() ? ' ' : ''}${partial.trim()}`
                                : s.body
                            }
                            onOpenRef={(ref, anchor) => {
                              setActiveSectionId(s.id)
                              scriptureAssistRef.current?.openRef(ref, anchor)
                            }}
                            emptyLabel=""
                          />
                          <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                            {transcriptScriptures(
                              listening && captureSectionId === s.id && partial.trim()
                                ? `${s.body.trimEnd()}${s.body.trim() ? ' ' : ''}${partial.trim()}`
                                : s.body,
                            )}
                          </div>
                        </>
                      )}
                      <SavedNote text="Blocco salvato automaticamente mentre scrivi." />
                    </div>
                      <details className="discourse-block-altro">
                        <summary>Altro per questo blocco: revisione e tagli</summary>
                        <div className="stack" style={{ marginTop: '0.6rem' }}>
                          {s.recordedDurationMs != null && s.minutes != null && s.recordedDurationMs > s.minutes * 60_000 && (
                            <div className="row">
                              <button type="button" className="btn secondary small" disabled={!online || analysisBusy || !(s.revision?.text || s.body).trim()}
                                onClick={() => void suggestTimingCuts(s)}>Suggerisci tagli</button>
                            </div>
                          )}
                          {timingAdvice?.sectionId === s.id && <p>{timingAdvice.text}</p>}
                          <label className="discourse-compare-select">Confronta la revisione con
                            <select value={view.compare ?? ''} onChange={(event) => setView({ compare: event.target.value === '' ? undefined : Number(event.target.value) })}>
                              <option value="">Solo revisione</option>
                              <option value={0}>Testo originale</option>
                            </select>
                          </label>
                          <div className="discourse-comparison" data-compare={view.compare === 0}>
                            {view.compare === 0 && (
                              <div className="stack discourse-comparison-result">
                                <strong>Testo originale</strong>
                                <p>{s.body.trim() || 'Ancora vuoto.'}</p>
                              </div>
                            )}
                    <div className="stack discourse-comparison-result discourse-version">
                      <strong>{s.revision?.source === 'local' ? 'Revisione locale' : 'Versione sistemata con AI'}</strong>
                      {s.revision?.text ? (
                        <>
                          <textarea
                            className="discourse-editor"
                            aria-label="Testo revisione modificabile"
                            rows={idx === 0 ? 8 : 6}
                            value={s.revision.text}
                            onFocus={() => setActiveSectionId(s.id)}
                            onChange={(e) => {
                              setActiveSectionId(s.id)
                              patchSection(s.id, {
                                revision: {
                                  ...s.revision!,
                                  text: e.target.value,
                                },
                              })
                            }}
                          />
                          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="button"
                              className="btn accent small"
                              disabled={captureSaving || !s.revision.text.trim()}
                              onClick={() => saveRevision(s.id)}
                            >
                              <Save size={14} /> Salva nel testo originale
                            </button>
                            <button
                              type="button"
                              className="btn secondary small"
                              disabled={polishBusy || listening || captureSaving || !!transcribeBusyId || structureBusy}
                              onClick={() => void runPolish(s.id)}
                            >
                              {polishBusy ? 'Sistemo…' : 'Sistema di nuovo'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="muted">Premi «Sistema ora» per confrontare la revisione, poi puoi modificarla e salvarla.</p>
                          <button
                            type="button"
                            className="btn secondary small"
                            disabled={polishBusy || listening || captureSaving || !!transcribeBusyId || structureBusy}
                            onClick={() => void runPolish(s.id)}
                          >
                            {polishBusy ? 'Sistemo…' : 'Sistema ora'}
                          </button>
                        </>
                      )}
                      {s.revision?.recordingId && <small>{recordings.find((item) => item.id === s.revision?.recordingId)?.title}</small>}
                    </div>
                          </div>
                        </div>
                      </details>
                    </>
                  )}
                  {mode === 'prova' && (
                    <div className="stack">
                      {(s.revision?.text || s.body).trim() ? (
                        <>
                          {s.revision?.text && <small className="muted">Versione sistemata</small>}
                          <p className="discourse-read-text">{s.revision?.text || s.body}</p>
                        </>
                      ) : (
                        <p className="muted">Blocco ancora vuoto. Scrivilo in «Scrivi».</p>
                      )}
                    </div>
                  )}
                  {mode === 'registra' && (
                    <>
                    <div className="stack discourse-comparison-result discourse-version">
                      <strong>Trascrizione audio</strong>
                      <details>
                        <summary>Lingua e importazione</summary>
                      <label className="field">
                        <span>Lingua della trascrizione</span>
                        <select value={transcriptLanguage} onChange={(event) => setTranscriptLanguage(event.target.value)}>
                          <option value="auto">Rileva automaticamente</option>
                          <option value="I">Italiano</option><option value="E">Inglese</option>
                          <option value="S">Spagnolo</option><option value="F">Francese</option>
                          <option value="D">Tedesco</option><option value="P">Portoghese</option>
                        </select>
                      </label>
                      <label className="field">
                        <span>{importing ? 'Importazione…' : 'Importa audio o video'}</span>
                        <input type="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.mp4,.webm,.ogg,.mov"
                          disabled={importing} onChange={(event) => {
                            const file = event.target.files?.[0]
                            event.target.value = ''
                            if (file) void importRecording(file, s.id)
                          }} />
                      </label>
                      </details>
                      {pageOf(
                        recordings.filter((item) => item.sectionId === s.id),
                        visibleRecordings[s.id] ?? 10,
                      ).visible.map((item) => renderRecording(item, false))}
                      <ShowMoreButton
                        remaining={
                          pageOf(
                            recordings.filter((item) => item.sectionId === s.id),
                            visibleRecordings[s.id] ?? 10,
                          ).remaining
                        }
                        label="Mostra altre registrazioni"
                        onShowMore={() =>
                          setVisibleRecordings((prev) => ({
                            ...prev,
                            [s.id]: (prev[s.id] ?? 10) + 10,
                          }))
                        }
                      />
                      {!recordings.some((item) => item.sectionId === s.id) && (
                        <p className="muted">{isAscoltato ? 'Tocca «Registra» per registrare il discorso: potrai trascrivere l’audio senza toccare gli appunti.' : 'Registra in questo blocco per trascrivere l’audio.'}</p>
                      )}
                    </div>

                      <details>
                        <summary>{isAscoltato ? 'Appunti del blocco' : 'Testo del blocco'}</summary>
                        <p className="discourse-read-text">{s.body.trim() || (isAscoltato ? 'Ancora vuoto. Scrivi i tuoi appunti in «Appunti».' : 'Ancora vuoto. Scrivilo in «Scrivi».')}</p>
                      </details>
                    </>
                  )}
                  </div>
                </div>
              )})}

              {listening && captureSectionId && (
                <div className="discourse-capture-bar" role="region" aria-label="Registrazione in corso">
                  <div>
                    <strong>
                      {capturePaused ? 'Registrazione in pausa' : 'Registrazione'} ·{' '}
                      {formatTime(captureSeconds)}
                    </strong>
                    {partial && !capturePaused && <p>{partial}</p>}
                  </div>
                  <div className="discourse-capture-actions">
                    <button
                      type="button"
                      className="btn secondary small"
                      aria-pressed={capturePaused}
                      onClick={toggleCapturePause}
                    >
                      {capturePaused ? <Play size={14} /> : <Pause size={14} />}{' '}
                      {capturePaused ? 'Riprendi' : 'Pausa'}
                    </button>
                    <button
                      type="button"
                      className="btn secondary small"
                      onClick={() => void cancelCapture()}
                    >
                      <X size={14} /> Annulla
                    </button>
                    <button type="button" className="btn danger small" onClick={() => toggleMic(captureSectionId)}>
                      <MicOff size={14} /> Ferma
                    </button>
                  </div>
                </div>
              )}
              {playId && playUrl && !listening && (
                <div className="discourse-capture-bar" role="region" aria-label="Lettore registrazione">
                  <video key={playUrl} ref={playerRef} src={playUrl} controls autoPlay playsInline
                    onLoadedMetadata={(event) => {
                      event.currentTarget.currentTime = requestedPlaybackTime.current
                      event.currentTarget.playbackRate = playbackRate
                    }}
                    style={{ width: '100%', minWidth: 0, maxHeight: recordings.find((item) => item.id === playId)?.mimeType.startsWith('video/') ? 180 : 54 }} />
                  <button type="button" className="btn secondary small" onClick={() => void playRecording(playId)}>Chiudi</button>
                </div>
              )}

              {mode === 'scrivi' && (
              <details className="discourse-altro">
                <summary>Altro: aiuto intelligente, salva come file ed elimina</summary>
              <AiSendNotice what="il testo di questo discorso, quando tocchi «Ordina i blocchi con l’AI» o «Sistema tutti i blocchi»," />
              <ExportAiConsent
                id="discorso-export-ai"
                checked={exportAiConsent}
                onChange={setExportAiConsent}
                what="il discorso"
              />
              <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.6rem' }}>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={structureBusy || polishBusy || listening || captureSaving || recordings.some((item) => item.sectionId) || sections.some((section) => section.recordedDurationMs != null || section.revision)}
                  title="Disponibile prima di registrare o revisionare i blocchi"
                  onClick={() => void runStructureAnalyze()}
                >
                  <ListTree size={16} />{' '}
                  {structureBusy ? 'Sto preparando…' : 'Ordina i blocchi con l’AI'}
                </button>
                <label className="row discourse-auto-label" title="Corregge grammatica e punteggiatura mentre detta">
                  <input
                    type="checkbox"
                    checked={livePolishOn}
                    onChange={(e) => setLivePolishOn(e.target.checked)}
                  />
                  Correggi mentre detto{livePolishBusy ? '…' : ''}
                </label>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={polishBusy || listening || captureSaving || !!transcribeBusyId || structureBusy}
                  onClick={() => void runPolish()}
                >
                  <Sparkles size={16} />{' '}
                  {polishBusy ? 'Sto preparando…' : 'Sistema tutti i blocchi'}
                </button>
                <button className="btn secondary" type="button" onClick={saveToQuaderno}>
                  <NotebookPen size={16} /> Quaderno
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={!!exportBusy}
                  onClick={() => void runExport('pdf')}
                >
                  <FileText size={16} /> {exportBusy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={!!exportBusy}
                  title="I popup dei versetti funzionano meglio in lettori come Apple Books o Thorium; altri possono ignorare lo script."
                  onClick={() => void runExport('epub')}
                >
                  <BookMarked size={16} /> {exportBusy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={!!exportBusy}
                  onClick={() => void runExport('txt')}
                >
                  <Download size={16} /> {exportBusy === 'txt' ? 'Sto preparando il TXT…' : 'Salva / condividi TXT'}
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => {
                    if (!note) return
                    void downloadDiscoursePreachOutline(
                      { ...note, sections, title: titleDraft || note.title },
                      language,
                    ).then((result) => setRecHint(result.message))
                      .catch(() => setRecHint('File non riuscito. Tocca di nuovo il pulsante per riprovare.'))
                  }}
                >
                  <Download size={16} /> Schema della predica
                </button>
                <button
                  className="btn danger"
                  type="button"
                  aria-label={`Elimina discorso ${note.title || ''}`}
                  onClick={async () => {
                    if (captureSectionId) return
                    const ok = await confirmInApp({
                      title: 'Eliminare questo discorso?',
                      message: `«${note.title || 'Discorso'}» verrà eliminato. Subito dopo potrai annullare per qualche secondo; in ogni caso resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni. Le registrazioni audio non vengono toccate.`,
                      confirmLabel: 'Elimina',
                      danger: true,
                    })
                    if (!ok) return
                    const before = useAppStore.getState()
                    const snapshot = { discourseNotes: before.discourseNotes, activeDiscourseId: before.activeDiscourseId, trash: before.trash }
                    removeNote(note.id)
                    showUndoToast('Discorso eliminato.', () => useAppStore.setState(snapshot))
                  }}
                >
                  <Trash2 size={16} /> Elimina discorso
                </button>
              </div>
              <p className="muted" style={{ margin: '0.6rem 0 0', fontSize: '0.85rem' }}>
                EPUB: i popup dei versetti funzionano meglio in Apple Books o Thorium; altri
                lettori possono mostrare solo il testo senza interazione.
              </p>
              </details>
              )}

              {mode === 'prova' && (
                <DiscourseTrialPanel note={note} sections={sections} recordings={recordings} />
              )}

              {recHint && <p className="muted" role="status" aria-live="polite">{recHint}</p>}
              {failedAction && (
                <ErrorRetry
                  message={failedAction.message}
                  onRetry={failedAction.retry}
                  busy={polishBusy || structureBusy || analysisBusy || Boolean(transcribeBusyId) || Boolean(exportBusy)}
                />
              )}
              {mode === 'registra' && iCloudAudioAvailable() && recordings.some((r) => !r.iCloudSyncedAt && !r.iCloudRemoteOnly) && (
                <div className="row" style={{ marginTop: '0.5rem' }}>
                  <button className="btn secondary small" type="button" onClick={() => void syncAllRecordingsToICloud()}>
                    <Cloud size={14} /> Carica audio locali su iCloud
                  </button>
                </div>
              )}
              {mode === 'registra' && listening && !isAscoltato && supportNote && micOk && (
                <p className="muted">{supportNote}</p>
              )}
              {polishHint && <p className="muted" role="status" aria-live="polite">{polishHint}</p>}
              {pendingStructure && pendingStructure.noteId === note.id && (
                <section
                  id="discourse-structure-preview"
                  className="panel"
                  aria-label="Anteprima struttura proposta"
                >
                  <h3>Blocchi proposti {pendingStructure.source === 'ai' ? 'dall’AI' : 'in locale'}</h3>
                  <p className="muted">
                    {pendingStructure.outWords}/{pendingStructure.inWords} parole conservate.
                    I blocchi che hai già restano finché non tocchi «Sostituisci i blocchi».
                    Con «Annulla» non cambia niente.
                  </p>
                  {pendingStructure.sections.map((section, index) => (
                    <div key={section.id || index}>
                      <strong>{section.title || SECTION_KIND_LABEL[section.kind]}</strong>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{section.body || '(vuoto)'}</p>
                    </div>
                  ))}
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn accent"
                      type="button"
                      onClick={() => {
                        persistSections(pendingStructure.sections)
                        setActiveSectionId(pendingStructure.sections[0]?.id || null)
                        setPendingStructure(null)
                        setPolishHint('Fatto: blocchi sostituiti con la struttura proposta. Puoi modificarli quando vuoi.')
                      }}
                    >
                      Sostituisci i blocchi
                    </button>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => {
                        setPendingStructure(null)
                        setPolishHint('Annullato: i blocchi che avevi restano come sono.')
                      }}
                    >
                      Annulla
                    </button>
                  </div>
                </section>
              )}
              {mode === 'registra' && listening && (
                <p className="muted">
                  {isAscoltato
                    ? 'Sto registrando solo l’audio: i tuoi appunti non vengono toccati. Tocca «Ferma» quando il discorso finisce.'
                    : online
                      ? 'Microfono attivo: testo automatico; pause corte → virgola, pause più lunghe → punto. Audio salvato in locale.'
                      : 'Senza rete: sto registrando l’audio sul telefono. Al termine riascoltalo o aspetta la rete per trascrivere.'}
                </p>
              )}

              {mode === 'registra' && recordings.some((item) => !sections.some((section) => section.id === item.sectionId)) && (
                <div className="stack">
                  <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <h3 style={{ margin: 0 }}>Registrazioni da collegare</h3>
                    {iCloudAudioAvailable() && (
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => void syncAllRecordingsToICloud()}
                      >
                        <Cloud size={14} /> Carica audio su iCloud
                      </button>
                    )}
                  </div>
                  {pageOf(
                    recordings.filter(
                      (item) => !sections.some((section) => section.id === item.sectionId),
                    ),
                    visibleRecordings.__unlinked ?? 10,
                  ).visible.map((item) => renderRecording(item, true))}
                  <ShowMoreButton
                    remaining={
                      pageOf(
                        recordings.filter(
                          (item) => !sections.some((section) => section.id === item.sectionId),
                        ),
                        visibleRecordings.__unlinked ?? 10,
                      ).remaining
                    }
                    label="Mostra altre registrazioni"
                    onShowMore={() =>
                      setVisibleRecordings((prev) => ({
                        ...prev,
                        __unlinked: (prev.__unlinked ?? 10) + 10,
                      }))
                    }
                  />
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="stack discourse-rail">
          {note && mode !== 'prova' && (
            <ScriptureAssist
              ref={scriptureAssistRef}
              text={scriptureLiveText}
              language={language}
              resetKey={note.id}
              autoOpenOnType
              onInsert={(snippet) => {
                const sid = activeSectionIdRef.current || sectionsRef.current[0]?.id
                if (!sid) return
                const cur = sectionsRef.current.find((s) => s.id === sid)?.body || ''
                const next = cur.trim() ? `${cur.trim()}\n\n${snippet}\n` : `${snippet}\n`
                patchSection(sid, { body: next })
              }}
            />
          )}

          {mode === 'scrivi' && !isAscoltato && ministryNotes.length > 0 && (
            <section className="panel discourse-side-compact">
              <h3>Da Ministero</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                Crea un discorso da una scheda già preparata.
              </p>
              <div className="list">
                {pageOf(ministryNotes, visibleMinistryNotes).visible.map((m) => (
                  <div className="list-item" key={m.id}>
                    <strong>{m.title}</strong>
                    <button
                      className="btn secondary small"
                      type="button"
                      style={{ marginTop: 6 }}
                      onClick={() => fromMinistry(m.id)}
                    >
                      Usa come discorso
                    </button>
                  </div>
                ))}
                <ShowMoreButton
                  remaining={pageOf(ministryNotes, visibleMinistryNotes).remaining}
                  label="Mostra altre schede"
                  onShowMore={() => setVisibleMinistryNotes((count) => count + 8)}
                />
              </div>
            </section>
          )}

          {mode === 'scrivi' && !isAscoltato && (
          <section className="panel discourse-side-compact">
            <details>
              <summary><strong>Bibbia senza rete</strong></summary>
            <p className="muted" style={{ marginTop: 0 }}>
              {offlineChapters}/{TOTAL_BIBLE_CHAPTERS} capitoli salvati sul telefono ·{' '}
              {getCachedChapterCount()} capitoli aperti di recente · {getCachedVerseCount()} versetti.
            </p>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn accent"
                type="button"
                disabled={packBusy || fullBusy || !online}
                onClick={() => void downloadFullBible()}
              >
                <Download size={16} />{' '}
                {fullBusy ? 'Scarico tutta…' : 'Scarica tutta la Bibbia'}
              </button>
              {fullBusy && (
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => fullAbortRef.current?.abort()}
                >
                  Interrompi
                </button>
              )}
              <button
                className="btn secondary"
                type="button"
                disabled={packBusy || fullBusy || !online}
                onClick={() => void downloadPack()}
              >
                <Download size={16} /> {packBusy ? 'Scarico…' : 'Solo pacchetto'}
              </button>
            </div>
            {!online && (
              <p className="network-need-hint" style={{ marginTop: '0.65rem' }}>
                Questa azione richiede internet (wol.jw.org).
              </p>
            )}
            {packMsg && <p className="muted">{packMsg}</p>}
            </details>
          </section>
          )}
        </aside>
      </div>
    </div>
  )
}
