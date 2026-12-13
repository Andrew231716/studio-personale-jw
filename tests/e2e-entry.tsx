/**
 * Punto di ingresso per i test di apertura (tests/apertura-app.test.ts):
 * monta l'app vera e la rende guidabile dal test, come farebbe Andrea
 * toccando i pulsanti. Non fa parte dell'app pubblicata.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../src/App'
import { ErrorBoundary } from '../src/components/ErrorBoundary'
import { useAppStore } from '../src/store/useAppStore'
import { applyBackup, buildBackup, parseBackup } from '../src/lib/backup'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

;(window as unknown as { __jwTest: unknown }).__jwTest = {
  store: useAppStore,
  buildBackup,
  parseBackup,
  applyBackup,
}
