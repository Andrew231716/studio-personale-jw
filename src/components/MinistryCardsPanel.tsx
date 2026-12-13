import { AltroMenu } from './AltroMenu'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import { confirmInApp } from './confirmInApp'
import { uid } from '../lib/id'
import {
  MINISTRY_CARD_TEMPLATES,
  cardLines,
  emptyMinistryCard,
  jwSearchUrl,
  ministryCardFromTemplate,
} from '../lib/ministryCards'
import { useAppStore } from '../store/useAppStore'
import type { MinistryConversationCard } from '../types'

/**
 * Schede conversazione per il ministero (proposta 18).
 * Domande frequenti, versetti collegati (solo riferimenti, con link
 * di ricerca su jw.org) e appunti per la visita. Le schede si creano
 * vuote o da un esempio, si modificano, si duplicano, si stampano
 * pulite e, se eliminate, vanno nel cestino per 30 giorni.
 */
export function MinistryCardsPanel() {
  const language = useAppStore((s) => s.settings.language)
  const cards = useAppStore((s) => s.ministryCards)
  const addCard = useAppStore((s) => s.addMinistryCard)
  const updateCard = useAppStore((s) => s.updateMinistryCard)
  const removeCard = useAppStore((s) => s.removeMinistryCard)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', questions: '', verses: '', visitNotes: '' })
  const [message, setMessage] = useState('')

  const selected = cards.find((c) => c.id === selectedId) || cards[0] || null

  function createBlank() {
    const card = emptyMinistryCard()
    addCard(card)
    setSelectedId(card.id)
    setDraft({ title: card.title, questions: '', verses: '', visitNotes: '' })
    setEditing(true)
    setMessage('Scheda nuova creata: scrivi titolo, domande, versetti e appunti.')
  }

  function createFromTemplate(templateId: string) {
    const template = MINISTRY_CARD_TEMPLATES.find((t) => t.id === templateId)
    if (!template) return
    const card = ministryCardFromTemplate(template)
    addCard(card)
    setSelectedId(card.id)
    setEditing(false)
    setMessage(`Scheda «${card.title}» aggiunta: puoi modificarla come vuoi.`)
  }

  function startEdit() {
    if (!selected) return
    setDraft({
      title: selected.title,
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
      title: `${selected.title} (copia)`,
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
      message: `«${selected.title}» va nel cestino per 30 giorni. Puoi ripristinarla da Impostazioni → I tuoi dati → Cestino.`,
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
    const questions = cardLines(card.questions)
    const verses = cardLines(card.verses)
    const notes = card.visitNotes.trim()
    return (
      <article
        className={forPrint ? 'ministry-print-only ministry-card-sheet' : 'ministry-card-sheet'}
        aria-label={forPrint ? undefined : `Scheda ${card.title}`}
        aria-hidden={forPrint || undefined}
      >
        <h3>{card.title}</h3>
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
        <h4>Versetti collegati</h4>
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
          <p className="muted">Nessun versetto ancora. Tocca Modifica per aggiungerli.</p>
        )}
        <h4>Appunti per la visita</h4>
        {notes ? (
          <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{notes}</p>
        ) : (
          <p className="muted">Nessun appunto ancora. Tocca Modifica per scriverli.</p>
        )}
        {!forPrint && (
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
        Una scheda per tema: domande frequenti, versetti collegati e appunti per la visita.
        I versetti sono solo riferimenti: li leggi su jw.org con il link. Tutto resta sul tuo
        dispositivo.
      </p>

      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn accent" type="button" onClick={createBlank}>
          <Plus size={16} /> Nuova scheda
        </button>
      </div>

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
          Nessuna scheda ancora. Tocca <strong>Nuova scheda</strong> oppure parti da un esempio.
        </div>
      ) : (
        <>
          <div className="stack ministry-card-list" style={{ gap: '0.5rem' }}>
            {cards.map((card) => (
              <button
                key={card.id}
                type="button"
                className={`btn ${selected?.id === card.id ? '' : 'secondary'}`}
                aria-pressed={selected?.id === card.id}
                onClick={() => {
                  setSelectedId(card.id)
                  setEditing(false)
                  setMessage('')
                }}
              >
                {card.title}
              </button>
            ))}
          </div>

          {selected && !editing && (
            <>
              {sheet(selected, false)}
              <div className="row no-print" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-start' }}>
                <button className="btn secondary" type="button" onClick={startEdit}>
                  <Pencil size={16} /> Modifica
                </button>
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
                La stampa mostra solo questa scheda, pulita. Su iPhone si apre l’anteprima: da lì
                puoi stampare o salvare in PDF.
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
              <div className="field">
                <label htmlFor="mincard-questions">Domande frequenti</label>
                <textarea
                  id="mincard-questions"
                  value={draft.questions}
                  onChange={(e) => setDraft({ ...draft, questions: e.target.value })}
                  rows={4}
                  placeholder={'Una domanda per riga.\nEs. Dio si interessa di me?'}
                />
                <p className="muted">Una domanda per riga.</p>
              </div>
              <div className="field">
                <label htmlFor="mincard-verses">Versetti collegati</label>
                <textarea
                  id="mincard-verses"
                  value={draft.verses}
                  onChange={(e) => setDraft({ ...draft, verses: e.target.value })}
                  rows={4}
                  placeholder={'Un riferimento per riga.\nEs. Salmo 34:18'}
                />
                <p className="muted">
                  Solo il riferimento, uno per riga. Il testo lo leggi su jw.org.
                </p>
              </div>
              <div className="field">
                <label htmlFor="mincard-notes">Appunti per la visita</label>
                <textarea
                  id="mincard-notes"
                  value={draft.visitNotes}
                  onChange={(e) => setDraft({ ...draft, visitNotes: e.target.value })}
                  rows={5}
                  placeholder="Cosa dire, cosa portare, cosa ricordare…"
                />
              </div>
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
