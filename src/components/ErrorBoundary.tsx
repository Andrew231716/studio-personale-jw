import { Component, type ErrorInfo, type ReactNode } from 'react'
import { RefreshCw, RotateCcw } from 'lucide-react'

type Props = {
  children: ReactNode
  /** Quando cambia (es. cambio sezione), l'errore si azzera e si riprova. */
  resetKey?: string
}

type State = { hasError: boolean; lastResetKey?: string }

/**
 * Rete di sicurezza: se una sezione va in errore, niente schermata bianca.
 * Mostra un messaggio semplice in italiano e due vie d'uscita.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, lastResetKey: undefined }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Solo per chi sviluppa: all'utente mostriamo il messaggio semplice.
    console.error('Errore nella sezione:', error, info.componentStack)
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.lastResetKey) {
      return { hasError: false, lastResetKey: props.resetKey }
    }
    return null
  }

  private retry = () => this.setState({ hasError: false })

  private reload = () => window.location.reload()

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <section className="error-panel" role="alert">
        <h2>Qualcosa è andato storto</h2>
        <p>
          Questa parte dell'app non si è aperta bene. I tuoi dati sono al sicuro:
          restano salvati su questo dispositivo.
        </p>
        <p>Prova così, in ordine:</p>
        <ol>
          <li>Tocca «Riprova»: spesso basta questo.</li>
          <li>Se non va, tocca «Ricarica la pagina».</li>
          <li>Se succede ancora, chiudi e riapri l'app.</li>
        </ol>
        <div className="error-panel-actions">
          <button type="button" className="btn" onClick={this.retry}>
            <RotateCcw size={16} /> Riprova
          </button>
          <button type="button" className="btn secondary" onClick={this.reload}>
            <RefreshCw size={16} /> Ricarica la pagina
          </button>
        </div>
      </section>
    )
  }
}
