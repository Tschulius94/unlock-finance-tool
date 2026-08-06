import { describe, expect, it } from 'vitest'
import { formatDate, formatEur } from './format'

// Intl inserts a NBSP ( ) before the currency symbol, not a regular space.
const NBSP = ' '

describe('formatEur', () => {
  it('formats a positive amount as German currency', () => {
    expect(formatEur(1234.5)).toBe(`1.234,50${NBSP}€`)
  })

  it('formats 0', () => {
    expect(formatEur(0)).toBe(`0,00${NBSP}€`)
  })

  it('formats null as "–"', () => {
    expect(formatEur(null)).toBe('–')
  })

  it('formats undefined as "–"', () => {
    expect(formatEur(undefined)).toBe('–')
  })
})

describe('formatDate', () => {
  it('formats a Date in German notation', () => {
    expect(formatDate(new Date(2024, 0, 15))).toBe('15.1.2024')
  })

  it('formats a date string', () => {
    expect(formatDate(new Date(2024, 11, 1))).toBe('1.12.2024')
  })

  it('formats null as ""', () => {
    expect(formatDate(null)).toBe('')
  })

  it('formats undefined as ""', () => {
    expect(formatDate(undefined)).toBe('')
  })
})
