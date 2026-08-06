import { describe, expect, it } from 'vitest'
import { formatEurInput, parseEurInput } from './money'

describe('parseEurInput', () => {
  const cases: [string, number | null][] = [
    ['1.200,50', 1200.5],
    ['1200,50', 1200.5],
    ['1.200', 1200],
    ['1200.50', 1200.5],
    ['1.20', 1.2],
    ['0,00', 0],
    ['', null],
    ['  ', null],
    ['abc', null],
    ['-50', null],
    ['50-', null],
    ['1.234.567,89', 1234567.89],
  ]

  it.each(cases)('parses %j as %j', (input, expected) => {
    expect(parseEurInput(input)).toBe(expected)
  })
})

describe('formatEurInput', () => {
  it('formats 1200.5 as "1.200,50"', () => {
    expect(formatEurInput(1200.5)).toBe('1.200,50')
  })

  it('formats 0 as "0,00"', () => {
    expect(formatEurInput(0)).toBe('0,00')
  })

  it('formats null as ""', () => {
    expect(formatEurInput(null)).toBe('')
  })
})
