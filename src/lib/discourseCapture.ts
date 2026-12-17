/**
 * Cattura Discorso offline-first:
 * - Registrazione audio locale (sempre, anche offline), con
 *   Pausa/Riprendi (le pause non contano nella durata) e
 *   Annulla registrazione (nessuna clip salvata).
 * - Dettatura testo best-effort (su molti browser serve rete);
 *   per i discorsi ascoltati è spenta: solo audio e trascrizione.
 */

import {
  mediaRecorderSupported,
  pickRecorderMimeType,
  saveDiscourseRecording,
  type DiscourseRecordingMeta,
} from './discourseRecordings'
import { createRecordingClock } from './discourseDuration'
import { discourseSpeechHints } from './discourseTextRefine'
import { createDictation, type DictationHandlers } from './speechDictation'

export interface DiscourseCaptureHandlers extends Omit<DictationHandlers, 'stream' | 'onEnd'> {
  onDuration?: (durationMs: number) => void
  onRecordingSaved?: (meta: DiscourseRecordingMeta) => void
  onRecordingError?: (message: string) => void
  /** Avviso non fatale (es. dettatura offline non disponibile). */
  onWarning?: (message: string) => void
  /** Registrazione annullata: nessuna clip salvata, durata invariata. */
  onCancelled?: () => void
  /**
   * Sessione chiusa dopo una registrazione (stop utente).
   * Non viene chiamato se il microfono non parte: in quel caso arriva
   * solo `onError`, con istruzioni semplici e possibilità di riprovare.
   */
  onEnd: () => void
}

/** Messaggio semplice quando il microfono viene negato o non c'è. */
export function microphoneErrorMessage(errorName?: string): string {
  if (errorName === 'NotFoundError' || errorName === 'OverconstrainedError') {
    return 'Non trovo un microfono su questo dispositivo. Controlla che sia collegato, poi tocca Riprova.'
  }
  return (
    'Microfono non consentito. Se sei su iPhone: apri Impostazioni, cerca Safari, ' +
    'tocca Microfono e scegli «Consenti». Poi torna qui e tocca Riprova. ' +
    'Se il telefono te lo chiede di nuovo, tocca «Consenti».'
  )
}

