import { useMemo, useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import {
  countDueReviewCards,
  dueReviewCards,
  nextReviewLabel,
  rememberReviewCard,
  reviewAgainCard,
  studiedAgoLabel,
  type ReviewCard,
} from '../lib/review'
import { useAppStore } from '../store/useAppStore'

/**
 * Ripasso gentile in Home «Oggi» (proposta 17).
 * Punti chiave e versetti degli studi passati tornano dopo 1 giorno,
 * una settimana e un mese. Niente punteggi: solo «Lo ricordo» e
 * «Da rivedere». Se non c'è niente da ripassare, il pannello non
 * compare e la Home resta pulita.
 */
export function ReviewPanel() {
  const logs = useAppStore((s) => s.sessionLogs)
  const progress = useAppStore((s) => s.reviewProgress)
  const saveReviewProgress = useAppStore((s) => s.saveReviewProgress)
  const [message, setMessage] = useState('')
  const [now] = useState(() => new Date())

  const due = useMemo(() => dueReviewCards(logs, progress, now, 3), [logs, progress, now])
  const dueTotal = useMemo(() => countDueReviewCards(logs, progress, now), [logs, progress, now])

  if (due.length === 0 && !message) return null

  function remember(card: ReviewCard) {
    saveReviewProgress(rememberReviewCard(card))
    setMessage(
      card.stage >= 2
        ? 'Bene: questa scheda ha finito il suo percorso.'
        : card.stage === 1
          ? 'Bene: torna tra circa un mese.'
          : 'Bene: torna tra circa una settimana.',
    )
  }

  function reviewAgain(card: ReviewCard) {
    saveReviewProgress(reviewAgainCard(card))
    setMessage('Va bene: torna domani, con calma.')
  }

  return (
    <section className="section panel review-panel" aria-label="Ripasso gentile">
      <p className="section-kicker">Ripasso gentile</p>
      <h2>Un piccolo ripasso</h2>
      <p className="lede">
        Punti chiave e Scritture dei tuoi studi tornano dopo 1 giorno, una settimana e un mese.
        Nessun punteggio: leggi, poi scegli con calma.
      </p>
      {message && (
        <p className="muted" role="status" style={{ margin: 0 }}>
          {message}
        </p>
      )}
      {due.length === 0 ? (
        <div className="row">
          <button className="btn secondary" type="button" onClick={() => setMessage('')}>
            A posto
          </button>
        </div>
      ) : (
        <>
          <div className="stack" style={{ gap: '0.75rem' }}>
            {due.map((card) => (
              <article key={card.id} className="review-card">
                <p className="muted" style={{ margin: 0 }}>
                  <span className="badge">
                    {card.kind === 'versetto' ? 'Scrittura' : 'Punto chiave'}
                  </span>{' '}
                  {card.topicTitle} · {studiedAgoLabel(card.studiedAt, now)}
                </p>
                <p className="review-card-text">{card.text}</p>
                <p className="muted" style={{ margin: 0 }}>
                  {nextReviewLabel(card)}
                </p>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <button className="btn secondary" type="button" onClick={() => remember(card)}>
                    <Check size={16} /> Lo ricordo
                  </button>
                  <button
                    className="btn discreto"
                    type="button"
                    onClick={() => reviewAgain(card)}
                  >
                    <RotateCcw size={16} /> Da rivedere
                  </button>
                </div>
              </article>
            ))}
          </div>
          {dueTotal > due.length && (
            <p className="muted" style={{ margin: 0 }}>
              Ce ne sono altre {dueTotal - due.length}: le vedrai dopo queste, senza fretta.
            </p>
          )}
        </>
      )}
    </section>
  )
}
