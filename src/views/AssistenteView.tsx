import { useEffect, useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { AltroMenu } from '../components/AltroMenu'
import { confirmInApp } from '../components/confirmInApp'
import { JwOpenButtons } from '../components/JwOpenButtons'
import { NarrateButton } from '../components/NarrateButton'
import { SectionProgress } from '../components/SectionProgress'
import { askAi, buildDecisionContext, buildStudyContext, createMessage } from '../lib/ai'
import { searchJwDeep } from '../lib/jwApi'
import { uid } from '../lib/id'
import { normalizeJwItalian } from '../lib/jwItalianTerms'
import { SECTION_LABELS } from '../lib/jwSections'
import { cleanSources, markCitedSources, splitSources, withSourceWarning } from '../lib/assistantSources'
import { useAppStore } from '../store/useAppStore'
import type { JwResultSection } from '../types'
import { BusyStatus, ErrorRetry } from '../components/WorkStatus'
import { toSimpleError } from '../lib/simpleError'
import { ShowMoreButton } from '../components/ShowMoreButton'
import { LIST_PAGE_SIZE } from '../lib/listPage'

const QUICK = [
  'Aiutami a trovare articoli e video su jw.org per rafforzare la mia fede',
  'Elabora i miei pensieri e trasformali in obiettivi di studio pratici',
  'Come posso prendere una decisione grande secondo i principi spiegati su jw.org?',
  'Dammi domande di riflessione e cose pratiche da provare questa settimana',
]

export function AssistenteView() {
  const messages = useAppStore((s) => s.aiMessages)
  const pushAiMessage = useAppStore((s) => s.pushAiMessage)
  const clearAi = useAppStore((s) => s.clearAi)
  const topics = useAppStore((s) => s.topics)
  const decisions = useAppStore((s) => s.decisions)
  const activeTopicId = useAppStore((s) => s.activeTopicId)
  const activeDecisionId = useAppStore((s) => s.activeDecisionId)
  const setActiveTopic = useAppStore((s) => s.setActiveTopic)
  const updateTopic = useAppStore((s) => s.updateTopic)
  const language = useAppStore((s) => s.settings.language)
  const saveResource = useAppStore((s) => s.saveResource)
  const saveSearch = useAppStore((s) => s.saveSearch)
  const setView = useAppStore((s) => s.setView)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [sections, setSections] = useState<JwResultSection[]>([])
  const [queriesUsed, setQueriesUsed] = useState<string[]>([])
  const [saveHint, setSaveHint] = useState('')
  const [ctxTopicId, setCtxTopicId] = useState<string>(activeTopicId || '')
  const [ctxDecisionId, setCtxDecisionId] = useState<string>(activeDecisionId || '')
  const [searchError, setSearchError] = useState('')
  const [failedPrompt, setFailedPrompt] = useState('')
  const [sendError, setSendError] = useState('')
  const [showContext, setShowContext] = useState(false)
  // Conversazione lunga: si disegnano solo gli ultimi messaggi.
  const [visibleMessages, setVisibleMessages] = useState(30)

  useEffect(() => {
    setCtxTopicId(activeTopicId || '')
  }, [activeTopicId])

  useEffect(() => {
    setCtxDecisionId(activeDecisionId || '')
  }, [activeDecisionId])

  const topic = ctxTopicId
    ? topics.find((t) => t.id === ctxTopicId) || null
    : null
  const decision = ctxDecisionId
    ? decisions.find((d) => d.id === ctxDecisionId) || null
    : null

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')

  async function send(text = input, retry = false) {
    const prompt = text.trim()
    if (!prompt || busy) return
    setBusy(true)
    setInput('')
    setSearchError('')
    setFailedPrompt('')
    setSendError('')
    if (!retry) pushAiMessage(createMessage('user', prompt))

    let flat: Awaited<ReturnType<typeof searchJwDeep>>['flat'] = []
    let deepSections: JwResultSection[] = []
    let used: string[] = []
    try {
      const deep = await searchJwDeep(prompt, { language, perSection: 5 })
      flat = deep.flat
      deepSections = deep.sections
      used = deep.queriesUsed
      setSections(deepSections)
      setQueriesUsed(used)
      if (!flat.length) {
        setSearchError('Nessun risultato jw.org per questa richiesta.')
      }
    } catch (e) {
      setSections([])
      setQueriesUsed([])
      flat = []
      deepSections = []
      setSearchError(
        `Ricerca su jw.org non riuscita: ${toSimpleError(e, 'controlla la connessione e riprova.')} La risposta può comunque arrivare senza fonti.`,
      )
    }

    const sectionBlock = deepSections.length
      ? 'Risultati jw.org per sezione (uniche fonti citabili):\n' +
        deepSections
          .map(
            (s) =>
              `### ${s.label}\n` +
              s.items
                .map((r) => {
                  const snip = r.snippet ? ` — ${r.snippet.slice(0, 160)}` : ''
                  const ctx = r.context ? ` (${r.context})` : ''
                  return `- ${r.title}${ctx}${snip}\n  URL: ${r.url}`
                })
                .join('\n'),
          )
          .join('\n\n')
      : 'Nessun risultato jw.org trovato per questa richiesta: non inventare titoli né URL.'

    const context = [
      topic ? buildStudyContext(topic, []) : '',
      decision ? buildDecisionContext(decision, []) : '',
      used.length ? `Query tematiche usate: ${used.join(' | ')}` : '',
      sectionBlock,
    ]
      .filter(Boolean)
      .join('\n\n')

    try {
      const answer = await askAi({
        prompt,
        history: useAppStore.getState().aiMessages,
        context,
        allowedUrls: flat.map((r) => r.url),
      })
      // Citata solo se la risposta la nomina davvero (link/titolo);
      // le altre restano «consultate» e si dichiarano così.
      const sources = markCitedSources(answer, cleanSources(flat))
      pushAiMessage(
        createMessage('assistant', withSourceWarning(answer, sources), {
          sources,
          noSources: sources.length === 0,
        }),
      )
    } catch (e) {
      // L'errore sta fuori dalla cronologia: non diventa un messaggio
      // permanente nella chat. La domanda resta, con «Riprova».
      setFailedPrompt(prompt)
      setSendError(toSimpleError(e, 'Assistente non disponibile al momento. Riprova tra poco.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack assistant-simple">
      <div className="page-head">
        <h1 className="page-title">Assistente</h1>
      </div>
      <section className="panel assistant-chat">
        <div className="section-head">
          <div>
            <p className="muted" style={{ margin: 0 }}>
              Chiedi pure. Ogni risposta distingue le fonti jw.org citate nella risposta dai
              risultati di ricerca solo consultati, così puoi verificare. Se non trova materiale, te lo dice chiaro.
            </p>
          </div>
          <AltroMenu ariaLabel="Altro: altre azioni nell’Assistente">
            <button type="button" onClick={() => setShowContext((value) => !value)}>
              {showContext ? 'Nascondi contesto argomento/decisione' : 'Contesto argomento/decisione'}
            </button>
          {lastAssistant && topic && (
            <button
              type="button"
              onClick={() => {
                updateTopic(topic.id, {
                  reflections: [
                    {
                      id: uid('ref'),
                      prompt: 'Dall’assistente',
                      response: lastAssistant.content.slice(0, 4000),
                    },
                    ...topic.reflections,
                  ],
                  status: topic.status === 'da_iniziare' ? 'in_corso' : topic.status,
                })
                setSaveHint(`Risposta inserita nel Quaderno «${topic.title}».`)
                setActiveTopic(topic.id)
              }}
            >
              Inserisci nel Quaderno
            </button>
          )}
            {queriesUsed.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const q = queriesUsed[0] || input
                if (!q.trim()) return
                saveSearch(q)
                setSaveHint(`Ricerca salvata in Da leggere: «${q}»`)
              }}
            >
              <span className="row" style={{ gap: 6 }}>
                <BookmarkPlus size={14} /> Salva ricerca
              </span>
            </button>
            )}
          <button type="button" onClick={() => setView('impostazioni')}>
            Motore e chiavi (Impostazioni → Altre impostazioni)
          </button>
          <button
            type="button" className="danger"
            onClick={async () => {
              const ok = await confirmInApp({
                title: 'Pulire la chat?',
                message: 'Le domande e le risposte di questa chat verranno cancellate. I tuoi studi nel Quaderno non si toccano.',
                confirmLabel: 'Pulisci chat',
                danger: true,
              })
              if (!ok) return
              clearAi()
              setSendError('')
              setFailedPrompt('')
              setSections([])
              setQueriesUsed([])
              setSaveHint('')
            }}
          >
            Pulisci chat
          </button>
          </AltroMenu>

        </div>

        <div className="chat">
          {messages.length === 0 && (
            <div className="assistant-examples">
              <p className="muted" style={{ margin: 0 }}>
                Scrivi la tua domanda qui sotto, oppure tocca un esempio:
              </p>
              {QUICK.map((q) => (
                <button key={q} className="chip assistant-example" type="button" disabled={busy} onClick={() => void send(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}
          {messages.length > visibleMessages && (
            <ShowMoreButton
              remaining={messages.length - visibleMessages}
              label="Mostra messaggi più vecchi"
              onShowMore={() => setVisibleMessages((count) => count + LIST_PAGE_SIZE)}
            />
          )}
          {messages.slice(-visibleMessages).map((m) => (
            <div key={m.id} className={`bubble ${m.role === 'user' ? 'user' : 'assistant'}`}>
              {m.role === 'assistant' ? (
                <>
                  <div
                    className="row"
                    style={{ justifyContent: 'flex-end', marginBottom: '0.45rem' }}
                  >
                    <NarrateButton text={normalizeJwItalian(m.content)} compact />
                  </div>
                  {normalizeJwItalian(m.content)}
                  {m.sources && m.sources.length > 0 && (() => {
                    const { cited, consulted } = splitSources(m.sources)
                    return (
                      <div className="assistant-sources">
                        {cited.length > 0 && (
                          <>
                            <strong>Fonti jw.org citate nella risposta</strong>
                            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                              {cited.map((src) => (
                                <li key={src.url}>
                                  <a href={src.url} target="_blank" rel="noreferrer">{src.title}</a>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                        {consulted.length > 0 && (
                          <>
                            <strong style={{ display: 'block', marginTop: cited.length ? '0.6rem' : 0 }}>
                              Risultati di ricerca consultati
                            </strong>
                            <p className="muted" style={{ margin: '0.2rem 0 0' }}>
                              Trovati su jw.org per preparare la risposta, ma non citati nella risposta.
                            </p>
                            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                              {consulted.map((src) => (
                                <li key={src.url}>
                                  <a href={src.url} target="_blank" rel="noreferrer">{src.title}</a>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                        <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                          Apri le fonti per verificare: la risposta è un aiuto, le fonti sono la base.
                        </p>
                      </div>
                    )
                  })()}
                  {m.noSources && (
                    <p className="muted" style={{ margin: '0.7rem 0 0' }}>
                      Nessuna fonte jw.org trovata per questa risposta: cerca su jw.org prima di usarla.
                    </p>
                  )}
                </>
              ) : (
                m.content
              )}
            </div>
          ))}
        </div>


        <BusyStatus message={busy ? 'Sto cercando su jw.org e preparando la risposta…' : ''} />
        {sendError && (
          <ErrorRetry
            message={sendError}
            busy={busy}
            retryLabel="Riprova l’ultima domanda"
            onRetry={failedPrompt ? () => void send(failedPrompt, true) : undefined}
          />
        )}
        {searchError && (
          <p className="muted" role="status" style={{ margin: '0.65rem 0 0' }}>
            {searchError}
          </p>
        )}

        <div
          className="row assistant-context-line"
          style={{ flexWrap: 'wrap', gap: 8, marginTop: '0.9rem', alignItems: 'center' }}
          role="status"
        >
          <span className="muted">
            Contesto:{' '}
            {topic || decision
              ? [topic ? `argomento «${topic.title}»` : '', decision ? `decisione «${decision.title}»` : '']
                  .filter(Boolean)
                  .join(' · ')
              : 'nessuno'}
            {' '}— la domanda viene inviata con questo contesto al servizio AI che hai configurato in Impostazioni. Se non hai configurato nessuna chiave AI, resta tutto su questo telefono.
          </span>
          <button
            type="button"
            className="btn discreto small"
            aria-expanded={showContext}
            onClick={() => setShowContext((value) => !value)}
          >
            {showContext ? 'Nascondi' : 'Cambia'}
          </button>
        </div>
        {showContext && (
        <div className="grid-2" style={{ marginTop: '0.75rem' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="ai-ctx-topic">Contesto argomento</label>
            <select
              id="ai-ctx-topic"
              value={ctxTopicId}
              onChange={(e) => setCtxTopicId(e.target.value)}
            >
              <option value="">Nessuno</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="ai-ctx-decision">Contesto decisione</label>
            <select
              id="ai-ctx-decision"
              value={ctxDecisionId}
              onChange={(e) => setCtxDecisionId(e.target.value)}
            >
              <option value="">Nessuna</option>
              {decisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        )}

        <div className="field" style={{ marginTop: '0.9rem' }}>
          <label htmlFor="ai-input">La tua domanda</label>
          <textarea
            className="assistant-input"
            rows={4}
            id="ai-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Scrivi qui la tua domanda… (Invio invia · Maiusc+Invio va a capo)"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
          />
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn" type="button" disabled={busy || !input.trim()} onClick={() => void send()}>
            {busy ? 'Sto preparando…' : 'Invia'}
          </button>
          {!input.trim() && !busy && (
            <span className="muted">Scrivi prima la tua domanda qui sopra.</span>
          )}

        </div>
        {saveHint && (
          <p className="muted" style={{ margin: '0.5rem 0 0' }}>
            {saveHint}
          </p>
        )}
      </section>

      <details className="home-more">
        <summary>Collegamenti jw.org trovati</summary>
        <div className="stack home-more-body">
      <section className="panel">
        <h3>Collegamenti per sezione</h3>
        <p className="muted">
          Risultati tematici da jw.org, apribili anche in JW Library.
        </p>
        {queriesUsed.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8, marginBottom: '0.5rem' }}>
            <p className="muted search-meta" style={{ margin: 0, flex: 1 }}>
              Ricerche: {queriesUsed.map((q) => `«${q}»`).join(' · ')}
            </p>

          </div>
        )}
        {saveHint && <p className="muted">{saveHint}</p>}
        <div className="search-sections">
          {sections.map((sec) => (
            <section key={sec.id} className="search-section">
              <header className="search-section-head">
                <h4>{sec.label || SECTION_LABELS[sec.id]}</h4>
                <span className="badge">{sec.items.length}</span>
              </header>
              <div className="list">
                {sec.items.map((l) => (
                  <div key={`${sec.id}-${l.url}-${l.lank || l.docid || ''}`} className="list-item">
                    <strong>{l.title}</strong>
                    {l.context && (
                      <p className="muted result-context" style={{ margin: 0 }}>
                        {l.context}
                      </p>
                    )}
                    <JwOpenButtons
                      url={l.url}
                      wolUrl={l.wolUrl}
                      lank={l.lank}
                      docid={l.docid}
                      language={language}
                      compact
                    />
                    <button
                      className="btn discreto"
                      type="button"
                      onClick={() => {
                        const saved = saveResource(
                          {
                            id: uid('res'),
                            title: l.title,
                            url: l.url,
                            kind: l.kind,
                            notes: l.context || l.snippet,
                            lank: l.lank,
                            docid: l.docid,
                            wolUrl: l.wolUrl,
                          },
                          queriesUsed[0],
                        )
                        setSaveHint(
                          saved
                            ? `Salvato per dopo: ${l.title}`
                            : 'Già presente in Da leggere',
                        )
                      }}
                    >
                      <span className="row" style={{ gap: 6 }}>
                        <BookmarkPlus size={14} /> Salva per dopo
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {sections.length === 0 && (
            <div className="empty">I collegamenti appariranno dopo la prossima richiesta.</div>
          )}
        </div>
        <div className="footnote">
          Contesto attuale: studio “{topic?.title || 'nessuno'}”, decisione “{decision?.title || 'nessuna'}”.
        </div>
      </section>
      <SectionProgress section="assistente" />
        </div>
      </details>
    </div>
  )
}