export function createDiscourseCapture(
  lang = 'it-IT',
  options: { dictate?: boolean } = {},
) {
  // Per i discorsi ascoltati dictate=false: si registra solo l'audio
  // (trascrizione a parte), senza dettare negli appunti.
  const dictate = options.dictate !== false
  const dictation = createDictation(lang)
  const clock = createRecordingClock()
  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  let chunks: BlobPart[] = []
  let target: { discourseId: string; sectionId: string; title?: string }
  let recording = false
  let sessionActive = false
  let cancelled = false
  let paused = false
  let dictationIntentionalStop = false
  let finalizeOnce: Promise<void> | null = null
  let activeHandlers: DiscourseCaptureHandlers | null = null
  let audioCtx: AudioContext | null = null
  let levelRaf = 0

  function stopLevelMeter() {
    if (levelRaf) cancelAnimationFrame(levelRaf)
    levelRaf = 0
    try {
      void audioCtx?.close()
    } catch {
      /* ignore */
    }
    audioCtx = null
  }

  function startLevelMeter(onLevel?: (n: number) => void) {
    if (!onLevel || !stream) return
    try {
      audioCtx = new AudioContext()
      const src = audioCtx.createMediaStreamSource(stream)
      const analyser = audioCtx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128
          sum += v * v
        }
        onLevel(paused ? 0 : Math.min(1, Math.sqrt(sum / data.length) * 4))
        levelRaf = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      /* ignore */
    }
  }

  function startDictation(handlers: DiscourseCaptureHandlers) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    if (offline) {
      handlers.onWarning?.(
        'Senza rete: registro l’audio sul dispositivo. La trascrizione automatica riprenderà quando torna la rete (o riascolta e completa a mano).',
      )
      return
    }
    if (!dictation.isSupported) {
      handlers.onWarning?.(
        'Dettatura testo non supportata qui. Registro comunque l’audio per riascoltarlo dopo.',
      )
      return
    }
    dictationIntentionalStop = false
    dictation.start({
      stream,
      hints: discourseSpeechHints([
        ...(target.title ? [target.title.slice(0, 80)] : []),
      ]),
      onPartial: (text) => {
        if (!cancelled && !paused) handlers.onPartial(text)
      },
      onFinal: (text) => {
        // Dopo Annulla niente testo nuovo negli appunti; in pausa le
        // parole dette prima della pausa possono ancora arrivare.
        if (!cancelled) handlers.onFinal(text)
      },
      onLevel: undefined, // livello già dallo stream condiviso
      onError: (msg) => {
        if (!sessionActive || cancelled || dictationIntentionalStop) return
        const soft =
          /rete|network|offline|richiede rete|riconoscimento vocale/i.test(msg) ||
          (typeof navigator !== 'undefined' && !navigator.onLine)
        if (soft) {
          handlers.onWarning?.(
            'Trascrizione automatica non disponibile al momento (spesso serve rete). Continuo a registrare l’audio in locale.',
          )
        } else {
          handlers.onWarning?.(`${msg} La registrazione audio continua.`)
        }
        dictationIntentionalStop = true
        try {
          void dictation.stop()
        } catch {
          /* ignore */
        }
      },
      onEnd: () => {
        // Fine dettatura senza stop utente: resta solo l'audio.
        // In pausa/annulla/fine voluta nessun avviso.
        if (sessionActive && !paused && !cancelled && !dictationIntentionalStop) {
          handlers.onWarning?.(
            'Dettatura in pausa. L’audio continua a registrarsi — tocca Ferma quando hai finito.',
          )
        }
      },
    })
  }

  async function start(recordingTarget: typeof target, handlers: DiscourseCaptureHandlers) {
    target = recordingTarget
    chunks = []
    finalizeOnce = null
    activeHandlers = handlers
    sessionActive = true
    cancelled = false
    paused = false

    if (!mediaRecorderSupported()) {
      sessionActive = false
      handlers.onError(
        'Registrazione non supportata su questo browser. Serve un browser recente con microfono, come Safari o Chrome aggiornati.',
      )
      return
    }

    try {
      const grantedStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      if (!sessionActive || cancelled) {
        grantedStream.getTracks().forEach((track) => track.stop())
        return
      }
      stream = grantedStream
      const mime = pickRecorderMimeType()
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48_000 }) : new MediaRecorder(stream)
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data)
      }
      recorder.onerror = () => {
        if (!cancelled) handlers.onRecordingError?.('Registrazione audio interrotta.')
      }
      recorder.start(1000)
      clock.start()
      recording = true
      startLevelMeter(handlers.onLevel)
    } catch (error) {
      cleanupStream()
      recorder = null
      recording = false
      const wasCancelled = cancelled
      sessionActive = false
      if (!wasCancelled) {
        handlers.onError(
          microphoneErrorMessage(error instanceof Error ? error.name : undefined),
        )
      }
      return
    }

    // Dettatura best-effort: errori di rete non chiudono la registrazione.
    // Senza dettatura (discorsi ascoltati) resta solo l'audio.
    if (dictate) startDictation(handlers)
  }

  /**
   * Pausa: ferma audio e dettatura, la durata si congela.
   * False se la pausa non è possibile adesso (microfono non ancora
   * partito o browser senza pausa): la registrazione continua.
   */
  function pause(): boolean {
    if (!sessionActive || cancelled || paused || !recording || !recorder) return false
    if (recorder.state !== 'recording' || typeof recorder.pause !== 'function') {
      activeHandlers?.onWarning?.(
        'Su questo browser non riesco a mettere in pausa: la registrazione continua.',
      )
      return false
    }
    try {
      recorder.pause()
    } catch {
      return false
    }
    clock.pause()
    paused = true
    activeHandlers?.onLevel?.(0)
    if (dictate) {
      dictationIntentionalStop = true
      void dictation.stop()
    }
    return true
  }

  /** Riprendi dopo la pausa: il tempo in pausa non conta nella durata. */
  function resume(): boolean {
    if (!sessionActive || cancelled || !paused || !recorder) return false
    if (recorder.state !== 'paused' || typeof recorder.resume !== 'function') return false
    try {
      recorder.resume()
    } catch {
      return false
    }
    clock.resume()
    paused = false
    if (dictate && activeHandlers) startDictation(activeHandlers)
    return true
  }

  function finalizeRecording(dictationDone: Promise<void>): Promise<void> {
    if (finalizeOnce) return finalizeOnce
    finalizeOnce = (async () => {
      const handlers = activeHandlers
      stopLevelMeter()
      if (!recording || !recorder) {
        cleanupStream()
        return
      }
      recording = false
      // Durata vera, pause escluse (anche se si ferma da in pausa).
      const durationMs = clock.elapsedMs()
      handlers?.onDuration?.(durationMs)
      const rec = recorder
      const blob = await new Promise<Blob | null>((resolve) => {
        rec.onstop = () => {
          const type = rec.mimeType || pickRecorderMimeType() || 'audio/webm'
          resolve(chunks.length ? new Blob(chunks, { type }) : null)
        }
        try {
          if (rec.state !== 'inactive') rec.stop()
          else resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType }) : null)
        } catch {
          resolve(null)
        }
      })
      await dictationDone
      cleanupStream()
      recorder = null
      chunks = []
      if (!blob?.size) {
        handlers?.onRecordingError?.('Nessun audio ricevuto dal microfono.')
        return
      }
      try {
        const meta = await saveDiscourseRecording({
          ...target,
          blob,
          durationMs,
          label: typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : dictate ? 'Dettatura' : 'Registrazione',
        })
        handlers?.onRecordingSaved?.(meta)
      } catch {
        handlers?.onRecordingError?.(
          'Impossibile salvare la registrazione su questo dispositivo.',
        )
      }
    })()
    return finalizeOnce
  }

  function cleanupStream() {
    try {
      stream?.getTracks().forEach((t) => t.stop())
    } catch {
      /* ignore */
    }
    stream = null
  }

  function stop() {
    if (!sessionActive || cancelled) return
    sessionActive = false
    dictationIntentionalStop = true
    const dictationDone = dictation.stop()
    void finalizeRecording(dictationDone).finally(() => {
      activeHandlers?.onEnd()
    })
  }

  /**
   * Annulla: nessuna clip salvata e durata del discorso invariata.
   * Il testo già dettato nel blocco (discorsi miei) resta dov'è:
   * l'interfaccia lo dice nella conferma.
   */
  function cancel() {
    if (!sessionActive) return
    cancelled = true
    sessionActive = false
    paused = false
    recording = false
    dictationIntentionalStop = true
    stopLevelMeter()
    const rec = recorder
    recorder = null
    chunks = []
    if (rec) {
      rec.ondataavailable = null
      rec.onerror = null
      rec.onstop = null
      try {
        if (rec.state !== 'inactive') rec.stop()
      } catch {
        /* ignore */
      }
    }
    void dictation.stop()
    cleanupStream()
    activeHandlers?.onCancelled?.()
  }

  return {
    start,
    stop,
    pause,
    resume,
    cancel,
    isPaused: () => paused,
    elapsedMs: () => clock.elapsedMs(),
    isDictationSupported: dictation.isSupported,
    canRecord: mediaRecorderSupported(),
  }
}
