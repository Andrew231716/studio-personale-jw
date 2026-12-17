import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Volume2 } from 'lucide-react'
import {
  appendDictatedChunk,
  createDictation,
  speechDictationSupportNote,
  speechDictationSupported,
} from '../lib/speechDictation'
import { getNarrationController } from '../lib/speechNarration'
import {
  VOICE_COMMANDS_HELP,
  parseVoiceCommand,
  spokenStepText,
} from '../lib/voiceSession'
import { useAppStore } from '../store/useAppStore'

interface Props {
  stepTitle: string
  stepHint: string
  /** Appunto attuale di questo passo. */
  value: string
  onChangeValue: (value: string) => void
  onNext: () => void
  onBack: () => void
  canBack: boolean
  isLast: boolean
  /** Versione piccola: due pulsanti accanto al campo, aiuto chiuso. */
  compact?: boolean
}

/**
 * Sessione vocale mani libere: ascolta il passo, detta gli appunti,
 * comandi semplici «avanti / indietro / ripeti / ferma».
 * Se il browser non supporta la dettatura, lo dice chiaro e resta la tastiera.
 */
export function VoiceSessionPanel({
  stepTitle,
  stepHint,
  value,
  onChangeValue,
  onNext,
  onBack,
  canBack,
  isLast,
  compact = false,
}: Props) {
  const narrationVoice = useAppStore((s) => s.settings.narrationVoice || 'isabella')
  const narrationEngine = useAppStore((s) => s.settings.narrationEngine || 'neural')
  const [listening, setListening] = useState(false)
  const [status, setStatus] = useState('')
  const dictationRef = useRef<ReturnType<typeof createDictation> | null>(null)
  const valueRef = useRef(value)
  useEffect(() => {
    valueRef.current = value
  }, [value])
  const supported = speechDictationSupported()

  function speakStep() {
    getNarrationController().speak(spokenStepText(stepTitle, stepHint, valueRef.current), {
      voice: narrationVoice,
      engine: narrationEngine,
    })
    setStatus('Sto leggendo il passo. Tocca «Ferma la voce» per interrompere.')
  }

  function stopAll(message = '') {
    void dictationRef.current?.stop()
    dictationRef.current = null
    getNarrationController().stop()
    setListening(false)
    if (message) setStatus(message)
  }

  useEffect(() => () => stopAll(), [])

  function handleFinal(text: string) {
    const command = parseVoiceCommand(text)
    if (command === 'avanti') {
      setStatus(isLast ? 'Ultimo passo: completo la sessione.' : 'Vado al passo successivo.')
      onNext()
      return
    }
    if (command === 'indietro') {
      if (canBack) {
        setStatus('Torno al passo precedente.')
        onBack()
      } else {
        setStatus('Sei già al primo passo.')
      }
      return
    }
    if (command === 'ripeti') {
      speakStep()
      return
    }
    if (command === 'ferma') {
      stopAll('Voce fermata. I tuoi appunti sono salvati.')
      return
    }
    if (text.trim()) {
      onChangeValue(appendDictatedChunk(valueRef.current, text.trim()))
      setStatus('Appunto aggiunto a questo passo.')
    }
  }

  function toggleListening() {
    if (listening) {
      stopAll('Dettatura fermata. I tuoi appunti sono salvati.')
      return
    }
    const dictation = createDictation('it-IT')
    dictationRef.current = dictation
    setListening(true)
    setStatus('Ti ascolto. Detta gli appunti, oppure di’ «avanti», «indietro», «ripeti», «ferma».')
    dictation.start({
      onPartial: () => undefined,
      onFinal: handleFinal,
      onError: (message) => {
        setListening(false)
        setStatus(message || 'Dettatura non riuscita. Puoi scrivere con la tastiera.')
      },
      onEnd: () => setListening(false),
    })
  }

  if (compact) {
    return (
      <div className="voice-compact" aria-label="Sessione vocale mani libere">
        <div className="row voice-compact-row">
          <button className="btn secondary small" type="button" onClick={speakStep}>
            <Volume2 size={16} aria-hidden /> Ascolta il passo
          </button>
          <button
            className="btn secondary small"
            type="button"
            onClick={() => stopAll('Voce fermata.')}
          >
            Ferma la voce
          </button>
          <button
            className="btn secondary small"
            type="button"
            onClick={toggleListening}
            disabled={!supported}
            aria-pressed={listening}
            aria-label={listening ? 'Ferma la dettatura' : 'Detta gli appunti'}
          >
            {listening ? <MicOff size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
            {listening ? 'Ferma la dettatura' : 'Detta gli appunti'}
          </button>
          <details className="voice-help">
            <summary>Comandi vocali</summary>
            <p className="muted">{VOICE_COMMANDS_HELP}</p>
          </details>
        </div>
        {!supported && (
          <p className="muted" role="note">
            {speechDictationSupportNote() ||
              'Su questo browser la dettatura non è disponibile: puoi comunque ascoltare il passo e scrivere con la tastiera.'}
          </p>
        )}
        {status && (
          <p className="muted voice-status" role="status" aria-live="polite">
            {status}
          </p>
        )}
      </div>
    )
  }

  return (
    <section className="panel voice-session" aria-label="Sessione vocale mani libere">
      <p className="section-kicker">Mani libere</p>
      <h3 style={{ marginTop: 0 }}>Sessione vocale</h3>
      <p className="muted">{VOICE_COMMANDS_HELP}</p>
      {!supported && (
        <p className="muted" role="note">
          {speechDictationSupportNote() ||
            'Su questo browser la dettatura non è disponibile: puoi comunque ascoltare il passo e scrivere con la tastiera.'}
        </p>
      )}
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn secondary" type="button" onClick={speakStep}>
          <Volume2 size={16} aria-hidden /> Ascolta il passo
        </button>
        <button
          className="btn accent"
          type="button"
          onClick={toggleListening}
          disabled={!supported}
          aria-pressed={listening}
        >
          {listening ? <MicOff size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
          {listening ? 'Ferma la dettatura' : 'Detta gli appunti'}
        </button>
        <button className="btn secondary" type="button" onClick={() => stopAll('Voce fermata.')}>
          Ferma la voce
        </button>
      </div>
      <p className="muted" role="status" aria-live="polite" style={{ marginBottom: 0 }}>
        {status}
      </p>
    </section>
  )
}
