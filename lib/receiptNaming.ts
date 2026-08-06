// Builds a human-readable file name for a receipt/payment-info download
// without ever touching the file on disk – receiptPath in the DB keeps
// pointing at the original {entryId}[-payment].{ext} name, this is only used
// for the Content-Disposition header and the ZIP export.

const UMLAUT_MAP: Record<string, string> = {
  ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss',
  Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ẞ: 'Ss',
}

// Combining diacritical marks (U+0300–U+036F) left behind by normalize('NFD')
// once a base letter and its accent have been split apart.
const COMBINING_MARKS_PATTERN = /[̀-ͯ]/g

export function slugify(input: string): string {
  const transliterated = input.replace(/[äöüßÄÖÜẞ]/g, (ch) => UMLAUT_MAP[ch])
  const withoutDiacritics = transliterated.normalize('NFD').replace(COMBINING_MARKS_PATTERN, '')
  return withoutDiacritics
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// purchaseDate/incomeDate are stored as UTC midnight from a plain
// "YYYY-MM-DD" form input (`new Date("2026-03-14")`); reading it back with
// UTC getters round-trips to the same calendar date regardless of the
// server's local timezone.
function formatDateForFileName(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export interface BuildReceiptFileNameArgs {
  date: Date
  counterparty: string
  description: string
  amountEur: number
  kind: 'beleg' | 'rechnung'
  id: string
  ext: string
}

export function buildReceiptFileName(args: BuildReceiptFileNameArgs): string {
  const { date, counterparty, description, amountEur, kind, id, ext } = args
  const datePart = formatDateForFileName(date)
  const counterpartyPart = slugify(counterparty.slice(0, 30))
  const descriptionPart = slugify(description.slice(0, 40))
  const amountPart = amountEur.toFixed(2).replace('.', '-')
  const id6 = id.slice(-6)

  return `${datePart}_${counterpartyPart}_${descriptionPart}_${amountPart}EUR_${kind}_${id6}.${ext}`
}
