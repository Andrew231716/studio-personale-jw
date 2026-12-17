import { LIST_PAGE_SIZE } from '../lib/listPage'

/**
 * «Mostra altri» per le liste lunghe: dice quanti restano, così
 * Andrea sa che sotto c’è ancora qualcosa senza scorrerlo tutto.
 */
export function ShowMoreButton({
  remaining,
  onShowMore,
  label = 'Mostra altri',
}: {
  remaining: number
  onShowMore: () => void
  label?: string
}) {
  if (remaining <= 0) return null
  return (
    <button
      className="btn secondary"
      type="button"
      onClick={onShowMore}
      aria-label={`${label}: ancora ${remaining}`}
    >
      {label} ({remaining} ancora)
    </button>
  )
}

export { LIST_PAGE_SIZE }
