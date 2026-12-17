import { createRoot } from 'react-dom/client'
import { ConfirmDialog, UndoToast, type ConfirmOptions } from './confirmDialogParts'

export type { ConfirmOptions }

function mount(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(node)
  return () => {
    root.unmount()
    host.remove()
  }
}

/**
 * Conferma dentro l'app, al posto della finestra di sistema:
 * testi chiari in italiano, pulsanti grandi, scelta sicura già selezionata.
 */
export function confirmInApp(options: ConfirmOptions | string): Promise<boolean> {
  const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options
  if (typeof document === 'undefined') return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (value: boolean) => {
      if (settled) return
      settled = true
      close()
      resolve(value)
    }
    const close = mount(<ConfirmDialog options={opts} resolve={finish} />)
  })
}

/** Avviso con «Annulla eliminazione» per qualche secondo dopo un'eliminazione. */
export function showUndoToast(
  message: string,
  onUndo: () => void,
  undoLabel?: string,
): void {
  if (typeof document === 'undefined') return
  let closed = false
  const dismiss = () => {
    if (closed) return
    closed = true
    close()
  }
  const close = mount(
    <UndoToast message={message} onUndo={onUndo} dismiss={dismiss} undoLabel={undoLabel} />,
  )
}
