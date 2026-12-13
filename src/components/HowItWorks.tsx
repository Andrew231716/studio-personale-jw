export function HowItWorks({ steps }: { steps: string[] }) {
  return (
    <details className="how-it-works">
      <summary>Come funziona</summary>
      <ol>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  )
}
