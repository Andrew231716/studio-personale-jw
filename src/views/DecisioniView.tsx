import { useEffect, useMemo, useState } from 'react'
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileText,
  Footprints,
  Link2,
  NotebookPen,
  Plus,
  Scale,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { StepFlow, StepNav } from '../components/SimpleFlow'
import {
  DECISION_FLOW_STEPS,
  decisionStepAt,
  decisionStepIndex,
  type DecisionStep,
} from '../lib/simpleFlows'
import { ExpandableField } from '../components/ExpandableField'
import { JwSearch } from '../components/JwSearch'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { NarrateButton } from '../components/NarrateButton'
import { ProsConsEditor } from '../components/ProsConsEditor'
import { ScriptureAssist } from '../components/ScriptureAssist'
import { SectionProgress } from '../components/SectionProgress'
import { HowItWorks } from '../components/HowItWorks'
import { askAi, buildDecisionContext } from '../lib/ai'
import { bibleOpenUrl, parseScriptureLabel } from '../lib/bibleRefs'
import { DecisionGoalsPanel } from '../components/DecisionGoalsPanel'
import {
  canGenerateFollowUp,
  generateNextStepsAndConsequences,
  generateSituationPoint,
} from '../lib/decisionFollowUp'
import { extractGoalsFromPlan, goalsFromTitles, mergeGoals } from '../lib/decisionGoals'
import { analyzeDecisionLucidity } from '../lib/decisionLucidity'
import { exportSummaryEpub, exportSummaryPdf } from '../lib/exportStudy'
import { reviseSummaryForExport } from '../lib/exportRevise'
import { stripPrivateFromSummary } from '../lib/studySummary'
import { AiSendNotice, ExportPrivacyOptions } from '../components/AiSendNotice'
import { normalizeJwItalian } from '../lib/jwItalianTerms'
import { buildDecisionOnlySummary } from '../lib/studySummary'
import {
  buildDecisionRecap,
  DECISION_STEPS,
  decisionStatusLabel,
} from '../lib/studyMethod'
import { uid } from '../lib/id'
import { useAppStore } from '../store/useAppStore'
import type { JwResult, StudyResource } from '../types'
import { confirmInApp, showUndoToast } from '../components/confirmInApp'
import { BusyStatus, ErrorRetry, SavedNote } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

