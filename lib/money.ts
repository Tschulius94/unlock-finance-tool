/**
 * Parses a Euro amount typed in German notation. Handles the ambiguous cases
 * that plain parseFloat gets wrong: "1.200,50" (thousands dot + decimal
 * comma), "1.200" (thousands dot, no decimals), and "1.20" (decimal dot).
 * Returns null for empty/invalid/negative input instead of throwing, so
 * callers can show a field-level error without a try/catch.
 */
export function parseEurInput(raw: string): number | null {
  // \s covers plain spaces/tabs; the two NBSP variants catch spaces
  // some browsers/keyboards insert while typing digit groups.
  let cleaned = raw.replace(/[€\s\u00a0\u202f]/g, '').trim()
  if (!cleaned) return null

  const hasComma = cleaned.includes(',')
  const hasDot = cleaned.includes('.')

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal one; the other is
    // thousands grouping and gets dropped.
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.')
    } else {
      cleaned = cleaned.replace(/,/g, '')
    }
  } else if (hasComma) {
    const lastComma = cleaned.lastIndexOf(',')
    cleaned = cleaned.slice(0, lastComma).replace(/,/g, '') + '.' + cleaned.slice(lastComma + 1)
  } else if (hasDot) {
    // A single dot followed by exactly 3 digits reads as a thousands
    // separator ("1.200" = 1200); anything else is a decimal point.
    if (/^\d+\.\d{3}$/.test(cleaned)) {
      cleaned = cleaned.replace('.', '')
    } else {
      const lastDot = cleaned.lastIndexOf('.')
      cleaned = cleaned.slice(0, lastDot).replace(/\./g, '') + '.' + cleaned.slice(lastDot + 1)
    }
  }

  // Number() rejects trailing garbage ("50-" -> NaN) where parseFloat would
  // silently parse the leading numeric prefix and return 50.
  const value = Number(cleaned)
  if (Number.isNaN(value) || value < 0) return null
  return value
}

/** Renders a parsed amount back in German notation, without a currency symbol. */
export function formatEurInput(amount: number | null): string {
  if (amount === null) return ''
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}
