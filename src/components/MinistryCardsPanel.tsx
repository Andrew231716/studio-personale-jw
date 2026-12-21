import { AiSendNotice } from './AiSendNotice'
import { AltroMenu } from './AltroMenu'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Link2, Pencil, Plus, Printer, Search, Sparkles, Trash2 } from 'lucide-react'
import { confirmInApp } from './confirmInApp'
import { JwOpenButtons } from './JwOpenButtons'
import { ExpandableField } from './ExpandableField'
import { JwSearch } from './JwSearch'
import { CopyTextButton } from './CopyTextButton'
import { ShareTextButton } from './ShareTextButton'
import { buildMinistryCardText } from '../lib/ministryCardText'
import { decodeHtmlEntities } from '../lib/htmlText'
import { hasAiKeyConfigured } from '../lib/ai'
import { uid } from '../lib/id'
import {
  prepareMinistryCardWithAi,
  resolveMinistryLinkForCard,
  type MinistryLinkOutcome,
  type ResolvedMinistrySource,
} from '../lib/ministryAssist'
import {
  MINISTRY_CARD_TEMPLATES,
  cardLines,
  classifyJwError,
  emptyMinistryCard,
  jwSearchUrl,
  ministryCardFromSource,
  ministryCardFromTemplate,
} from '../lib/ministryCards'
import { useAppStore } from '../store/useAppStore'
import { ShowMoreButton } from './ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'
import type { JwResult, MinistryConversationCard } from '../types'

/**
 * Schede conversazione per il ministero.
 * Una scheda per tema: punti principali, domande frequenti, Scritture
 * collegate (solo riferimenti, con link su jw.org) e appunti per la visita.
 * Nasce vuota, da un esempio, da un link jw.org o da una ricerca su jw.org:
 * in questi ultimi due casi conserva titolo e link dell'articolo scelto.
 * Senza AI la scheda nasce comunque, da compilare a mano; con una chiave
 * AI si possono preparare punti, domande e Scritture in campi separati,
 * da verificare sull'articolo. Eliminata, va nel cestino per 30 giorni.
 */
