import { useMemo, useRef, useState } from 'react'
import { BookOpen, Library, FileUp, NotebookPen } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { StepFlow } from '../components/SimpleFlow'
import { PDF_STEPS, canOpenPdfStep } from '../lib/simpleFlows'
import { SectionProgress } from '../components/SectionProgress'
import type { PdfExtractResult } from '../lib/pdfExtract'
import { useAppStore } from '../store/useAppStore'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { EMPTY_PDF_MESSAGE, isExtractEmpty, pdfToolErrorMessage } from '../lib/pdfEpubGuard'

const MAX_MB = 40

type BusyKind = 'read' | 'epub' | null

export function PdfJwpubView() {
  const inputRef = useRef<HTMLInputElement>(null)
  const createTopic = useAppStore((s) => s.createTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState<BusyKind>(null)
  const [progress, setProgress] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [extract, setExtract] = useState<PdfExtractResult | null>(null)
  const [pageIdx, setPageIdx] = useState(0)
  // 16 · PDF a 3 passi: 1 scegli il file, 2 aspetta e leggi, 3 salva.
  const [step, setStep] = useState(1)
  const [failedAction, setFailedAction] = useState<{ message: string; retry: () => void } | null>(null)

  const page = useMemo(() => {
    if (!extract?.pages.length) return null
    return extract.pages[Math.min(pageIdx, extract.pages.length - 1)]
  }, [extract, pageIdx])

  function onPick(next: File | null) {
    setError('')
    setFailedAction(null)
    setMessage('')
    setExtract(null)
    setPageIdx(0)
    setStep(1)
    setFile(next)
    if (!next) {
      setTitle('')
      return
    }
    if (next.type && next.type !== 'application/pdf' && !next.name.toLowerCase().endsWith('.pdf')) {
      setError('Scegli un file PDF (il documento da trasformare).')
      setFile(null)
      return
    }
    if (next.size > MAX_MB * 1024 * 1024) {
      setError(`Il PDF supera ${MAX_MB} MB.`)
      setFile(null)
      return
    }
    setTitle(next.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim())
    setStep(2)
  }

  async function ensureExtract(): Promise<PdfExtractResult> {
    if (extract) return extract
    if (!file) throw new Error('Scegli prima un PDF.')
    setProgress('Leggo il PDF…')
    let extractTextFromPdf: typeof import('../lib/pdfExtract').extractTextFromPdf
    try {
      ;({ extractTextFromPdf } = await import('../lib/pdfExtract'))
    } catch (e) {
      const message = pdfToolErrorMessage(e, navigator.onLine)
      throw new Error(message || 'Lo strumento PDF non si è preparato. Riprova tra poco.')
    }
    const result = await extractTextFromPdf(await file.arrayBuffer(), file.name)
    setExtract(result)
    if (!title.trim()) setTitle(result.title)
    return result
  }

  async function runRead() {
    if (!file) {
      setError('Scegli prima un PDF.')
      return
    }
    if (busy) return
    setBusy('read')
    setError('')
    setFailedAction(null)
    setMessage('')
    try {
      const result = await ensureExtract()
      setPageIdx(0)
      setStep(3)
      setProgress('')
      setMessage(
        isExtractEmpty(result.fullText)
          ? EMPTY_PDF_MESSAGE
          : `Pronto: ${result.pageCount} pagine. Scorri sotto per leggere.`,
      )
    } catch (e) {
      setProgress('')
      setFailedAction({
        message: toSimpleError(e, 'Lettura del PDF non riuscita. Controlla che sia un PDF con testo e riprova.'),
        retry: () => void runRead(),
      })
    } finally {
      setBusy(null)
    }
  }

  async function runEpub() {
    if (!file) {
      setError('Scegli prima un PDF.')
      return
    }
    if (busy) return
    setBusy('epub')
    setError('')
    setFailedAction(null)
    setMessage('')
    if (extract && isExtractEmpty(extract.fullText)) {
      // Nessun file vuoto: si spiega e non si crea nulla.
      setFailedAction({ message: EMPTY_PDF_MESSAGE, retry: () => setStep(1) })
      return
    }
    setProgress('Creo il libro EPUB…')
    try {
      let convertPdfToEpub: typeof import('../lib/pdfToEpub').convertPdfToEpub
      try {
        ;({ convertPdfToEpub } = await import('../lib/pdfToEpub'))
      } catch (e) {
        const message = pdfToolErrorMessage(e, navigator.onLine)
        throw new Error(message || 'Lo strumento PDF non si è preparato. Riprova tra poco.')
      }
      const result = await convertPdfToEpub({
        file,
        fileName: file.name,
        title: title.trim() || undefined,
        extract: extract || undefined,
      })
      setExtract(result.extract)
      setStep(3)
      setProgress('')
      setMessage(
        result.saved.cancelled
          ? result.saved.message
          : `${result.saved.message} (${result.pageCount} pagine) Aprilo con Libri / Apple Books.`,
      )
    } catch (e) {
      setProgress('')
      setFailedAction({
        message: toSimpleError(e, 'Creazione EPUB non riuscita. Riprova tra poco.'),
        retry: () => void runEpub(),
      })
    } finally {
      setBusy(null)
    }
  }

  function createTopicFromExtract() {
    if (!extract) return

    const excerpt = extract.pages
      .slice(0, 3)
      .map((p) => p.text)
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 2500)
    const id = createTopic(
      title || extract.title || 'Studio da PDF',
      'Creato da un PDF caricato nell’app',
    )
    const topic = useAppStore.getState().topics.find((t) => t.id === id)
    updateTopic(id, {
      status: 'in_corso',
      reflections: [
        {
          id: `pdf-${Date.now()}`,
          prompt: 'Estratto dal PDF (prime pagine)',
          response: excerpt || '(Nessun testo estratto)',
        },
        ...(topic?.reflections || []),
      ],
    })
    setActiveTopic(id)
    setMessage('Argomento creato nel Quaderno con un estratto del PDF.')
    }

  return (
    <div className="stack">
      <SectionProgress section="pdfJwpub" />
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <p className="section-kicker">Documenti</p>
            <h2>PDF → EPUB</h2>
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              Il <strong>PDF</strong> è il documento così com’è, da stampare o condividere.
              L’<strong>EPUB</strong> è il libro elettronico: si apre con l’app Libri e il
              testo si adatta allo schermo. Qui trasformi un PDF in un EPUB da leggere comodo.
            </p>
          </div>
          {extract && (
            <AltroMenu ariaLabel="Altro: altre azioni per il PDF">
              <button type="button" onClick={createTopicFromExtract}>
                <NotebookPen size={16} /> Crea argomento nel Quaderno
              </button>
              <button type="button" onClick={() => setStep(1)}>
                Scegli un altro file
              </button>
            </AltroMenu>
          )}
        </div>

        <StepFlow
          steps={[...PDF_STEPS]}
          current={step}
          onSelect={setStep}
          canSelect={(next) => canOpenPdfStep(next, Boolean(file), Boolean(extract))}
          ariaLabel="Passi della conversione PDF"
        />
        <p className="muted step-hint">
          Passo {step} di 3 ·{' '}
          {step === 1
            ? 'Scegli un PDF con testo.'
            : step === 2
              ? 'Aspetta un attimo: leggo il PDF e ti mostro l’anteprima.'
              : 'Salva l’EPUB e aprilo con Libri.'}
        </p>

        {step === 1 && (
          <>
            <div
              className="dropzone"
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  inputRef.current?.click()
                }
              }}
              onDragOver={(e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = 'copy'
              }}
              onDrop={(e) => {
                e.preventDefault()
                const f = e.dataTransfer.files?.[0]
                if (f) onPick(f)
              }}
            >
              <FileUp size={28} strokeWidth={1.8} />
              <strong>{file ? file.name : 'Tocca per scegliere un PDF'}</strong>
              <span className="muted">
                {file
                  ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
                  : `Massimo ${MAX_MB} MB · testo selezionabile (non solo immagini)`}
              </span>
              <span className="muted">
                Dopo la prima apertura con connessione, lo strumento resta
                preparato sul telefono e la conversione funziona anche senza rete.
              </span>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                hidden
                onClick={(e) => {
                  // Azzera il campo: riselezionare lo stesso file deve ripartire.
                  ;(e.target as HTMLInputElement).value = ''
                }}
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null
                  e.target.value = ''
                  onPick(picked)
                }}
              />
            </div>
            {file && (
              <div className="row" style={{ marginTop: '0.85rem' }}>
                <button className="btn" type="button" onClick={() => setStep(2)}>
                  Avanti: aspetta e leggi →
                </button>
              </div>
            )}
          </>
        )}

        {step >= 2 && file && (
          <>
            <p className="muted" style={{ margin: '0 0 0.75rem' }}>
              File scelto: <strong>{file.name}</strong> · {(file.size / (1024 * 1024)).toFixed(1)} MB
            </p>
            <div className="field">
              <label htmlFor="pdf-title">Titolo</label>
              <input
                id="pdf-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titolo del documento"
                disabled={!!busy}
              />
            </div>
          </>
        )}

        {step === 2 && file && (
          <>
            <div className="row" style={{ marginTop: '0.85rem', flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn accent"
                type="button"
                disabled={!!busy}
                onClick={() => void runRead()}
              >
                <BookOpen size={16} />
                {busy === 'read' ? 'Sto preparando…' : 'Leggi e prepara'}
              </button>
            </div>
            <details className="step-altro" style={{ marginTop: '0.5rem' }}>
              <summary>Altro: altre azioni per il PDF</summary>
              <div className="step-altro-body">
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button
                    className="btn discreto"
                    type="button"
                    disabled={!!busy}
                    onClick={() => void runEpub()}
                  >
                    <Library size={16} />
                    {busy === 'epub' ? 'Sto preparando l’EPUB…' : 'Crea EPUB subito, senza anteprima'}
                  </button>
                  <button className="btn discreto" type="button" onClick={() => setStep(1)}>
                    ← Cambia file
                  </button>
                </div>
              </div>
            </details>
          </>
        )}

        {step === 3 && extract && (
          <>
            {isExtractEmpty(extract.fullText) && (
              <p className="error-text" role="alert">{EMPTY_PDF_MESSAGE}</p>
            )}
            <div className="row" style={{ marginTop: '0.85rem', flexWrap: 'wrap', gap: 8 }}>
              <button
                className="btn accent"
                type="button"
                disabled={!file || !!busy || isExtractEmpty(extract.fullText)}
                onClick={() => void runEpub()}
              >
                <Library size={16} />
                {busy === 'epub' ? 'Sto preparando l’EPUB…' : 'Crea e salva EPUB'}
              </button>
            </div>
            <p className="footnote" style={{ marginTop: '0.9rem' }}>
              Il file EPUB si scarica: su iPhone lo trovi di solito in File → Download, poi lo
              apri con l’app Libri. Funziona con PDF che contengono testo; se è una scansione
              solo immagini, prima serve riconoscere il testo nelle immagini con un’altra app.
            </p>
            <details className="step-altro" style={{ marginTop: '0.5rem' }}>
              <summary>Altro: altre azioni per il PDF</summary>
              <div className="step-altro-body">
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button className="btn discreto" type="button" onClick={createTopicFromExtract}>
                    <NotebookPen size={16} /> Crea argomento nel Quaderno
                  </button>
                  <button className="btn discreto" type="button" onClick={() => setStep(1)}>
                    Scegli un altro file
                  </button>
                </div>
              </div>
            </details>
          </>
        )}

        <BusyStatus message={busy ? (progress || 'Sto preparando…') : ''} />
        {failedAction && (
          <ErrorRetry message={failedAction.message} onRetry={failedAction.retry} busy={Boolean(busy)} />
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
        {message && <p className="muted" role="status" aria-live="polite">{message}</p>}
      </section>

      {step === 3 && page && extract && (
        <section className="panel">
          <p className="section-kicker">Anteprima</p>
          <h2>{title || extract.title}</h2>
          <p className="lede">
            Pagina {page.pageNumber} di {extract.pageCount}
          </p>
          <div className="row" style={{ marginBottom: '0.75rem' }}>
            <button
              className="btn secondary small"
              type="button"
              disabled={pageIdx <= 0}
              onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            >
              Precedente
            </button>
            <button
              className="btn secondary small"
              type="button"
              disabled={pageIdx >= extract.pages.length - 1}
              onClick={() => setPageIdx((i) => Math.min(extract.pages.length - 1, i + 1))}
            >
              Successiva
            </button>
          </div>
          <pre className="pdf-preview pdf-reader">{page.text || '(Nessun testo in questa pagina)'}</pre>
        </section>
      )}
    </div>
  )
}
