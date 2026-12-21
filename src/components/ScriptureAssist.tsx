import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ScripturePopup } from './ScripturePopup'
import { toSimpleError } from '../lib/simpleError'
import {
  fetchScriptureVerse,
  findScriptureRefsInText,
  latestChapterHint,
  preloadChapter,
  type ParsedScriptureRef,
  type ScriptureVerseResult,
} from '../lib/bibleText'

interface Props {
  text: string
  language?: string
  onInsert?: (snippet: string) => void
  /** Compact: solo popup, senza lista. */
  compact?: boolean
  /**
   * Se true, apre automaticamente quando digiti un riferimento completo.
   * Dopo chiusura o cambio sezione non si riapre da solo.
   */
  autoOpenOnType?: boolean
  /** Cambia (es. id bozza) per non auto-aprire refs già presenti nel nuovo testo. */
  resetKey?: string
}

export type ScriptureAssistHandle = {
  openRef: (
    ref: ParsedScriptureRef,
    anchor?: { x: number; y: number },
  ) => void
}

function refAutoKey(ref: Pick<ParsedScriptureRef, 'bible' | 'verse' | 'verseEnd'>) {
  return `${ref.bible}:${ref.verseEnd || ref.verse}`
}

export const ScriptureAssist = forwardRef<ScriptureAssistHandle, Props>(
  function ScriptureAssist(
    { text, language = 'I', onInsert, compact, autoOpenOnType = true, resetKey },
    ref,
  ) {
    const [verse, setVerse] = useState<ScriptureVerseResult | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [lastRef, setLastRef] = useState<{ parsed: ParsedScriptureRef; anchor?: { x: number; y: number } } | null>(null)
    const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null)
    const preloadKey = useRef('')
    const prevText = useRef<string | null>(null)
    const requestId = useRef(0)
    const timer = useRef<number | null>(null)
    const languageRef = useRef(language)
    languageRef.current = language
    const openRefFn = useRef<(
      parsed: ParsedScriptureRef,
      nextAnchor?: { x: number; y: number },
    ) => Promise<void>>(async () => {})

    const refs = useMemo(() => findScriptureRefsInText(text || ''), [text])

    openRefFn.current = async (
      parsed: ParsedScriptureRef,
      nextAnchor?: { x: number; y: number },
    ) => {
      const id = ++requestId.current
      setLastRef({ parsed, anchor: nextAnchor })
      setAnchor(nextAnchor ?? null)
      setVerse(null)
      setLoading(true)
      setError('')
      try {
        const result = await fetchScriptureVerse({
          bookNum: parsed.bookNum,
          bookName: parsed.bookName,
          chapter: parsed.chapter,
          verse: parsed.verse,
          verseEnd: parsed.verseEnd,
          language: languageRef.current,
          withContext: true,
        })
        if (id === requestId.current) setVerse(result)
      } catch (e) {
        if (id !== requestId.current) return
        setError(
          !navigator.onLine && e instanceof Error && e.message.startsWith('Offline:')
            ? 'Senza rete: questa Scrittura non è salvata sul telefono. Scarica la Bibbia senza rete in Discorso o Impostazioni, oppure riconnettiti.'
            : toSimpleError(e, 'Scrittura non trovata. Controlla il riferimento e riprova.'),
        )
      } finally {
        if (id === requestId.current) setLoading(false)
      }
    }

    useImperativeHandle(ref, () => ({
      openRef: (parsed, nextAnchor) => {
        void openRefFn.current(parsed, nextAnchor)
      },
    }))

    useEffect(() => {
      // Cambio bozza/nota: non trattare i refs già presenti come “nuovi”.
      prevText.current = null
      requestId.current++
      setVerse(null)
      setLoading(false)
      setError('')
    }, [resetKey])

    useEffect(() => {
      async function runPreload(value: string) {
        const hint = latestChapterHint(value)
        if (!hint) return
        const lang = languageRef.current
        const key = `${lang}:${hint.bookNum}:${hint.chapter}`
        if (key === preloadKey.current) return
        preloadKey.current = key
        try {
          await preloadChapter({
            bookNum: hint.bookNum,
            chapter: hint.chapter,
            language: lang,
          })
        } catch {
          /* offline / rete */
        }
      }

      async function runLookup(value: string) {
        const previous = prevText.current
        prevText.current = value
        if (previous === null || previous === value) return
        const seen = new Map<string, number>()
        for (const item of findScriptureRefsInText(previous, true)) {
          const key = refAutoKey(item)
          seen.set(key, (seen.get(key) || 0) + 1)
        }
        const parsed = findScriptureRefsInText(value, true).filter((item) => {
          const key = refAutoKey(item)
          const count = seen.get(key) || 0
          seen.set(key, count - 1)
          return count <= 0
        }).at(-1)
        if (parsed) await openRefFn.current(parsed)
      }

      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        void runPreload(text)
        if (autoOpenOnType) void runLookup(text)
        else prevText.current = text
      }, 380)
      return () => {
        if (timer.current) window.clearTimeout(timer.current)
      }
    }, [text, language, autoOpenOnType, resetKey])

    const showList = !compact && refs.length > 0

    return (
      <>
        <ScripturePopup
          verse={verse}
          loading={loading}
          error={error}
          language={language}
          anchor={anchor}
          onClose={() => {
            requestId.current++
            setLoading(false)
            setVerse(null)
            setError('')
            setAnchor(null)
          }}
          onInsert={onInsert}
          onRetry={
            error && lastRef
              ? () => void openRefFn.current(lastRef.parsed, lastRef.anchor)
              : undefined
          }
        />

        {showList && (
          <section className="panel scripture-assist">
            <h3>Scritture nel testo ({refs.length})</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Tocca per aprire o riaprire la finestra della scrittura (si sposta dalla barra
              «Brano biblico citato»).
            </p>
            <div className="list">
              {refs.map((r) => (
                <button
                  key={`${r.index}-${r.label}`}
                  type="button"
                  className={`list-item scripture-ref-btn ${
                    verse?.label === r.label ? 'active' : ''
                  }`}
                  onClick={(e) => {
                    const rect = (e.target as HTMLElement).getBoundingClientRect()
                    void openRefFn.current(r, { x: rect.left, y: rect.bottom + 8 })
                  }}
                >
                  <strong
                    className="wol-inline-ref"
                    style={{ background: 'none', border: 'none', padding: 0 }}
                  >
                    {r.label}
                  </strong>
                  <span className="muted" style={{ display: 'block', marginTop: 2 }}>
                    {r.matched}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </>
    )
  },
)

/** Esporta helper per aprire un ref da fuori (testo collegato nel discorso). */
export type ScriptureOpenHandler = (
  ref: ParsedScriptureRef,
  anchor?: { x: number; y: number },
) => void