export function MinistryCardsPanel() {
  const language = useAppStore((s) => s.settings.language)
  const cards = useAppStore((s) => s.ministryCards)
  const addCard = useAppStore((s) => s.addMinistryCard)
  const updateCard = useAppStore((s) => s.updateMinistryCard)
  const removeCard = useAppStore((s) => s.removeMinistryCard)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({
    title: '',
    points: '',
    questions: '',
    verses: '',
    visitNotes: '',
  })
  const [message, setMessage] = useState('')
  // Flusso di creazione da jw.org: un passo alla volta.
  const [flow, setFlow] = useState<'none' | 'link' | 'search'>('none')
  const [linkInput, setLinkInput] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkError, setLinkError] = useState('')
  const [pendingConfirm, setPendingConfirm] = useState<MinistryLinkOutcome | null>(null)
  const [cardQuery, setCardQuery] = useState('')
  const [visibleCards, setVisibleCards] = useState(LIST_PAGE_SIZE)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const searchLanding = useAppStore((state) => state.searchLanding)

  // Dalla ricerca globale: apri proprio quella scheda.
  const [handledLanding, setHandledLanding] = useState<string | null>(null)
  if (
    searchLanding?.kind === 'ministero' &&
    searchLanding.ministryKind !== 'nota' &&
    searchLanding.request !== handledLanding
  ) {
    setHandledLanding(searchLanding.request)
    setSelectedId(searchLanding.id)
    setEditing(false)
    setCardQuery('')
    setVisibleCards(Number.MAX_SAFE_INTEGER)
  }

  const selected = cards.find((c) => c.id === selectedId) || cards[0] || null
  const needle = cardQuery.trim().toLocaleLowerCase('it')
  const filteredCards = needle
    ? cards.filter((c) =>
        [decodeHtmlEntities(c.title), decodeHtmlEntities(c.sourceTitle || ''), c.points || '', c.questions, c.verses, c.visitNotes]
          .join(' ')
          .toLocaleLowerCase('it')
          .includes(needle),
      )
    : cards
  const pagedCards = pageOf(filteredCards, visibleCards)
  const aiKeyPresent = hasAiKeyConfigured()

  function aiHint(): string {
    return aiKeyPresent
      ? 'Puoi aggiungere punti, domande e Scritture a mano con Modifica, oppure prepararli con AI dal pulsante qui sotto.'
      : 'Puoi aggiungere punti, domande e Scritture a mano con Modifica. Se aggiungi una chiave AI in Impostazioni, potrai prepararli anche con AI.'
  }

  function createBlank() {
    const card = emptyMinistryCard()
    addCard(card)
    setSelectedId(card.id)
    setDraft({ title: card.title, points: '', questions: '', verses: '', visitNotes: '' })
    setEditing(true)
    setFlow('none')
    setMessage('Scheda nuova creata: scrivi titolo, punti, domande, Scritture e appunti.')
  }

  function createFromTemplate(templateId: string) {
    const template = MINISTRY_CARD_TEMPLATES.find((t) => t.id === templateId)
    if (!template) return
    const card = ministryCardFromTemplate(template)
    addCard(card)
    setSelectedId(card.id)
    setEditing(false)
    setMessage(`Scheda «${decodeHtmlEntities(card.title)}» aggiunta: puoi modificarla come vuoi.`)
  }

  function createFromSource(source: ResolvedMinistrySource | JwResult, note?: string) {
    const card = ministryCardFromSource({
      title: source.title,
      url: source.url,
      snippet: source.snippet,
      docid: source.docid,
      lank: source.lank,
    })
    addCard(card)
    setSelectedId(card.id)
    setEditing(false)
    setFlow('none')
    setPendingConfirm(null)
    setLinkError('')
    setAiError('')
    setMessage(
      `Scheda creata da «${decodeHtmlEntities(card.sourceTitle || card.title)}». ${note ? `${note} ` : ''}${aiHint()}`,
    )
  }

  async function submitLink() {
    const raw = linkInput.trim()
    if (!raw || linkBusy) return
    setLinkBusy(true)
    setLinkError('')
    setPendingConfirm(null)
    try {
      const outcome = await resolveMinistryLinkForCard(raw, language)
      if (outcome.status === 'ok') {
        createFromSource(
          outcome.source,
          outcome.usedItalianVersion
            ? 'Ho usato la versione italiana dello stesso articolo.'
            : undefined,
        )
        setLinkInput('')
      } else {
        // Articolo diverso o non italiano: mai in silenzio, decide Andrea.
        setPendingConfirm(outcome)
      }
    } catch (error) {
      setLinkError(classifyJwError(error).message)
    } finally {
      setLinkBusy(false)
    }
  }

  function confirmPending() {
    if (!pendingConfirm) return
    if (pendingConfirm.status === 'confirm-different') {
      createFromSource(pendingConfirm.candidate)
    } else if (pendingConfirm.status === 'confirm-non-italian') {
      createFromSource(
        pendingConfirm.source,
        'Scheda creata con l’articolo non in italiano, come hai scelto.',
      )
    }
    setLinkInput('')
  }

  async function prepareWithAi() {
    if (!selected || aiBusy) return
    const hasContent = Boolean(
      selected.points?.trim() || selected.questions.trim() || selected.verses.trim(),
    )
    if (hasContent) {
      const ok = await confirmInApp({
        title: 'Preparare di nuovo con AI?',
        message:
          'Punti, domande e Scritture già scritti in questa scheda verranno sostituiti da quelli preparati con AI. Titolo, link e appunti restano.',
        confirmLabel: 'Sostituisci con AI',
      })
      if (!ok) return
    }
    setAiBusy(true)
    setAiError('')
    try {
      const fields = await prepareMinistryCardWithAi(selected)
      updateCard(selected.id, { ...fields, preparedWithAi: true })
      setMessage(
        'Punti, domande e Scritture preparati con AI da titolo e anteprima: controllali sull’articolo prima di usarli.',
      )
    } catch (error) {
      // La scheda base resta salvata: si riprova solo la parte AI.
      setAiError(classifyJwError(error).message)
    } finally {
      setAiBusy(false)
    }
  }

  function startEdit() {
    if (!selected) return
    setDraft({
      title: selected.title,
      points: selected.points || '',
      questions: selected.questions,
      verses: selected.verses,
      visitNotes: selected.visitNotes,
    })
    setEditing(true)
  }

  function saveEdit() {
    if (!selected) return
    updateCard(selected.id, {
      title: draft.title.trim() || 'Scheda senza titolo',
      points: draft.points,
      questions: draft.questions,
      verses: draft.verses,
      visitNotes: draft.visitNotes,
    })
    setEditing(false)
    setMessage('Scheda salvata su questo dispositivo.')
  }

  function duplicate() {
    if (!selected) return
    const now = new Date().toISOString()
    const copy: MinistryConversationCard = {
      ...selected,
      id: uid('mincard'),
      title: `${decodeHtmlEntities(selected.title)} (copia)`,
      createdAt: now,
      updatedAt: now,
    }
    addCard(copy)
    setSelectedId(copy.id)
    setMessage('Copia creata: la trovi qui sotto, pronta da modificare.')
  }

  async function remove() {
    if (!selected) return
    const ok = await confirmInApp({
      title: 'Eliminare questa scheda?',
      message: `«${decodeHtmlEntities(selected.title)}» va nel cestino per 30 giorni. Puoi ripristinarla da Impostazioni → I tuoi dati → Cestino.`,
      confirmLabel: 'Elimina scheda',
      danger: true,
    })
    if (!ok) return
    removeCard(selected.id)
    setSelectedId(null)
    setEditing(false)
    setMessage('Scheda eliminata: resta nel cestino per 30 giorni.')
  }

  function sheet(card: MinistryConversationCard, forPrint: boolean) {
    const points = cardLines(card.points || '')
    const questions = cardLines(card.questions)
    const verses = cardLines(card.verses)
    const notes = card.visitNotes.trim()
    return (
      <article
        id={forPrint ? undefined : `studio-search-ministero-${card.id}`}
        tabIndex={forPrint ? undefined : -1}
        className={forPrint ? 'ministry-print-only ministry-card-sheet' : 'ministry-card-sheet'}
        aria-label={forPrint ? undefined : `Scheda ${decodeHtmlEntities(card.title)}`}
        aria-hidden={forPrint || undefined}
      >
        <h3>{decodeHtmlEntities(card.title)}</h3>
        {card.sourceTitle && (
          <div>
            <h4>Articolo su jw.org</h4>
            <p style={{ margin: 0 }}>{decodeHtmlEntities(card.sourceTitle)}</p>
            {card.sourceSnippet && (
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                Anteprima da jw.org: {card.sourceSnippet}
              </p>
            )}
            {!forPrint && card.sourceUrl && (
              <JwOpenButtons
                url={card.sourceUrl}
                lank={card.sourceLank}
                docid={card.sourceDocid}
                language={language}
              />
            )}
            {forPrint && card.sourceUrl && (
              <p className="muted" style={{ margin: '0.25rem 0', overflowWrap: 'anywhere' }}>
                {card.sourceUrl}
              </p>
            )}
            {card.preparedWithAi && (
              <p className="muted" style={{ margin: '0.25rem 0' }}>
                Punti, domande e Scritture preparati con AI da titolo e anteprima:
                controllali sull’articolo prima di usarli.
              </p>
            )}
          </div>
        )}
        <h4>Punti principali</h4>
        {points.length ? (
          <ul>
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nessun punto ancora. Tocca Modifica per aggiungerli.</p>
        )}
        <h4>Domande frequenti</h4>
        {questions.length ? (
          <ul>
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nessuna domanda ancora. Tocca Modifica per aggiungerle.</p>
        )}
        <h4>Scritture collegate</h4>
        {verses.length ? (
          <ul>
            {verses.map((verse) => (
              <li key={verse}>
                {verse}{' '}
                {!forPrint && (
                  <a
                    className="no-print"
                    href={jwSearchUrl(verse, language)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Cerca su jw.org
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nessuna Scrittura ancora. Tocca Modifica per aggiungerle.</p>
        )}
        <h4>Appunti per la visita</h4>
        {notes ? (
          <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{notes}</p>
        ) : (
          <p className="muted">Nessun appunto ancora. Tocca Modifica per scriverli.</p>
        )}
        {!forPrint && !card.sourceUrl && (
          <p className="muted no-print" style={{ marginBottom: 0 }}>
            <a href={jwSearchUrl(card.title, language)} target="_blank" rel="noreferrer">
              Cerca questo tema su jw.org
            </a>
          </p>
        )}
      </article>
    )
  }

  return (
    <section className="panel" aria-label="Schede conversazione">
      <p className="section-kicker">Conversazioni</p>
      <h2>Schede conversazione</h2>
      <p className="lede">
        Una scheda per tema: punti principali, domande frequenti, Scritture collegate e
        appunti per la visita. Puoi crearla da un articolo di jw.org: la scheda conserva
        titolo e link, e i punti li scrivi tu. Tutto resta sul tuo dispositivo.
      </p>

      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn accent" type="button" onClick={createBlank}>
          <Plus size={16} /> Nuova scheda
        </button>
        <button
          className="btn secondary"
          type="button"
          aria-expanded={flow === 'link'}
          onClick={() => {
            setFlow(flow === 'link' ? 'none' : 'link')
            setLinkError('')
            setPendingConfirm(null)
          }}
        >
          <Link2 size={16} /> Da un link jw.org
        </button>
        <button
          className="btn secondary"
          type="button"
          aria-expanded={flow === 'search'}
          onClick={() => setFlow(flow === 'search' ? 'none' : 'search')}
        >
          <Search size={16} /> Cerca su jw.org
        </button>
      </div>

      {flow === 'link' && (
        <div className="stack" style={{ gap: '0.75rem', marginTop: '0.85rem' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="mincard-link">Incolla il link dell’articolo o del video</label>
            <input
              id="mincard-link"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="https://www.jw.org/it/…"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void submitLink()
                }
              }}
            />
            <p className="muted">
              Nasce una scheda con titolo, link e anteprima breve. Punti, domande e
              Scritture li aggiungi tu, a mano{aiKeyPresent ? ' o con AI' : ''}.
            </p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button
              className="btn accent"
              type="button"
              disabled={linkBusy || !linkInput.trim()}
              onClick={() => void submitLink()}
            >
              {linkBusy ? 'Sto preparando la scheda…' : 'Crea scheda da questo link'}
            </button>
            <button
              className="btn discreto"
              type="button"
              onClick={() => {
                setFlow('none')
                setLinkError('')
                setPendingConfirm(null)
              }}
            >
              Annulla
            </button>
          </div>
          {linkError && (
            <div className="stack" style={{ gap: '0.5rem' }}>
              <p className="error-text" role="alert" style={{ margin: 0 }}>
                {linkError}
              </p>
              <button
                className="btn secondary small"
                type="button"
                disabled={linkBusy || !linkInput.trim()}
                onClick={() => void submitLink()}
              >
                Riprova
              </button>
            </div>
          )}
          {pendingConfirm?.status === 'confirm-different' && (
            <div className="stack" style={{ gap: '0.5rem' }} role="alert">
              <p style={{ margin: 0 }}>
                Non ho trovato proprio l’articolo del tuo link. Su jw.org ho trovato{' '}
                <strong>«{decodeHtmlEntities(pendingConfirm.candidate.title)}»</strong>: è un articolo
                diverso. Vuoi creare la scheda con questo?
              </p>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn accent" type="button" onClick={confirmPending}>
                  Usa questo articolo
                </button>
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                >
                  Annulla
                </button>
              </div>
            </div>
          )}
          {pendingConfirm?.status === 'confirm-non-italian' && (
            <div className="stack" style={{ gap: '0.5rem' }} role="alert">
              <p style={{ margin: 0 }}>
                Questo link non è in italiano e non ho trovato la versione italiana dello
                stesso articolo. L’articolo è{' '}
                <strong>«{decodeHtmlEntities(pendingConfirm.source.title)}»</strong>. Vuoi creare la scheda
                comunque con questo articolo?
              </p>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn accent" type="button" onClick={confirmPending}>
                  Crea scheda comunque
                </button>
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                >
                  Annulla
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {flow === 'search' && (
        <div className="stack" style={{ gap: '0.75rem', marginTop: '0.85rem' }}>
          <p className="muted" style={{ margin: 0 }}>
            Cerca un tema, poi tocca <strong>Crea scheda</strong> sull’articolo che vuoi.
            Con <strong>Salva per dopo</strong> lo tieni in Da leggere.
          </p>
          <JwSearch
            language={language}
            compact
            onCreateCard={(result) => createFromSource(result)}
          />
          <button className="btn discreto" type="button" onClick={() => setFlow('none')}>
            Chiudi la ricerca
          </button>
        </div>
      )}

      <details className="how-it-works">
        <summary>Parti da un esempio</summary>
        <p className="muted" style={{ margin: '0.35rem 0 0.6rem' }}>
          Tocca un tema: nasce una tua copia, da modificare come vuoi. L’esempio resta com’è.
        </p>
        <div className="chip-row">
          {MINISTRY_CARD_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              className="chip"
              onClick={() => createFromTemplate(template.id)}
            >
              {template.title}
            </button>
          ))}
        </div>
      </details>

      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}

      {cards.length === 0 ? (
        <div className="empty">
          Nessuna scheda ancora. Tocca <strong>Nuova scheda</strong>,{' '}
          <strong>Da un link jw.org</strong> oppure <strong>Cerca su jw.org</strong>.
        </div>
      ) : (
        <>
          <div className="field" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor="mincard-search">Cerca tra le tue schede ({cards.length})</label>
            <input
              id="mincard-search"
              type="search"
              value={cardQuery}
              placeholder="Titolo, punto, domanda o Scrittura…"
              onChange={(e) => {
                setCardQuery(e.target.value)
                setVisibleCards(LIST_PAGE_SIZE)
              }}
            />
          </div>
          {filteredCards.length === 0 && (
            <div className="empty" role="status">
              Nessuna scheda con «{cardQuery.trim()}». Prova un’altra parola o cancella la ricerca.
            </div>
          )}
          <div className="stack ministry-card-list" style={{ gap: '0.5rem' }}>
            {pagedCards.visible.map((card) => (
              <button
                key={card.id}
                type="button"
                className={`btn ${selected?.id === card.id ? '' : 'secondary'}`}
                aria-pressed={selected?.id === card.id}
                onClick={() => {
                  setSelectedId(card.id)
                  setEditing(false)
                  setMessage('')
                  setAiError('')
                }}
              >
                {decodeHtmlEntities(card.title)}
              </button>
            ))}
            <ShowMoreButton
              remaining={pagedCards.remaining}
              label="Mostra altre schede"
              onShowMore={() => setVisibleCards((count) => count + LIST_PAGE_SIZE)}
            />
          </div>

          {selected && !editing && (
            <>
              {sheet(selected, false)}
              {selected.sourceUrl && (
                <div className="stack no-print" style={{ gap: '0.5rem' }}>
                  {aiKeyPresent && (
                    <AiSendNotice what="solo il titolo e la breve anteprima dell’articolo scelto (non i tuoi appunti per la visita), quando tocchi il pulsante qui sotto," />
                  )}
                  {aiKeyPresent ? (
                    <button
                      className="btn secondary"
                      type="button"
                      disabled={aiBusy}
                      onClick={() => void prepareWithAi()}
                    >
                      <Sparkles size={16} />
                      {aiBusy
                        ? 'Sto preparando con l’AI…'
                        : 'Prepara punti, domande e Scritture con AI'}
                    </button>
                  ) : (
                    <p className="muted" style={{ margin: 0 }}>
                      Punti, domande e Scritture li aggiungi a mano con Modifica. Se
                      aggiungi una chiave AI in Impostazioni, potrai prepararli anche con
                      AI.
                    </p>
                  )}
                  {aiError && (
                    <div className="stack" style={{ gap: '0.5rem' }}>
                      <p className="error-text" role="alert" style={{ margin: 0 }}>
                        {aiError}
                      </p>
                      <button
                        className="btn secondary small"
                        type="button"
                        disabled={aiBusy}
                        onClick={() => void prepareWithAi()}
                      >
                        Riprova con AI
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="row no-print" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' }}>
                <button className="btn secondary" type="button" onClick={startEdit}>
                  <Pencil size={16} /> Modifica
                </button>
                <CopyTextButton
                  label="Copia scheda"
                  className="btn secondary"
                  text={() => buildMinistryCardText(selected)}
                />
                <ShareTextButton
                  label="Condividi"
                  title={decodeHtmlEntities(selected.title)}
                  filename="scheda-ministero.txt"
                  text={() => buildMinistryCardText(selected)}
                />
                <AltroMenu ariaLabel="Altro: altre azioni per la scheda conversazione">
                  <button type="button" onClick={() => window.print()}>
                    <Printer size={16} /> Stampa scheda
                  </button>
                  <button type="button" onClick={duplicate}>
                    <Copy size={16} /> Duplica scheda
                  </button>
                  <button type="button" className="danger" onClick={() => void remove()}>
                    <Trash2 size={16} /> Elimina scheda
                  </button>
                </AltroMenu>
              </div>
              <p className="muted no-print" style={{ marginBottom: 0 }}>
                «Copia scheda» e «Condividi» includono titolo, articolo su
                jw.org, punti, domande e Scritture collegate: i tuoi appunti
                per la visita restano privati e non vengono copiati né
                condivisi. La stampa include solo questa scheda: titolo
                {selected.sourceTitle
                  ? ', articolo su jw.org con anteprima e link'
                  : ''}
                , punti principali, domande frequenti, Scritture collegate e i tuoi
                appunti per la visita. Su iPhone si apre l’anteprima: da lì puoi
                stampare o salvare in PDF scegliendo dove metterlo.
              </p>
            </>
          )}

          {selected && editing && (
            <div className="stack" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label htmlFor="mincard-title">Titolo</label>
                <input
                  id="mincard-title"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="Es. Perché c’è tanta sofferenza?"
                />
              </div>
              <ExpandableField
                label="Punti principali"
                value={draft.points}
                onChange={(value) => setDraft({ ...draft, points: value })}
                placeholder={'Un punto per riga, con parole tue.\nEs. Geova capisce il nostro dolore.'}
              />
              <p className="muted" style={{ margin: 0 }}>Un punto per riga.</p>
              <ExpandableField
                label="Domande frequenti"
                value={draft.questions}
                onChange={(value) => setDraft({ ...draft, questions: value })}
                placeholder={'Una domanda per riga.\nEs. Dio si interessa di me?'}
              />
              <p className="muted" style={{ margin: 0 }}>Una domanda per riga.</p>
              <ExpandableField
                label="Scritture collegate"
                value={draft.verses}
                onChange={(value) => setDraft({ ...draft, verses: value })}
                placeholder={'Un riferimento per riga.\nEs. Salmo 34:18'}
              />
              <p className="muted" style={{ margin: 0 }}>Solo il riferimento, uno per riga. La scrittura la leggi su jw.org.</p>
              <ExpandableField
                label="Appunti per la visita"
                value={draft.visitNotes}
                onChange={(value) => setDraft({ ...draft, visitNotes: value })}
                placeholder={'Cosa dire, cosa portare, cosa ricordare…'}
              />
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button className="btn accent" type="button" onClick={saveEdit}>
                  Salva scheda
                </button>
                <button
                  className="btn discreto"
                  type="button"
                  onClick={() => setEditing(false)}
                >
                  Annulla
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {selected &&
        typeof document !== 'undefined' &&
        createPortal(sheet(selected, true), document.body)}
    </section>
  )
}
