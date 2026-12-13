export const BACKUP_REMINDER_DAYS = 30

/**
 * Vero se conviene ricordare il backup: mai esportato (con dati presenti)
 * oppure ultimo export più vecchio di 30 giorni.
 */
export function backupReminderDue(
  lastBackupAt: string | null | undefined,
  now: Date = new Date(),
  hasData = true,
): boolean {
  if (!hasData) return false
  const last = lastBackupAt ? Date.parse(lastBackupAt) : NaN
  if (!Number.isFinite(last)) return true
  return now.getTime() - last > BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000
}
