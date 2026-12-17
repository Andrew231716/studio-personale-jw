import type { DecisionItem, DiscourseNote, MinistryConversationCard, StudyTopic } from '../types'
import { pdfSafeText } from './pdfSafeText'

export interface ShareCard {
  title: string
  kindLabel: string
  sections: Array<{ label: string; lines: string[] }>
  filename: string
}

function lines(value: unknown): string[] {
  return typeof value === 'string' ? value.split(/\n+/).map((s) => s.trim()).filter(Boolean) : []
}
function slug(title: string): string {
  return title.toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'scheda'
}
function card(title: string, kindLabel: string, sections: ShareCard['sections']): ShareCard {
  const clean = sections.filter((s) => s.lines.length > 0)
  return { title: title.trim() || 'Scheda', kindLabel, sections: clean, filename: `${slug(title)}.pdf` }
}

/**
 * Scheda pulita da inviare: niente appunti privati.
 * Decisioni: fuori preghiera, motivazioni oneste e analisi personale.
 * Ministero: fuori gli appunti per la visita. Studio: fuori le riflessioni personali.
 */
export function buildShareCard(
  kind: 'studio' | 'decisione' | 'discorso' | 'ministero',
  item: StudyTopic | DecisionItem | DiscourseNote | MinistryConversationCard,
): ShareCard {
  if (kind === 'studio') {
    const t = item as StudyTopic
    return card(t.title, 'Argomento di studio', [
      { label: 'Perché mi interessa', lines: lines(t.interest) },
      { label: 'Obiettivi', lines: (t.objectives || []).filter(Boolean) },
      { label: 'Domande', lines: (t.questions || []).map((q) => q?.question).filter(Boolean) },
      { label: 'Cose pratiche da provare', lines: (t.practices || []).map((p) => p?.action).filter(Boolean) },
      { label: 'Materiale su jw.org', lines: (t.resources || []).map((r) => `${r.title} — ${r.url}`).filter(Boolean) },
    ])
  }
  if (kind === 'decisione') {
    const d = item as DecisionItem
    return card(d.title, 'Decisione', [
      { label: 'La situazione', lines: lines(d.context) },
      { label: 'Pro', lines: (d.pros || []).filter(Boolean) },
      { label: 'Contro', lines: (d.cons || []).filter(Boolean) },
      { label: 'Decisione presa', lines: lines(d.chosenDecision) },
      { label: 'Prossimi passi', lines: lines(d.nextStepsPlan) },
      { label: 'Materiale su jw.org', lines: (d.relatedResources || []).map((r) => `${r.title} — ${r.url}`).filter(Boolean) },
    ])
  }
  if (kind === 'discorso') {
    const n = item as DiscourseNote
    const sections = (n.sections || []).length
      ? (n.sections || []).map((s) => ({ label: s.title || 'Parte', lines: lines(s.body) }))
      : [{ label: 'Testo', lines: lines(n.body) }]
    return card(n.title, 'Discorso', sections)
  }
  const c = item as MinistryConversationCard
  return card(c.title, 'Scheda conversazione', [
    ...(c.sourceTitle
      ? [
          {
            label: 'Articolo su jw.org',
            lines: [`${c.sourceTitle}${c.sourceUrl ? ` — ${c.sourceUrl}` : ''}`],
          },
        ]
      : []),
    { label: 'Punti principali', lines: lines(c.points) },
    { label: 'Domande frequenti', lines: lines(c.questions) },
    { label: 'Scritture collegate', lines: lines(c.verses) },
  ])
}

export async function shareCardPdf(share: ShareCard): Promise<{ shared: boolean; cancelled: boolean; message: string }> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margin = 20
  const width = 170
  let y = margin
  const ensure = (need: number) => { if (y + need > 277) { doc.addPage(); y = margin } }
  const write = (text: string, size: number, bold: boolean, gap: number) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    for (const para of pdfSafeText(text).split(/\n+/).filter(Boolean)) {
      for (const line of doc.splitTextToSize(para, width) as string[]) {
        ensure(size * 0.55); doc.text(line, margin, y); y += size * 0.55
      }
      y += 2
    }
    y += gap
  }
  write(share.kindLabel.toUpperCase(), 9, true, 1)
  write(share.title, 18, true, 4)
  for (const section of share.sections) {
    write(section.label, 11, true, 1)
    for (const line of section.lines) write(`- ${line}`, 11, false, 1)
    y += 3
  }
  write('Scheda preparata con Studio Personale JW. Controlla sempre su jw.org.', 8, false, 0)
  const blob = doc.output('blob') as Blob

  const nav = navigator as Navigator & {
    canShare?: (d: { files: File[] }) => boolean
    share?: (d: { files: File[]; title?: string }) => Promise<void>
  }
  if (typeof File !== 'undefined' && nav.share && nav.canShare) {
    const file = new File([blob], share.filename, { type: 'application/pdf' })
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: share.title })
        return { shared: true, cancelled: false, message: 'Fatto: hai scelto tu dove inviare o salvare il PDF.' }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          return { shared: false, cancelled: true, message: 'Condivisione annullata. La scheda non è stata inviata.' }
        }
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = share.filename; a.click()
  URL.revokeObjectURL(url)
  return {
    shared: false, cancelled: false,
    message: `PDF «${share.filename}» scaricato. Su iPhone lo trovi in File, nella cartella Download.`,
  }
}
