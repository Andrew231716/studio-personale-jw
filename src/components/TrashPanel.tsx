import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { TRASH_DAYS, TRASH_KIND_LABELS, pruneTrash, trashDaysLeft } from '../lib/trash'
import { AltroMenu } from './AltroMenu'
import { confirmInApp } from './confirmInApp'
import { ShowMoreButton } from './ShowMoreButton'
import { LIST_PAGE_SIZE, pageOf } from '../lib/listPage'

/**
 * Cestino: ciò che elimini resta qui 30 giorni. Puoi ripristinarlo
 * con un tocco oppure cancellarlo per sempre. Dopo 30 giorni
 * sparisce da solo.
 */
export function TrashPanel() {
  const trash = useAppStore((s) => s.trash)
  const restoreTrashItem = useAppStore((s) => s.restoreTrashItem)
  const deleteTrashItemForever = useAppStore((s) => s.deleteTrashItemForever)
  const emptyTrash = useAppStore((s) => s.emptyTrash)
  const items = pruneTrash(trash)
  const [msg, setMsg] = useState('')
  const [visibleItems, setVisibleItems] = useState(LIST_PAGE_SIZE)

  return (
    <section className="panel" aria-label="Cestino">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <h2 id="settings-trash">Cestino</h2>
        {items.length > 0 && (
          <AltroMenu ariaLabel="Altro: altre azioni per il cestino">
          <button
            className="danger"
              type="button"
            onClick={async () => {
              const ok = await confirmInApp({
                title: 'Svuotare il cestino?',
                message: `${items.length} ${items.length === 1 ? 'elemento verrà cancellato' : 'elementi verranno cancellati'} per sempre. Non si può annullare.`,
                confirmLabel: 'Svuota il cestino',
                danger: true,
              })
              if (ok) emptyTrash()
            }}
          >
            <Trash2 size={16} /> Svuota il cestino
          </button>
          </AltroMenu>
        )}
      </div>
      <p className="lede">
        Ciò che elimini resta qui per {TRASH_DAYS} giorni: puoi ripristinarlo con un tocco.
        Dopo {TRASH_DAYS} giorni viene cancellato da solo.
      </p>
      {msg && (
        <p className="muted" role="status" style={{ margin: '0 0 0.65rem' }}>
          {msg}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted">Il cestino è vuoto.</p>
      ) : (
        <>
          <div className="stack" style={{ gap: '0.6rem' }}>
            {pageOf(items, visibleItems).visible.map((entry) => {
              const days = trashDaysLeft(entry.deletedAt)
              return (
                <div
                  key={entry.id}
                  className="row"
                  style={{
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    alignItems: 'center',
                  }}
                >
                  <span>
                    <strong>{entry.title}</strong>
                    <span className="muted" style={{ display: 'block' }}>
                      {TRASH_KIND_LABELS[entry.kind]} · eliminato il{' '}
                      {new Date(entry.deletedAt).toLocaleDateString('it-IT')} ·{' '}
                      {days === 0
                        ? 'si cancella oggi'
                        : days === 1
                          ? 'si cancella domani'
                          : `si cancella tra ${days} giorni`}
                    </span>
                  </span>
                  <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => {
                        restoreTrashItem(entry.id)
                        setMsg(`«${entry.title}» ripristinato: lo trovi di nuovo al suo posto.`)
                      }}
                    >
                      <RotateCcw size={16} /> Ripristina
                    </button>
                    <AltroMenu ariaLabel={`Altro: altre azioni per ${entry.title}`}>
                    <button
                      className="danger"
                      type="button"
                      onClick={async () => {
                        const ok = await confirmInApp({
                          title: 'Cancellare per sempre?',
                          message: `«${entry.title}» verrà cancellato per sempre. Non si può annullare.`,
                          confirmLabel: 'Cancella per sempre',
                          danger: true,
                        })
                        if (ok) deleteTrashItemForever(entry.id)
                      }}
                    >
                      <Trash2 size={16} /> Cancella per sempre
                    </button>
                    </AltroMenu>
                  </span>
                </div>
              )
            })}
            <ShowMoreButton
              remaining={pageOf(items, visibleItems).remaining}
              label="Mostra altri elementi"
              onShowMore={() => setVisibleItems((count) => count + LIST_PAGE_SIZE)}
            />
          </div>
        </>
      )}
    </section>
  )
}
