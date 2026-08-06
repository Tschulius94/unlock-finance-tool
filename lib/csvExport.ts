import type { Expense, Income } from '@prisma/client'
import { PAYMENT_MODE_LABELS } from './paymentModes'
import { formatDate } from './format'

export function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatAmount(amount: unknown): string {
  if (amount === null || amount === undefined) return ''
  return Number(amount).toFixed(2).replace('.', ',')
}

const BOM = '﻿' // UTF-8 BOM for Excel compatibility

// Same wording as the UI badges – with two open states, a bare "Ausstehend"
// no longer says which one it is.
const STATUS_LABELS: Record<string, string> = {
  pending: 'Erstattung offen',
  open_payment: 'Zu bezahlen',
  reimbursed: 'Erstattet',
  paid: 'Bezahlt',
}

export interface CsvExportOptions {
  /** Adds a trailing "Dateiname" column, e.g. for the ZIP export overview. */
  fileNameByEntryId?: Map<string, string>
}

export function buildExpenseCsv(expenses: Expense[], options: CsvExportOptions = {}): string {
  const { fileNameByEntryId } = options
  const headers = [
    'ID', 'Erstellt am', 'Gekauft von', 'Beschreibung', 'Kategorie',
    'Kaufdatum', 'Betrag (EUR)', 'Erstattung notwendig', 'Zahlungsweg', 'IBAN',
    'Status', 'Erstattet am', 'Kategorie offen', 'Kommentar', 'Kassennotiz', 'Festivaljahr',
  ]
  if (fileNameByEntryId) headers.push('Dateiname')
  let csv = BOM + headers.join(';') + '\n'

  for (const e of expenses) {
    const row: unknown[] = [
      e.id,
      formatDate(e.createdAt),
      e.purchasedBy,
      e.itemDescription,
      e.category,
      formatDate(e.purchaseDate),
      formatAmount(e.amountEur),
      e.reimbursementNeeded ? 'Ja' : 'Nein',
      PAYMENT_MODE_LABELS[e.paymentMode] || e.paymentMode,
      e.iban,
      STATUS_LABELS[e.status] || e.status,
      formatDate(e.reimbursedAt),
      e.categoryPending ? 'Ja' : 'Nein',
      e.comment,
      e.treasurerNote,
      e.festivalYear,
    ]
    if (fileNameByEntryId) row.push(fileNameByEntryId.get(e.id) ?? '')
    csv += row.map(escapeCsv).join(';') + '\n'
  }

  return csv
}

export function buildIncomeCsv(incomes: Income[], options: CsvExportOptions = {}): string {
  const { fileNameByEntryId } = options
  const headers = [
    'ID', 'Erstellt am', 'Beschreibung', 'Kategorie',
    'Datum', 'Betrag (EUR)', 'Kategorie offen', 'Kommentar', 'Festivaljahr',
  ]
  if (fileNameByEntryId) headers.push('Dateiname')
  let csv = BOM + headers.join(';') + '\n'

  for (const i of incomes) {
    const row: unknown[] = [
      i.id,
      formatDate(i.createdAt),
      i.description,
      i.category,
      formatDate(i.incomeDate),
      formatAmount(i.amountEur),
      i.categoryPending ? 'Ja' : 'Nein',
      i.comment,
      i.festivalYear,
    ]
    if (fileNameByEntryId) row.push(fileNameByEntryId.get(i.id) ?? '')
    csv += row.map(escapeCsv).join(';') + '\n'
  }

  return csv
}
