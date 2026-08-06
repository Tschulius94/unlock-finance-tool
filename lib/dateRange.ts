export interface CalendarRange {
  /** Inclusive lower bound. */
  start: Date
  /** Exclusive upper bound. */
  end: Date
  /** The year, or "{from}_bis_{to}" for a free range – used in file names. */
  label: string
}

/**
 * Resolves the ?year / ?from&to query params shared by the CSV and ZIP
 * receipt exports. from/to take precedence over year; without either,
 * defaults to the current calendar year. Bounds are UTC-midnight, matching
 * how purchaseDate/incomeDate are stored from plain "YYYY-MM-DD" form
 * inputs (`new Date("2026-03-14")` parses as UTC midnight).
 */
export function resolveCalendarRange(searchParams: URLSearchParams): CalendarRange {
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  if (from && to) {
    const start = new Date(`${from}T00:00:00.000Z`)
    const end = new Date(`${to}T00:00:00.000Z`)
    end.setUTCDate(end.getUTCDate() + 1)
    return { start, end, label: `${from}_bis_${to}` }
  }

  const yearParam = searchParams.get('year')
  const year = yearParam ? parseInt(yearParam, 10) : new Date().getFullYear()
  const start = new Date(`${year}-01-01T00:00:00.000Z`)
  const end = new Date(`${year + 1}-01-01T00:00:00.000Z`)
  return { start, end, label: String(year) }
}