export function DecisioniView() {
  const decisions = useAppStore((s) => s.decisions)
  const topics = useAppStore((s) => s.topics)
  const activeDecisionId = useAppStore((s) => s.activeDecisionId)
  const addDecision = useAppStore((s) => s.addDecision)
  const updateDecision = useAppStore((s) => s.updateDecision)
  const removeDecision = useAppStore((s) => s.removeDecision)
  const setActiveDecision = useAppStore((s) => s.setActiveDecision)
  const recompute = useAppStore((s) => s.recomputeDecisionConclusion)
  const createTopic = useAppStore((s) => s.createTopic)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const setView = useAppStore((s) => s.setView)
  const searchLanding = useAppStore((s) => s.searchLanding)
  const language = useAppStore((s) => s.settings.language)
  const [title, setTitle] = useState('')
  const [scale, setScale] = useState<'piccola' | 'grande'>('piccola')
  const [aiText, setAiText] = useState('')
  const [busy, setBusy] = useState(false)
  const [lucidityBusy, setLucidityBusy] = useState(false)
  const [luciditySources, setLuciditySources] = useState<JwResult[]>([])
  const [statusHint, setStatusHint] = useState('')
  const [exportBusy, setExportBusy] = useState<'pdf' | 'epub' | null>(null)
  const [exportIncludePrivate, setExportIncludePrivate] = useState(false)
  const [exportAiConsent, setExportAiConsent] = useState(false)
  const [situationBusy, setSituationBusy] = useState(false)
  const [nextStepsBusy, setNextStepsBusy] = useState(false)
  const [failedAction, setFailedAction] = useState<{
    message: string
    retry: () => void
    area: 'export' | 'situazione' | 'passi' | 'ai' | 'lucidita'
  } | null>(null)
  const [newTopicTitle, setNewTopicTitle] = useState('')
  const [visibleDecisions, setVisibleDecisions] = useState(LIST_PAGE_SIZE)
  const [visibleAvailableTopics, setVisibleAvailableTopics] = useState(12)
  const [visibleResources, setVisibleResources] = useState(LIST_PAGE_SIZE)
  const [visibleLuciditySources, setVisibleLuciditySources] = useState(8)
  const [verseDraft, setVerseDraft] = useState('')
  const [materialFilter, setMaterialFilter] = useState<'tutti' | 'bible' | 'video' | 'article'>('tutti')
  // 12 · Decisioni a passi: un passo alla volta, tutto raggiungibile dai passi in alto.
  const [stepPick, setStepPick] = useState<{ decisionId: string; step: DecisionStep } | null>(null)
  // Proposta AI in attesa: sostituisce il testo attuale solo se Andrea
  // tocca «Sostituisci». Con «Annulla» non cambia niente.
  const [pendingAi, setPendingAi] = useState<{
    decisionId: string
    title: string
    text: string
    note?: string
    apply: () => void
  } | null>(null)

  const decision = useMemo(
    () => decisions.find((d) => d.id === activeDecisionId) || decisions[0] || null,
    [decisions, activeDecisionId],
  )

  // Dalla ricerca globale: apri il passo dove sta il contenuto cercato.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (
    searchLanding?.kind === 'decisione' &&
    searchLanding.decisionStep &&
    searchLanding.request !== handledLanding
  ) {
    setHandledLanding(searchLanding.request)
    setStepPick({ decisionId: searchLanding.id, step: searchLanding.decisionStep })
    setVisibleDecisions(Number.MAX_SAFE_INTEGER)
  }

  useEffect(() => {
    setLuciditySources([])
    setAiText('')
    setStatusHint('')
    setFailedAction(null)
    setPendingAi(null)
  }, [decision?.id])

  const linkedIds = useMemo(
    () => decision?.linkedTopicIds || [],
    [decision?.linkedTopicIds],
  )
  const linkedTopics = useMemo(
    () => topics.filter((t) => linkedIds.includes(t.id)),
    [topics, linkedIds],
  )
  const availableTopics = useMemo(
    () => topics.filter((t) => !linkedIds.includes(t.id)),
    [topics, linkedIds],
  )

  const filteredResources = useMemo(() => {
    const list = decision?.relatedResources || []
    if (materialFilter === 'tutti') return list
    if (materialFilter === 'bible') {
      return list.filter((r) => r.kind === 'bible' || Boolean(r.bible))
    }
    if (materialFilter === 'video') return list.filter((r) => r.kind === 'video')
    return list.filter((r) => r.kind !== 'video' && r.kind !== 'bible' && !r.bible)
  }, [decision?.relatedResources, materialFilter])

  const recapInput = useMemo(() => {
    if (!decision) return null
    return {
      title: decision.title,
      scale: decision.scale,
      status: decision.status,
      context: decision.context,
      chosenDecision: decision.chosenDecision,
      honestMotivations: decision.honestMotivations,
      conclusion: decision.conclusion,
      lucidityAnalysis: decision.lucidityAnalysis,
      prayerNotes: decision.prayerNotes,
      priorities: decision.priorities || [],
      pros: decision.pros || [],
      cons: decision.cons || [],
      linkedTopicsCount: linkedTopics.length,
      materialsCount: (decision.relatedResources || []).length,
    }
  }, [decision, linkedTopics.length])

  const recap = useMemo(
    () => (recapInput ? buildDecisionRecap(recapInput) : null),
    [recapInput],
  )

  async function exportDecision(kind: 'pdf' | 'epub') {
    if (!decision || exportBusy) return
    setFailedAction(null)
    setExportBusy(kind)
    setStatusHint('Preparo il file sul telefono: la decisione resta come hai scritto…')
    try {
      const built = buildDecisionOnlySummary(decision)
      // Parti private fuori dal file salvo scelta esplicita; revisione
      // solo nella copia per il file, invio AI solo con consenso:
      // la decisione salvata non viene mai modificata dall'export.
      const draft = exportIncludePrivate ? built : stripPrivateFromSummary(built)
      const { summary, meta } = await reviseSummaryForExport(
        draft,
        'decisione',
        language,
        { aiConsent: exportAiConsent },
      )
      const result = kind === 'pdf'
        ? await exportSummaryPdf(summary, { includePrivate: exportIncludePrivate })
        : await exportSummaryEpub(summary, { includePrivate: exportIncludePrivate })
      setStatusHint(
        result.cancelled
          ? `${result.message} La decisione resta come hai scritto.`
          : `${meta.message} ${result.message}`,
      )
    } catch (e) {
      setStatusHint('')
      setFailedAction({
        message: toSimpleError(e, `File ${kind.toUpperCase()} non riuscito. I tuoi dati restano come sono.`),
        retry: () => void exportDecision(kind),
        area: 'export',
      })
    } finally {
      setExportBusy(null)
    }
  }

  function proposeAiReplacement(
    title: string,
    currentText: string | undefined,
    proposedText: string,
    apply: () => void,
    note?: string,
  ) {
    if (!decision) return
    if (!currentText?.trim()) {
      // Campo vuoto: non si perde niente, si può inserire subito.
      apply()
      return
    }
    setPendingAi({ decisionId: decision.id, title, text: proposedText, note, apply })
    requestAnimationFrame(() => {
      document
        .getElementById('decision-ai-preview')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  async function runSituationPoint() {
    if (!decision || situationBusy) return
    setSituationBusy(true)
    setFailedAction(null)
    try {
      const text = await generateSituationPoint({ decision, linkedTopics })
      proposeAiReplacement('Riassunto della situazione', decision.conclusionsSummary, text, () => {
        updateDecision(decision.id, { conclusionsSummary: text })
        requestAnimationFrame(() => {
          document
            .getElementById('decision-conclusions')
            ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        })
      })
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Riassunto non riuscito. Riprova tra poco.'),
        retry: () => void runSituationPoint(),
        area: 'situazione',
      })
    } finally {
      setSituationBusy(false)
    }
  }

  async function runNextStepsPlan() {
    if (!decision || nextStepsBusy) return
    setNextStepsBusy(true)
    setFailedAction(null)
    try {
      const text = await generateNextStepsAndConsequences({ decision, linkedTopics })
      const imported = goalsFromTitles(extractGoalsFromPlan(text))
      proposeAiReplacement(
        'Prossimi passi',
        decision.nextStepsPlan,
        text,
        () => {
          updateDecision(decision.id, {
            nextStepsPlan: text,
            goals: mergeGoals(decision.goals, imported),
          })
          requestAnimationFrame(() => {
            document
              .getElementById('decision-next-steps')
              ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          })
        },
        'Se sostituisci, aggiungo anche gli obiettivi ricavati dai passi, senza togliere quelli che hai già.',
      )
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Passi successivi non riusciti. Riprova tra poco.'),
        retry: () => void runNextStepsPlan(),
        area: 'passi',
      })
    } finally {
      setNextStepsBusy(false)
    }
  }

  const isDecided = decision?.status === 'decisa'
  // Una decisione già presa si apre sulla Conclusione; una nuova dalla Scelta.
  const step: DecisionStep =
    decision && stepPick?.decisionId === decision.id
      ? stepPick.step
      : isDecided
        ? 'conclusione'
        : 'scelta'
  const stepIndex = decisionStepIndex(step)
  function goStep(next: DecisionStep) {
    if (decision) setStepPick({ decisionId: decision.id, step: next })
    requestAnimationFrame(() =>
      document.getElementById('decision-step-top')?.scrollIntoView({ block: 'start' }),
    )
  }

  function linkTopic(topicId: string) {
    if (!decision) return
    if (linkedIds.includes(topicId)) return
    updateDecision(decision.id, { linkedTopicIds: [...linkedIds, topicId] })
  }

  function unlinkTopic(topicId: string) {
    if (!decision) return
    updateDecision(decision.id, {
      linkedTopicIds: linkedIds.filter((id) => id !== topicId),
    })
  }

  function createAndLinkTopic() {
    if (!decision || !newTopicTitle.trim()) return
    const id = createTopic(
      newTopicTitle.trim(),
      `Collegato alla decisione: ${decision.title}`,
    )
    linkTopic(id)
    setNewTopicTitle('')
    setStatusHint('Argomento creato e collegato a questa decisione. Lo trovi nel Quaderno.')
  }

  function addResource(res: StudyResource) {
    if (!decision) return
    const exists = decision.relatedResources.some(
      (r) =>
        r.id === res.id ||
        (r.url && res.url && r.url === res.url) ||
        (r.bible && res.bible && r.bible === res.bible),
    )
    if (exists) {
      setStatusHint('Questo materiale è già collegato alla decisione.')
      return
    }
    updateDecision(decision.id, {
      relatedResources: [res, ...decision.relatedResources],
    })
    setStatusHint(`Materiale collegato: ${res.title}`)
  }

  function removeResource(id: string) {
    if (!decision) return
    const before = decision.relatedResources
    const removed = before.find((r) => r.id === id)
    updateDecision(decision.id, {
      relatedResources: before.filter((r) => r.id !== id),
    })
    showUndoToast(
      removed ? `Materiale «${removed.title}» scollegato.` : 'Materiale scollegato.',
      () => updateDecision(decision.id, { relatedResources: before }),
    )
  }

  function addVerse() {
    if (!decision || !verseDraft.trim()) return
    const parsed = parseScriptureLabel(verseDraft)
    const bible = parsed.bible
    const label = verseDraft.trim()
    addResource({
      id: uid('verse'),
      title: label,
      url: bible ? bibleOpenUrl(bible, language) : `https://www.jw.org/finder?prefer=lang&wtlocale=${language}&q=${encodeURIComponent(label)}`,
      kind: 'bible',
      bible,
      notes: 'Scrittura che aiuta a scegliere',
    })
    setVerseDraft('')
  }

  async function askDecisionAi() {
    if (!decision || busy) return
    setBusy(true)
    setFailedAction(null)
    const prompt =
      'Elabora i miei pensieri su questa decisione. Usa gli argomenti di studio collegati e i materiali jw.org (articoli, video, scritture) già elencati. Proponi una lettura dei pro/contro e delle priorità, e una conclusione prudente. Non inventare articoli o Scritture non presenti nel contesto.'
    const context = buildDecisionContext(
      decision,
      [],
      linkedTopics.map((t) => ({
        title: t.title,
        interest: t.interest,
        status: t.status,
      })),
    )
    try {
      const allowedUrls = [
        ...(decision.relatedResources || []).map((r) => r.url).filter(Boolean),
        ...linkedTopics.flatMap((t) => t.resources.map((r) => r.url).filter(Boolean)),
      ]
      const answer = await askAi({ prompt, context, allowedUrls })
      proposeAiReplacement('Elaborazione AI', decision.aiElaboration, answer, () => {
        setAiText(answer)
        updateDecision(decision.id, { aiElaboration: answer })
      })
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Elaborazione AI non riuscita. Riprova tra poco.'),
        retry: () => void askDecisionAi(),
        area: 'ai',
      })
    } finally {
      setBusy(false)
    }
  }

  async function runLucidityAnalysis() {
    if (!decision || lucidityBusy) return
    setLucidityBusy(true)
    setFailedAction(null)
    try {
      const { analysis, sources } = await analyzeDecisionLucidity({
        decision,
        language,
        linkedTopics,
      })
      proposeAiReplacement('Analisi di lucidità', decision.lucidityAnalysis, analysis, () => {
        setLuciditySources(sources)
        updateDecision(decision.id, {
          lucidityAnalysis: analysis,
          lucidityAnalyzedAt: new Date().toISOString(),
          // L’analisi valuta la scelta: resta in valutazione finché non la segni come decisa.
          status: decision.status === 'decisa' ? 'decisa' : 'in_valutazione',
        })
        setStatusHint('')
        requestAnimationFrame(() => {
          document
            .getElementById('decision-lucidity-result')
            ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        })
      })
    } catch (e) {
      setFailedAction({
        message: toSimpleError(e, 'Analisi non riuscita. Riprova tra poco.'),
        retry: () => void runLucidityAnalysis(),
        area: 'lucidita',
      })
    } finally {
      setLucidityBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title">Decisioni</h1>
      </div>
      <SectionProgress section="decisioni" />
      <div className="split split-aside-main">
      <div className="stack">
        <details className="panel decision-fold" open={!decision}>
          <summary className="decision-fold-summary">
            Le tue decisioni{decisions.length ? ` (${decisions.length})` : ''} · Nuova decisione
          </summary>
          <div className="decision-fold-body stack">
          <h2>Decisioni</h2>
          <p className="muted">
            Scrivi la scelta. Poi guarda pro e contro con calma, con scritture e
            materiale di jw.org.
          </p>
          <HowItWorks
            steps={[
              'Scrivi la scelta da valutare, per esempio «Accettare un nuovo impegno».',
              'Aggiungi pro, contro e scritture che ti aiutano.',
              'Quando sei pronto, scrivi la conclusione. Puoi rivederla più avanti.',
            ]}
          />
          <div className="field">
            <label htmlFor="decision-new">Quale scelta vuoi valutare?</label>
            <input
              id="decision-new"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Es. Accettare un nuovo impegno"
            />
          </div>
          <div className="field">
            <label htmlFor="decision-new-scale">Importanza</label>
            <select id="decision-new-scale" value={scale} onChange={(e) => setScale(e.target.value as typeof scale)}>
              <option value="piccola">Piccola — scelta di tutti i giorni</option>
              <option value="grande">Grande — conseguenze importanti</option>
            </select>
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
              Piccola: cose pratiche di oggi/settimana. Grande: famiglia, congregazione, ministero,
              salute o scelte che restano a lungo.
            </p>
          </div>
          <button
            className="btn"
            type="button"
            disabled={!title.trim()}
            onClick={() => {
              if (!title.trim()) return
              addDecision(title, scale)
              setTitle('')
            }}
          >
            Inizia a valutare
          </button>
          <div className="list" style={{ marginTop: '1rem' }}>
            {pageOf(decisions, visibleDecisions).visible.map((d) => (
              <div
                key={d.id}
                id={`studio-search-decisione-elenco-${d.id}`}
                className={`list-item ${decision?.id === d.id ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => setActiveDecision(d.id)}
                onKeyDown={(e) => e.key === 'Enter' && setActiveDecision(d.id)}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{d.title}</strong>
                  <span className="badge">
                    {d.scale === 'grande' ? 'Importanza grande' : 'Importanza piccola'} ·{' '}
                    {d.status === 'decisa'
                      ? 'Decisa'
                      : d.status === 'in_valutazione'
                        ? 'In valutazione'
                        : 'Aperta'}
                  </span>
                </div>
                {(d.linkedTopicIds?.length || 0) > 0 && (
                  <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                    {d.linkedTopicIds?.length} argoment
                    {d.linkedTopicIds?.length === 1 ? 'o' : 'i'} collegat
                    {d.linkedTopicIds?.length === 1 ? 'o' : 'i'}
                  </p>
                )}
              </div>
            ))}
            {decisions.length === 0 && <div className="empty">Nessuna decisione ancora.</div>}
            <ShowMoreButton
              remaining={pageOf(decisions, visibleDecisions).remaining}
              label="Mostra altre decisioni"
              onShowMore={() => setVisibleDecisions((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
          </div>
        </details>

        <details className="panel decision-fold">
          <summary className="decision-fold-summary">Passi con l’aiuto di jw.org</summary>
          <div className="decision-fold-body">
          <div className="steps">
            {DECISION_STEPS.map((s, i) => (
              <div className="step" key={s.id}>
                <div className="step-num">{i + 1}</div>
                <div>
                  <strong>{s.title}</strong>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                    {s.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
          </div>
        </details>
      </div>

      <div className="stack" id={decision ? `studio-search-decisione-${decision.id}` : undefined} tabIndex={-1}>
        {!decision ? (
          <div className="panel empty">Seleziona o crea una decisione.</div>
        ) : (
          <>
            <div id="decision-step-top" className="study-jump" tabIndex={-1}>
              <StepFlow
                steps={DECISION_FLOW_STEPS}
                current={stepIndex + 1}
                onSelect={(number) => goStep(decisionStepAt(number - 1))}
                ariaLabel="Passi della decisione"
              />
              <p className="muted step-hint">
                Passo {stepIndex + 1} di {DECISION_FLOW_STEPS.length} ·{' '}
                {DECISION_FLOW_STEPS[stepIndex].hint}
              </p>
              <BusyStatus
                message={
                  exportBusy
                    ? `Sto preparando il file ${exportBusy.toUpperCase()}…`
                    : busy || situationBusy || nextStepsBusy || lucidityBusy
                      ? 'Sto preparando con l’AI… Aspetta un momento.'
                      : ''
                }
              />
              {pendingAi && pendingAi.decisionId === decision.id && (
                <section
                  id="decision-ai-preview"
                  className="panel"
                  aria-label={`Anteprima ${pendingAi.title}`}
                  style={{ marginTop: '0.75rem' }}
                >
                  <h3>{pendingAi.title}: testo proposto dall’AI</h3>
                  <p className="muted">
                    Leggilo con calma: il testo che hai già resta finché non tocchi
                    «Sostituisci». Con «Annulla» non cambia niente.
                  </p>
                  <p style={{ whiteSpace: 'pre-wrap' }}>{pendingAi.text}</p>
                  {pendingAi.note && <p className="muted">{pendingAi.note}</p>}
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn accent"
                      type="button"
                      onClick={() => {
                        pendingAi.apply()
                        setPendingAi(null)
                        setStatusHint('Fatto: ho sostituito il testo con quello proposto.')
                      }}
                    >
                      Sostituisci
                    </button>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => {
                        setPendingAi(null)
                        setStatusHint('Annullato: il testo che avevi resta com’era.')
                      }}
                    >
                      Annulla
                    </button>
                  </div>
                </section>
              )}
              {statusHint && step !== 'conclusione' && (
                <p className="muted" role="status" aria-live="polite" style={{ margin: '0.5rem 0 0' }}>
                  {statusHint}
                </p>
              )}
              {failedAction?.area === 'export' && (
                <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={Boolean(exportBusy)} />
              )}
              <SavedNote text="I campi di testo si salvano con «Salva» quando li chiudi (se chiudi senza salvare, ti chiedo prima cosa farne). Gli altri campi si salvano mentre li cambi." />
            </div>
            {isDecided && step === 'conclusione' && (
              <>
                <section className="panel decision-final-panel">
                  <div className="section-head">
                    <div>
                      <p className="section-kicker">Decisione presa</p>
                      <ExpandableField
                        label="Titolo decisione"
                        value={decision.title}
                        onChange={(value) => updateDecision(decision.id, { title: value })}
                        rows={1}
                      />
                      <p className="lede">
                        Puoi ancora modificare la scelta. I dettagli del percorso sono sotto, in un
                        solo pannello.
                      </p>
                      <ExportPrivacyOptions
                        idPrefix="decisione-decisa"
                        what="questa decisione"
                        privateWhat="le tue motivazioni oneste, i tuoi appunti di preghiera, le analisi personali e le conclusioni personali"
                        includePrivate={exportIncludePrivate}
                        onIncludePrivate={setExportIncludePrivate}
                        aiConsent={exportAiConsent}
                        onAiConsent={setExportAiConsent}
                      />
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                      <span className="badge">
                        <CheckCircle2 size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        Decisa
                      </span>
                      <AltroMenu ariaLabel="Altro: altre azioni per questa decisione">
                      <button
                        type="button"
                        disabled={!!exportBusy}
                        onClick={() => void exportDecision('pdf')}
                      >
                        <FileText size={14} /> {exportBusy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
                      </button>
                      <button
                        type="button"
                        disabled={!!exportBusy}
                        onClick={() => void exportDecision('epub')}
                      >
                        <BookMarked size={14} /> {exportBusy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateDecision(decision.id, { status: 'in_valutazione' })
                          setStatusHint('Rimessa in valutazione.')
                        }}
                      >
                        Riapri decisione
                      </button>
                      <button
                        className="danger"
                        type="button"
                        onClick={async () => {
                          const ok = await confirmInApp({
                            title: 'Eliminare questa decisione?',
                            message: `«${decision.title}» verrà eliminata, con obiettivi e analisi. Resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni: puoi ripristinarla.`,
                            confirmLabel: 'Elimina',
                            danger: true,
                          })
                          if (!ok) return
                          const before = useAppStore.getState()
                          const snapshot = { decisions: before.decisions, activeDecisionId: before.activeDecisionId, trash: before.trash }
                          removeDecision(decision.id)
                          showUndoToast('Decisione eliminata.', () => useAppStore.setState(snapshot))
                        }}
                      >
                        Elimina decisione
                      </button>
                                          </AltroMenu>
                    </div>
                  </div>
                  <ExpandableField
                    label="Decisione presa (modificabile)"
                    value={decision.chosenDecision || ''}
                    onChange={(value) =>
                      updateDecision(decision.id, {
                        chosenDecision: value,
                        status: value.trim() ? 'decisa' : 'in_valutazione',
                      })
                    }
                    placeholder="Es. Ho deciso di…"
                    rows={3}
                  />
                  <ExpandableField
                    label="Motivazioni oneste"
                    value={decision.honestMotivations || ''}
                    onChange={(value) =>
                      updateDecision(decision.id, { honestMotivations: value })
                    }
                    rows={5}
                  />
                </section>

                <section className="panel decision-final-panel" id="decision-conclusions">
                  <div className="section-head">
                    <div>
                      <p className="section-kicker">Conclusione</p>
                      <h3>Riassunto della decisione presa</h3>
                    </div>
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={situationBusy || !canGenerateFollowUp(decision)}
                      onClick={() => void runSituationPoint()}
                    >
                      <Sparkles size={16} />
                      {situationBusy ? 'Sto preparando…' : 'Riassumi la decisione'}
                    </button>
                  </div>
                  <AiSendNotice what="il contenuto di questa decisione (scelta, motivazioni oneste, pro e contro, conclusione e preghiera), quando tocchi il pulsante qui sopra," />
                  <ExpandableField
                    label="Riassunto della decisione presa"
                    value={decision.conclusionsSummary || ''}
                    onChange={(value) =>
                      updateDecision(decision.id, { conclusionsSummary: value })
                    }
                    rows={10}
                    narrate
                  />
                  {failedAction?.area === 'situazione' && (
                    <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={situationBusy} />
                  )}
                  {!canGenerateFollowUp(decision) && (
                    <p className="muted" style={{ margin: '0.55rem 0 0' }}>
                      Per generare il riassunto serve prima qualche dato: scelta, motivazioni, pro/contro o conclusione.
                    </p>
                  )}
                </section>

                <section className="panel decision-final-panel" id="decision-next-steps">
                  <div className="section-head">
                    <div>
                      <p className="section-kicker">Dopo la decisione</p>
                      <h3>Passi e conseguenze</h3>
                    </div>
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={nextStepsBusy || !canGenerateFollowUp(decision)}
                      onClick={() => void runNextStepsPlan()}
                    >
                      <Footprints size={16} />
                      {nextStepsBusy ? 'Sto preparando…' : 'Passi e conseguenze'}
                    </button>
                  </div>
                  <AiSendNotice what="il contenuto di questa decisione (scelta, motivazioni oneste, pro e contro, conclusione e preghiera), quando tocchi il pulsante qui sopra," />
                  <ExpandableField
                    label="Passi successivi e conseguenze"
                    value={decision.nextStepsPlan || ''}
                    onChange={(value) => updateDecision(decision.id, { nextStepsPlan: value })}
                    rows={10}
                    narrate
                  />
                  {failedAction?.area === 'passi' && (
                    <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={nextStepsBusy} />
                  )}
                </section>

                <DecisionGoalsPanel
                  decision={decision}
                  highlighted
                  onChange={(goals) => updateDecision(decision.id, { goals })}
                />
              </>
            )}

            {!isDecided && step === 'scelta' && (
            <section className="panel" id="dec-contesto">
              <div className="section-head">
                <h2 style={{ margin: 0 }}>Dettaglio decisione</h2>
                <label className="field">
                  <span>Data per rivedere la decisione</span>
                  <input type="date" value={decision.reviewDate || ''}
                    onChange={(event) => updateDecision(decision.id, { reviewDate: event.target.value })} />
                </label>
                <AltroMenu ariaLabel="Altro: altre azioni per questa decisione">
                <button type="button" onClick={() => setView('obiettiviDecisioni')}>
                  Apri obiettivi della decisione
                </button>
                  <button
                    type="button"
                    disabled={!!exportBusy}
                    onClick={() => void exportDecision('pdf')}
                  >
                    <FileText size={14} /> {exportBusy === 'pdf' ? 'Sto preparando il PDF…' : 'Salva / condividi PDF'}
                  </button>
                  <button
                    type="button"
                    disabled={!!exportBusy}
                    onClick={() => void exportDecision('epub')}
                  >
                    <BookMarked size={14} /> {exportBusy === 'epub' ? 'Sto preparando l’EPUB…' : 'Salva / condividi EPUB'}
                  </button>
                  <button
                    className="danger"
                    type="button"
                    onClick={async () => {
                      const ok = await confirmInApp({
                        title: 'Eliminare questa decisione?',
                        message: `«${decision.title}» verrà eliminata, con obiettivi e analisi. Resta nel Cestino (Impostazioni → I tuoi dati) per 30 giorni: puoi ripristinarla.`,
                        confirmLabel: 'Elimina',
                        danger: true,
                      })
                      if (!ok) return
                      const before = useAppStore.getState()
                      const snapshot = { decisions: before.decisions, activeDecisionId: before.activeDecisionId, trash: before.trash }
                      removeDecision(decision.id)
                      showUndoToast('Decisione eliminata.', () => useAppStore.setState(snapshot))
                    }}
                  >
                    Elimina decisione
                  </button>
                                </AltroMenu>
              </div>
              <ExportPrivacyOptions
                idPrefix="decisione"
                what="questa decisione"
                privateWhat="le tue motivazioni oneste, i tuoi appunti di preghiera, le analisi personali e le conclusioni personali"
                includePrivate={exportIncludePrivate}
                onIncludePrivate={setExportIncludePrivate}
                aiConsent={exportAiConsent}
                onAiConsent={setExportAiConsent}
              />
              <ExpandableField
                label="Titolo"
                value={decision.title}
                onChange={(value) => updateDecision(decision.id, { title: value })}
                rows={1}
              />
              <ExpandableField
                label="Contesto"
                value={decision.context}
                onChange={(value) => updateDecision(decision.id, { context: value })}
                placeholder="Cosa sto decidendo e perché ora? Es. Giacomo 1:5"
              />
              <ScriptureAssist
                text={`${decision.context}\n${decision.prayerNotes}\n${decision.chosenDecision || ''}`}
                language={language}
                onInsert={(snippet) =>
                  updateDecision(decision.id, {
                    context: decision.context.trim()
                      ? `${decision.context.trim()}\n\n${snippet}`
                      : snippet,
                  })
                }
              />
              <ExpandableField
                label="Appunti di preghiera"
                value={decision.prayerNotes}
                onChange={(value) => updateDecision(decision.id, { prayerNotes: value })}
              />
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="decision-scale">Importanza della decisione</label>
                  <select
                    id="decision-scale"
                    value={decision.scale}
                    onChange={(e) =>
                      updateDecision(decision.id, {
                        scale: e.target.value as typeof decision.scale,
                      })
                    }
                  >
                    <option value="piccola">Piccola — scelta di tutti i giorni</option>
                    <option value="grande">Grande — conseguenze importanti</option>
                  </select>
                  <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
                    Serve solo a ricordarti quanto pesa la scelta. Non cambia i calcoli: ti aiuta a
                    dare il giusto tempo a preghiera, studio e consiglio.
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="decision-status">Stato</label>
                  <select
                    id="decision-status"
                    value={decision.status}
                    onChange={(e) =>
                      updateDecision(decision.id, {
                        status: e.target.value as typeof decision.status,
                      })
                    }
                  >
                    <option value="aperta">Aperta</option>
                    <option value="in_valutazione">In valutazione</option>
                    <option value="decisa">Decisa</option>
                  </select>
                </div>
              </div>
            </section>
            )}

            {isDecided && step === 'scelta' && (
              <section className="panel">
                <ExpandableField
                  label="Contesto"
                  value={decision.context}
                  onChange={(value) => updateDecision(decision.id, { context: value })}
                />
                <ExpandableField
                  label="Appunti di preghiera"
                  value={decision.prayerNotes}
                  onChange={(value) => updateDecision(decision.id, { prayerNotes: value })}
                />
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="decision-scale-decided">Importanza</label>
                    <select
                      id="decision-scale-decided"
                      value={decision.scale}
                      onChange={(e) =>
                        updateDecision(decision.id, {
                          scale: e.target.value as typeof decision.scale,
                        })
                      }
                    >
                      <option value="piccola">Piccola — scelta di tutti i giorni</option>
                      <option value="grande">Grande — conseguenze importanti</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="decision-status-decided">Stato</label>
                    <select
                      id="decision-status-decided"
                      value={decision.status}
                      onChange={(e) =>
                        updateDecision(decision.id, {
                          status: e.target.value as typeof decision.status,
                        })
                      }
                    >
                      <option value="aperta">Aperta</option>
                      <option value="in_valutazione">In valutazione</option>
                      <option value="decisa">Decisa</option>
                    </select>
                  </div>
                </div>
              </section>
            )}

            {recap && step === 'conclusione' && (
              <section className="panel" id="decision-recap">
                <div className="section-head">
                  <div>
                    <p className="section-kicker">Riepilogo</p>
                    <h3>
                      <span className="row" style={{ gap: 8 }}>
                        <ClipboardList size={18} /> A che punto sono
                      </span>
                    </h3>
                    <p className="lede">
                      Uno sguardo rapido su stato, scelta, priorità e quanto hai già messo nero
                      su bianco.
                    </p>
                  </div>
                  <span className="badge">{decisionStatusLabel(decision.status)}</span>
                </div>
                <ul className="recap-list">
                  {recap.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {(decision.chosenDecision || '').trim() && (
                  <div className="focus-strip" style={{ marginTop: '0.75rem' }}>
                    <p className="section-kicker" style={{ margin: 0 }}>
                      Decisione presa
                    </p>
                    <strong style={{ display: 'block', marginTop: '0.25rem' }}>
                      {normalizeJwItalian(decision.chosenDecision || '')}
                    </strong>
                  </div>
                )}
              </section>
            )}

            {step === 'materiale' && (
            <section className="panel" id="dec-argomenti">
              <div className="section-head">
                <div>
                  <h3>
                    <span className="row" style={{ gap: 8 }}>
                      <Link2 size={18} /> Argomenti di studio
                    </span>
                  </h3>
                  <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                    Collega uno o più argomenti che stai studiando, oppure creane uno nuovo come base
                    per decidere.
                  </p>
                </div>
              </div>

              <div className="list">
                {linkedTopics.map((t) => (
                  <div className="list-item" key={t.id}>
                    <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{t.title}</strong>
                        <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                          <span className="badge">{t.status.replace('_', ' ')}</span>
                          {t.interest && (
                            <span className="muted" style={{ fontSize: '0.85rem' }}>
                              {t.interest.slice(0, 100)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        <button
                          className="btn secondary small"
                          type="button"
                          onClick={() => {
                            setActiveTopic(t.id)
                            setView('studio')
                          }}
                        >
                          <NotebookPen size={14} /> Quaderno
                        </button>
                        <button
                          className="btn secondary small"
                          type="button"
                          onClick={() => unlinkTopic(t.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {linkedTopics.length === 0 && (
                  <div className="empty">Nessun argomento collegato ancora.</div>
                )}
              </div>

              {availableTopics.length > 0 && (
                <div className="field" style={{ marginTop: '0.85rem' }}>
                  <span className="field-label" id="decision-link-topic-label">Collega un argomento esistente</span>
                  <div className="chip-row" role="group" aria-labelledby="decision-link-topic-label">
                    {pageOf(availableTopics, visibleAvailableTopics).visible.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className="chip"
                        onClick={() => linkTopic(t.id)}
                      >
                        + {t.title}
                      </button>
                    ))}
                    <ShowMoreButton
                      remaining={pageOf(availableTopics, visibleAvailableTopics).remaining}
                      label="Mostra altri argomenti"
                      onShowMore={() => setVisibleAvailableTopics((count) => count + 12)}
                    />
                  </div>
                </div>
              )}

              <div className="field" style={{ marginTop: '0.5rem', marginBottom: 0 }}>
                <label htmlFor="decision-new-topic">Nuovo argomento per questa decisione</label>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <input
                    id="decision-new-topic"
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="Es. Equilibrio ministero e famiglia"
                    onKeyDown={(e) => e.key === 'Enter' && createAndLinkTopic()}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={!newTopicTitle.trim()}
                    onClick={createAndLinkTopic}
                  >
                    <Plus size={16} /> Crea e collega
                  </button>
                </div>
              </div>
            </section>
            )}

            {step === 'procontro' && (
              <>
            <section className="panel" id="dec-priorita">
              <h3>Priorità</h3>
              <div className="stack">
                {decision.priorities.map((p, idx) => (
                  <div className="list-item" key={p.id}>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button
                        className="btn discreto danger small"
                        type="button"
                        aria-label={`Elimina priorità ${idx + 1}`}
                        onClick={() =>
                          updateDecision(decision.id, {
                            priorities: decision.priorities.filter((x) => x.id !== p.id),
                          })
                        }
                      >
                        <Trash2 size={14} /> Elimina priorità
                      </button>
                    </div>
                    <ExpandableField
                      label={`Priorità ${idx + 1}`}
                      value={p.label}
                      onChange={(value) =>
                        updateDecision(decision.id, {
                          priorities: decision.priorities.map((x) =>
                            x.id === p.id ? { ...x, label: value } : x,
                          ),
                        })
                      }
                    />
                    <div className="slider-row">
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={p.weight}
                        onChange={(e) =>
                          updateDecision(decision.id, {
                            priorities: decision.priorities.map((x) =>
                              x.id === p.id ? { ...x, weight: Number(e.target.value) } : x,
                            ),
                          })
                        }
                      />
                      <strong>{p.weight}/10</strong>
                    </div>
                    <ExpandableField
                      label={`Nota priorità ${idx + 1}`}
                      value={p.note}
                      placeholder="Nota"
                      onChange={(value) =>
                        updateDecision(decision.id, {
                          priorities: decision.priorities.map((x) =>
                            x.id === p.id ? { ...x, note: value } : x,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() =>
                    updateDecision(decision.id, {
                      priorities: [
                        ...decision.priorities,
                        { id: uid('pri'), label: 'Nuova priorità', weight: 5, note: '' },
                      ],
                    })
                  }
                >
                  Aggiungi priorità
                </button>
              </div>
            </section>

            <div className="grid-2 proscons-grid">
              <ProsConsEditor
                title="Pro"
                accent="pro"
                items={decision.pros}
                placeholder="Un vantaggio onesto…"
                onChange={(pros) => updateDecision(decision.id, { pros })}
              />
              <ProsConsEditor
                title="Contro"
                accent="contro"
                items={decision.cons}
                placeholder="Un rischio o svantaggio…"
                onChange={(cons) => updateDecision(decision.id, { cons })}
              />
            </div>
              </>
            )}

            {step === 'materiale' && (
            <section className="panel" id="dec-materiale">
              <div className="section-head">
                <div>
                  <h3>Materiali che ti aiutano a scegliere</h3>
                  <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                    Aggiungi Scritture, articoli e video da jw.org che illuminano aspetti della
                    decisione.
                  </p>
                </div>
              </div>

              <div className="field">
                <label htmlFor="dec-verse">
                  <span className="row" style={{ gap: 6 }}>
                    <BookOpen size={14} /> Aggiungi una scrittura
                  </span>
                </label>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <input
                    id="dec-verse"
                    value={verseDraft}
                    onChange={(e) => setVerseDraft(e.target.value)}
                    placeholder="Es. Proverbi 3:5-6, Matteo 6:33…"
                    onKeyDown={(e) => e.key === 'Enter' && addVerse()}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  <button
                    className="btn discreto"
                    type="button"
                    disabled={!verseDraft.trim()}
                    onClick={addVerse}
                  >
                    Aggiungi Scrittura
                  </button>
                </div>
              </div>

              <h4 style={{ margin: '0.5rem 0' }}>Cerca su jw.org</h4>
              <JwSearch
                compact
                language={language}
                seedQuery={decision.title}
                onAddResource={addResource}
              />

              <div className="chip-row" style={{ marginTop: '0.85rem' }}>
                {(
                  [
                    ['tutti', 'Tutti'],
                    ['bible', 'Scritture'],
                    ['article', 'Articoli'],
                    ['video', 'Video'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip ${materialFilter === id ? 'active' : ''}`}
                    onClick={() => setMaterialFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="list" style={{ marginTop: '0.6rem' }}>
                {pageOf(filteredResources, visibleResources).visible.map((r) => (
                  <div className="list-item" key={r.id}>
                    <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{r.title}</strong>
                        <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                          <span className="badge">
                            {r.bible || r.kind === 'bible'
                              ? 'Scrittura'
                              : r.kind === 'video'
                                ? 'Video'
                                : 'Articolo'}
                          </span>
                          {r.notes && (
                            <span className="muted" style={{ fontSize: '0.85rem' }}>
                              {r.notes.slice(0, 90)}
                            </span>
                          )}
                        </div>
                        <div style={{ marginTop: 6 }}>
                          <JwOpenButtons
                            url={r.url}
                            wolUrl={r.wolUrl}
                            lank={r.lank}
                            docid={r.docid}
                            bible={r.bible}
                            pub={r.pub}
                            language={language}
                            compact
                            webLabel={r.bible || r.kind === 'bible' ? r.title : undefined}
                          />
                        </div>
                      </div>
                      <button
                        className="btn secondary small"
                        type="button"
                        onClick={() => removeResource(r.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
                {filteredResources.length === 0 && (
                  <div className="empty">
                    Aggiungi scritture o cerca articoli/video da collegare a questa decisione.
                  </div>
                )}
                <ShowMoreButton
                  remaining={pageOf(filteredResources, visibleResources).remaining}
                  label="Mostra altri materiali"
                  onShowMore={() => setVisibleResources((count) => count + LIST_PAGE_SIZE)}
                />
              </div>
            </section>
            )}

            {step === 'conclusione' && !isDecided && (
            <section className="panel" id="dec-conclusione">
              <div className="section-head">
                <h3>Conclusione dai dati</h3>
                <div className="row">
                  <button className="btn discreto" type="button" onClick={() => { recompute(decision.id); setStatusHint('Conclusione generata dai dati qui sotto. Puoi modificarla: si salva da sola.') }}>
                    Genera conclusione
                  </button>
                  <AltroMenu ariaLabel="Altro: altre azioni per la conclusione">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void askDecisionAi()}
                    >
                      {busy ? 'Sto preparando…' : 'AI: elabora decisione'}
                    </button>
                  </AltroMenu>
                </div>
              </div>
              <AiSendNotice what="il contenuto di questa decisione (situazione, pro e contro, motivazioni, preghiera e analisi), quando tocchi «AI: elabora decisione» nel menu «Altro»," />
              <ExpandableField
                label="Conclusione"
                value={decision.conclusion}
                onChange={(value) => updateDecision(decision.id, { conclusion: value })}
                rows={8}
              />
              {(aiText || decision.aiElaboration) && (
                <div
                  className="analysis-box"
                  role="region"
                  aria-label="Elaborazione AI"
                  style={{ marginTop: '0.85rem' }}
                >
                  <div
                    className="row"
                    style={{
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      marginBottom: '0.45rem',
                    }}
                  >
                    <strong>Elaborazione AI</strong>
                    <NarrateButton
                      text={normalizeJwItalian(aiText || decision.aiElaboration || '')}
                      compact
                    />
                  </div>
                  {normalizeJwItalian(aiText || decision.aiElaboration || '')}
                </div>
              )}
              {failedAction?.area === 'ai' && (
                <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={busy} />
              )}
              {busy && <BusyStatus message="Sto preparando l’elaborazione AI…" />}
            </section>
            )}

            {step === 'conclusione' && (
            <section className="panel" id="dec-ai">
              <div className="section-head">
                <div>
                  <p className="section-kicker">Guardati dentro con onestà</p>
                  <h3>{isDecided ? 'Vedere chiaro' : 'La decisione che ho preso'}</h3>
                  <p className="lede">
                    Scrivi con onestà cosa hai scelto e perché. Poi l’analisi usa solo materiali di
                    jw.org per capire se la scelta risulta ragionevole e lucida, senza lasciarsi
                    guidare troppo dalle emozioni.
                  </p>
                </div>
              </div>

              {!isDecided && (
              <>
              <ExpandableField
                label="Decisione presa"
                value={decision.chosenDecision || ''}
                onChange={(value) => {
                  const trimmed = value.trim()
                  const nextStatus = !trimmed
                    ? decision.status === 'decisa'
                      ? 'aperta'
                      : decision.status
                    : decision.status === 'decisa'
                      ? 'decisa'
                      : 'in_valutazione'
                  updateDecision(decision.id, {
                    chosenDecision: value,
                    status: nextStatus,
                  })
                  if (statusHint) setStatusHint('')
                }}
                placeholder="Es. Ho deciso di accettare / rifiutare / rimandare…"
                rows={3}
              />
              <ExpandableField
                label="Motivazioni oneste"
                value={decision.honestMotivations || ''}
                onChange={(value) =>
                  updateDecision(decision.id, { honestMotivations: value })
                }
                placeholder="Scrivi perché l’hai scelta, con onestà. Per esempio: paura, desiderio, stanchezza o pressione degli altri."
                rows={8}
              />
              </>
              )}

              <AiSendNotice what="la decisione presa e le tue motivazioni oneste, quando tocchi «Aiutami a vedere chiaro»," />
              <div className="row" style={{ marginTop: '0.75rem', flexWrap: 'wrap', gap: 8 }}>
                <button
                  className="btn secondary"
                  type="button"
                  disabled={
                    lucidityBusy ||
                    !(decision.chosenDecision || '').trim() ||
                    !(decision.honestMotivations || '').trim()
                  }
                  onClick={() => void runLucidityAnalysis()}
                >
                  <Scale size={16} />
                  {lucidityBusy
                    ? 'Sto preparando l’analisi…'
                    : 'Aiutami a vedere chiaro (jw.org)'}
                </button>
                {(decision.chosenDecision || '').trim() && decision.status !== 'decisa' && (
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => {
                      updateDecision(decision.id, { status: 'decisa' })
                      setStatusHint('Decisione segnata come decisa.')
                    }}
                  >
                    <CheckCircle2 size={16} /> Segna come decisa
                  </button>
                )}
                {decision.status === 'decisa' && (
                  <>
                    <span className="badge" style={{ alignSelf: 'center' }}>
                      <CheckCircle2 size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                      Decisa
                    </span>
                    <button
                      className="btn secondary small"
                      type="button"
                      onClick={() => {
                        updateDecision(decision.id, { status: 'in_valutazione' })
                        setStatusHint('Rimessa in valutazione.')
                      }}
                    >
                      Riapri
                    </button>
                  </>
                )}
              </div>
              {statusHint && (
                <p className="muted" style={{ margin: '0.55rem 0 0' }}>
                  {statusHint}
                </p>
              )}

              {failedAction?.area === 'lucidita' && (
                <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={lucidityBusy} />
              )}

              {decision.lucidityAnalysis && (
                <div
                  id="decision-lucidity-result"
                  className="analysis-result"
                  style={{ marginTop: '1rem', minWidth: 0 }}
                >
                  <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong>Vedere chiaro</strong>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {decision.lucidityAnalyzedAt && (
                        <span className="muted" style={{ fontSize: '0.85rem' }}>
                          {new Date(decision.lucidityAnalyzedAt).toLocaleString('it-IT')}
                        </span>
                      )}
                      <NarrateButton
                        text={normalizeJwItalian(decision.lucidityAnalysis)}
                        compact
                      />
                    </div>
                  </div>
                  <div
                    className="analysis-box"
                    role="region"
                    aria-label="Vedere chiaro"
                  >
                    {normalizeJwItalian(decision.lucidityAnalysis)}
                  </div>
                </div>
              )}

              {luciditySources.length > 0 && (
                <div style={{ marginTop: '1rem', minWidth: 0 }}>
                  <strong>Risultati di ricerca consultati per l’analisi</strong>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                    Materiale jw.org trovato per preparare l’analisi: non tutto è citato nel testo qui sopra.
                  </p>
                  <div className="list" style={{ marginTop: '0.5rem' }}>
                    {pageOf(luciditySources, visibleLuciditySources).visible.map((r) => (
                      <div className="list-item" key={`${r.id}-${r.url}`}>
                        <strong style={{ overflowWrap: 'anywhere' }}>{r.title}</strong>
                        {r.snippet && (
                          <p
                            className="muted"
                            style={{ margin: '0.25rem 0 0', overflowWrap: 'anywhere' }}
                          >
                            {r.snippet.slice(0, 140)}
                          </p>
                        )}
                        <div style={{ marginTop: 6 }}>
                          <JwOpenButtons
                            url={r.url}
                            lank={r.lank}
                            docid={r.docid}
                            language={language}
                            compact
                          />
                        </div>
                      </div>
                    ))}
                    <ShowMoreButton
                      remaining={pageOf(luciditySources, visibleLuciditySources).remaining}
                      label="Mostra altre fonti"
                      onShowMore={() => setVisibleLuciditySources((count) => count + 8)}
                    />
                  </div>
                </div>
              )}
            </section>
            )}

            {!isDecided && step === 'conclusione' && (
              <>
                <section className="panel" id="decision-conclusions">
                  <div className="section-head">
                    <div>
                      <p className="section-kicker">Riassunto</p>
                      <h3>Riassunto della decisione presa</h3>
                      <p className="lede">
                        Un testo chiaro su cosa hai deciso e perché, che tiene conto anche di
                        cosa conta per te, pro e contro, conclusione e riflessione.
                      </p>
                    </div>
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={situationBusy || !canGenerateFollowUp(decision)}
                      onClick={() => void runSituationPoint()}
                    >
                      <Sparkles size={16} />
                      {situationBusy ? 'Sto preparando…' : 'Riassumi la decisione'}
                    </button>
                  </div>
                  <AiSendNotice what="il contenuto di questa decisione (scelta, motivazioni oneste, pro e contro, conclusione e preghiera), quando tocchi il pulsante qui sopra," />
                  <ExpandableField
                    label="Riassunto della decisione presa"
                    value={decision.conclusionsSummary || ''}
                    onChange={(value) =>
                      updateDecision(decision.id, { conclusionsSummary: value })
                    }
                    placeholder="Es. Ho deciso di… perché… Tenendo conto di…"
                    rows={12}
                    narrate
                  />
                  {failedAction?.area === 'situazione' && (
                    <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={situationBusy} />
                  )}
                </section>

                <section className="panel" id="decision-next-steps">
                  <div className="section-head">
                    <div>
                      <p className="section-kicker">Dopo la decisione</p>
                      <h3>Obiettivi, passi e conseguenze</h3>
                      <p className="lede">
                        Possibili obiettivi e azioni concrete dopo la scelta, più conseguenze
                        positive e rischi da gestire con calma.
                      </p>
                    </div>
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={nextStepsBusy || !canGenerateFollowUp(decision)}
                      onClick={() => void runNextStepsPlan()}
                    >
                      <Footprints size={16} />
                      {nextStepsBusy ? 'Sto preparando…' : 'Passi e conseguenze'}
                    </button>
                  </div>
                  <AiSendNotice what="il contenuto di questa decisione (scelta, motivazioni oneste, pro e contro, conclusione e preghiera), quando tocchi il pulsante qui sopra," />
                  <ExpandableField
                    label="Passi successivi e conseguenze"
                    value={decision.nextStepsPlan || ''}
                    onChange={(value) => updateDecision(decision.id, { nextStepsPlan: value })}
                    placeholder="Obiettivi, passi numerati e possibili conseguenze…"
                    rows={14}
                    narrate
                  />
                  {!canGenerateFollowUp(decision) && (
                    <p className="muted" style={{ margin: '0.55rem 0 0' }}>
                      Aggiungi almeno scelta, motivazioni, pro/contro, conclusione o un’analisi AI
                      per generare questi testi.
                    </p>
                  )}
                  {failedAction?.area === 'passi' && (
                    <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={nextStepsBusy} />
                  )}
                </section>

                <DecisionGoalsPanel
                  decision={decision}
                  onChange={(goals) => updateDecision(decision.id, { goals })}
                />
              </>
            )}

            <StepNav
              canBack={stepIndex > 0}
              onBack={() => goStep(decisionStepAt(stepIndex - 1))}
              canNext={stepIndex < DECISION_FLOW_STEPS.length - 1}
              onNext={() => goStep(decisionStepAt(stepIndex + 1))}
              backLabel={stepIndex > 0 ? DECISION_FLOW_STEPS[stepIndex - 1].label : 'Indietro'}
              nextLabel={
                stepIndex < DECISION_FLOW_STEPS.length - 1
                  ? `Avanti: ${DECISION_FLOW_STEPS[stepIndex + 1].label}`
                  : 'Ultimo passo'
              }
            />
          </>
        )}
      </div>
      </div>
    </div>
  )
}
