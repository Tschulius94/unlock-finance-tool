export const PAYMENT_MODES = ['reimbursement', 'association_pay', 'already_paid'] as const

export type PaymentMode = (typeof PAYMENT_MODES)[number]

/** Plain-text labels for CSV export and the treasurer's detail view. */
export const PAYMENT_MODE_LABELS: Record<string, string> = {
  reimbursement: 'Auslage – Erstattung an das Mitglied',
  association_pay: 'Rechnung – vom Unlock-Konto zu bezahlen',
  already_paid: 'Bereits vom Unlock-Konto bezahlt',
}

/**
 * The payment mode decides what still has to happen with the entry:
 * a private outlay waits for a reimbursement ("pending"), an invoice waits to
 * be paid from the association account ("open_payment"), and anything already
 * paid is settled on creation ("paid").
 */
export function initialStatusFor(paymentMode: string): string {
  if (paymentMode === 'association_pay') return 'open_payment'
  if (paymentMode === 'already_paid') return 'paid'
  return 'pending'
}
