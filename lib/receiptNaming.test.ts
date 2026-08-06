import { describe, expect, it } from 'vitest'
import { buildReceiptFileName, slugify } from './receiptNaming'

describe('slugify', () => {
  it('transliterates umlauts and ß', () => {
    expect(slugify('Bühnenholz')).toBe('Buehnenholz')
    expect(slugify('Straße')).toBe('Strasse')
    expect(slugify('ÄÖÜäöüß')).toBe('AeOeUeaeoeuess')
  })

  it('replaces spaces with a single hyphen', () => {
    expect(slugify('Baumarkt Meyer')).toBe('Baumarkt-Meyer')
  })

  it('removes other diacritics via NFD normalization', () => {
    expect(slugify('café crème')).toBe('cafe-creme')
  })

  it('replaces special characters with a hyphen', () => {
    expect(slugify('Getränke & Snacks (2x)')).toBe('Getraenke-Snacks-2x')
  })

  it('collapses multiple hyphens into one', () => {
    expect(slugify('a---b  c__d')).toBe('a-b-c-d')
  })

  it('trims hyphens at the edges', () => {
    expect(slugify('  -Hallo Welt- ')).toBe('Hallo-Welt')
  })
})

describe('buildReceiptFileName', () => {
  it('builds the expected structure with no spaces', () => {
    const result = buildReceiptFileName({
      date: new Date('2026-03-14T00:00:00.000Z'),
      counterparty: 'Baumarkt Meyer',
      description: 'Bühnenholz',
      amountEur: 42.5,
      kind: 'beleg',
      id: 'clx9fk2a1',
      ext: 'webp',
    })

    expect(result).toBe('2026-03-14_Baumarkt-Meyer_Buehnenholz_42-50EUR_beleg_9fk2a1.webp')
    expect(result).not.toMatch(/\s/)
  })

  it('truncates counterparty to 30 and description to 40 characters before slugifying', () => {
    const longCounterparty = 'A'.repeat(35)
    const longDescription = 'B'.repeat(45)
    const result = buildReceiptFileName({
      date: new Date('2026-01-01T00:00:00.000Z'),
      counterparty: longCounterparty,
      description: longDescription,
      amountEur: 1,
      kind: 'rechnung',
      id: 'abcdef123456',
      ext: 'pdf',
    })

    const [, counterpartyPart, descriptionPart] = result.split('_')
    expect(counterpartyPart.length).toBe(30)
    expect(descriptionPart.length).toBe(40)
  })
})
