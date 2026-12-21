import { BookOpen, ExternalLink, Smartphone } from 'lucide-react'
import { isJwHost, resolveOpenLinks } from '../lib/jwLibrary'
import { openLinkLabel } from '../lib/savedLink'

interface Props {
  url?: string
  wolUrl?: string
  lank?: string
  docid?: string
  bible?: string
  pub?: string
  language?: string
  compact?: boolean
  /** Etichetta della scrittura / titolo mostrato come link principale */
  webLabel?: string
  libraryLabel?: string
}

/**
 * Pulsanti di apertura onesti (Pacchetto 7): «jw.org» e «JW Library»
 * solo per contenuti JW veri. Un link esterno si dichiara tale
 * («Apri il sito (dominio)») e non finge di essere JW.
 * Per le Scritture: nome della Scrittura + pillola blu «JW Library».
 */
export function JwOpenButtons({
  url,
  wolUrl,
  lank,
  docid,
  bible,
  pub,
  language = 'I',
  compact = false,
  webLabel,
  libraryLabel,
}: Props) {
  const links = resolveOpenLinks({
    url,
    wolUrl,
    lank,
    docid,
    bible,
    pub,
    language,
  })

  const webUrl = links.webUrl
  // JW Library solo con riferimenti JW veri, mai come ripiego sul link web.
  const libraryOpenUrl = links.libraryOpenUrl
  if (!webUrl && !libraryOpenUrl) return null

  const webIsJw = Boolean(webUrl && (isJwHost(webUrl) || !/^https?:\/\//i.test(webUrl)))
  const isBible = Boolean(bible || (webIsJw && url && /[?&]bible=/i.test(url)))
  const label =
    webLabel ||
    (isBible && webIsJw
      ? compact
        ? 'Bibbia'
        : 'Apri la Scrittura'
      : openLinkLabel(webUrl, compact))

  // Scritture: etichetta + JW Library colorato accanto
  if (isBible || webLabel) {
    return (
      <span className="jw-ref">
        {webUrl && (
          <a className="jw-ref-text" href={webUrl} target="_blank" rel="noreferrer">
            {isBible && <BookOpen size={13} aria-hidden />}
            {label}
          </a>
        )}
        {libraryOpenUrl && (
          <a
            className="jw-ref-library"
            href={libraryOpenUrl}
            target="_blank"
            rel="noreferrer"
            title="Apri in JW Library"
          >
            <Smartphone size={12} aria-hidden />
            {libraryLabel || 'JW Library'}
          </a>
        )}
      </span>
    )
  }

  return (
    <div className="jw-open-buttons">
      {webUrl && (
        <a className="jw-btn-web" href={webUrl} target="_blank" rel="noreferrer">
          <ExternalLink size={13} aria-hidden />
          {label}
        </a>
      )}
      {libraryOpenUrl && (
        <a
          className="jw-btn-library"
          href={libraryOpenUrl}
          target="_blank"
          rel="noreferrer"
          title="Apri in JW Library"
        >
          <Smartphone size={13} aria-hidden />
          {libraryLabel || 'JW Library'}
        </a>
      )}
    </div>
  )
}
