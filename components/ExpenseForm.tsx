'use client'

import { useState, useEffect, useRef } from 'react'
import CategoryPicker, {
  CategoryNode,
  CategorySelection,
  CategorySelectionErrors,
  emptyCategorySelection,
  hasCategoryErrors,
  isAnythingProposed,
  isParentNew,
  resolvedCategoryName,
  resolvedParentName,
  validateCategorySelection,
} from './CategoryPicker'
import { parseEurInput, formatEurInput } from '@/lib/money'
import { inputClass, labelClass, fileInputClass, primaryButtonClass } from '@/lib/ui'

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024
const RECEIPT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp'

// A standalone error variant instead of composing on top of inputClass –
// combining a second border/ring color into the same class string relies on
// Tailwind's internal utility ordering to decide which one wins.
const inputErrorClass =
  'w-full bg-gray-800 border border-red-600 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-colors disabled:opacity-50'

type PaymentMode = 'reimbursement' | 'association_pay' | 'already_paid'

const PAYMENT_OPTIONS: { value: PaymentMode; title: string; hint: string }[] = [
  {
    value: 'reimbursement',
    title: 'Ich habe ausgelegt und brauche eine Erstattung',
    hint: 'Du hast privat bezahlt. Der Verein überweist dir das Geld zurück.',
  },
  {
    value: 'association_pay',
    title: 'Soll vom Unlock-Konto bezahlt werden',
    hint: 'Es liegt eine Rechnung vor, die der Verein noch überweisen muss.',
  },
  {
    value: 'already_paid',
    title: 'Wurde bereits vom Unlock-Konto bezahlt',
    hint: 'Nur zur Dokumentation – es ist nichts mehr zu tun.',
  },
]

export default function ExpenseForm() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''
  const fileInputRef = useRef<HTMLInputElement>(null)
  const paymentInfoInputRef = useRef<HTMLInputElement>(null)

  const [obers, setObers] = useState<CategoryNode[]>([])
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptError, setReceiptError] = useState('')
  const [paymentInfoFile, setPaymentInfoFile] = useState<File | null>(null)
  const [paymentInfoError, setPaymentInfoError] = useState('')
  const [categorySelection, setCategorySelection] = useState<CategorySelection>(emptyCategorySelection)
  const [categoryErrors, setCategoryErrors] = useState<CategorySelectionErrors>({})
  const [amountError, setAmountError] = useState('')

  const [form, setForm] = useState({
    itemDescription: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    amountEur: '',
    paymentMode: 'reimbursement' as PaymentMode,
    paymentAuthorizedConfirmed: false,
    iban: '',
    purchasedBy: '',
    paidTo: '',
    comment: '',
    isRecurring: false,
    interval: 'monthly' as 'monthly' | 'quarterly' | 'yearly',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
  })

  useEffect(() => {
    fetch(`${basePath}/api/categories?type=expense&grouped=true`)
      .then((r) => r.json())
      .then(setObers)
      .catch(() => setError('Kategorien konnten nicht geladen werden.'))
  }, [basePath])

  function set(field: string, value: string | boolean) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function updateCategory(next: CategorySelection) {
    setCategorySelection(next)
    if (hasCategoryErrors(categoryErrors)) setCategoryErrors(validateCategorySelection(next))
  }

  function resetForm() {
    setForm({
      itemDescription: '',
      purchaseDate: new Date().toISOString().split('T')[0],
      amountEur: '',
      paymentMode: 'reimbursement',
      paymentAuthorizedConfirmed: false,
      iban: '',
      purchasedBy: '',
      paidTo: '',
      comment: '',
      isRecurring: false,
      interval: 'monthly',
      startDate: new Date().toISOString().split('T')[0],
      endDate: '',
    })
    setCategorySelection(emptyCategorySelection)
    setCategoryErrors({})
    setAmountError('')
    setReceiptFile(null)
    setReceiptError('')
    setPaymentInfoFile(null)
    setPaymentInfoError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (paymentInfoInputRef.current) paymentInfoInputRef.current.value = ''
  }

  function makeFileHandler(
    setFile: (f: File | null) => void,
    setFileError: (m: string) => void
  ) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] || null
      setFileError('')
      if (!file) {
        setFile(null)
        return
      }
      if (file.size > MAX_RECEIPT_BYTES) {
        setFileError('Die Datei ist zu groß (maximal 10 MB).')
        setFile(null)
        e.target.value = ''
        return
      }
      setFile(file)
    }
  }

  const handleReceiptChange = makeFileHandler(setReceiptFile, setReceiptError)
  const handlePaymentInfoChange = makeFileHandler(setPaymentInfoFile, setPaymentInfoError)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const nextCategoryErrors = validateCategorySelection(categorySelection)
    setCategoryErrors(nextCategoryErrors)

    const parsedAmount = parseEurInput(form.amountEur)
    const amountInvalid = parsedAmount === null || parsedAmount <= 0
    setAmountError(amountInvalid ? 'Bitte einen gültigen Betrag größer 0 eingeben (z. B. 12,50).' : '')

    if (hasCategoryErrors(nextCategoryErrors) || amountInvalid) return

    setLoading(true)
    setError('')

    const parentName = resolvedParentName(categorySelection)
    const categoryName = resolvedCategoryName(categorySelection)
    const proposed = isAnythingProposed(categorySelection)

    const fd = new FormData()
    fd.append('itemDescription', form.itemDescription)
    fd.append('category', categoryName)
    fd.append('categoryParent', parentName)
    fd.append('categoryPending', String(proposed))
    if (proposed) {
      fd.append('categoryProposal', categoryName)
      fd.append('categoryProposalScope', 'unter')
      fd.append('categoryProposalParent', parentName)
      fd.append('categoryProposalParentIsNew', String(isParentNew(categorySelection)))
    }
    fd.append('amountEur', String(parsedAmount))
    fd.append('paymentMode', form.paymentMode)
    fd.append('paymentAuthorizedConfirmed', String(form.paymentAuthorizedConfirmed))
    if (form.paymentMode === 'reimbursement') fd.append('iban', form.iban)
    fd.append('purchasedBy', form.purchasedBy)
    fd.append('paidTo', form.paidTo)
    if (form.comment) fd.append('comment', form.comment)
    fd.append('isRecurring', String(form.isRecurring))
    if (form.isRecurring) {
      fd.append('interval', form.interval)
      fd.append('startDate', form.startDate)
      if (form.endDate) fd.append('endDate', form.endDate)
    } else {
      fd.append('purchaseDate', form.purchaseDate)
    }
    if (receiptFile) fd.append('receipt', receiptFile)
    if (form.paymentMode === 'association_pay' && paymentInfoFile) {
      fd.append('paymentInfo', paymentInfoFile)
    }

    try {
      const res = await fetch(`${basePath}/api/expenses`, {
        method: 'POST',
        body: fd,
      })

      if (res.ok) {
        setSuccess(true)
        resetForm()
        setTimeout(() => setSuccess(false), 5000)
      } else {
        const data = await res.json()
        setError(data.error || 'Fehler beim Einreichen. Bitte erneut versuchen.')
      }
    } catch {
      setError('Verbindungsfehler. Bitte erneut versuchen.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {success && (
        <div className="p-4 bg-green-900/30 border border-green-700 rounded-xl text-green-400">
          ✅ {form.isRecurring ? 'Laufende Kosten erfolgreich angelegt!' : 'Ausgabe erfolgreich eingereicht!'}
        </div>
      )}
      {error && (
        <div className="p-4 bg-red-900/30 border border-red-700 rounded-xl text-red-400">
          {error}
        </div>
      )}

      {/* Description */}
      <div>
        <label className={labelClass}>Was wurde gekauft? *</label>
        <input
          type="text"
          value={form.itemDescription}
          onChange={(e) => set('itemDescription', e.target.value)}
          placeholder="z. B. Verlängerungskabel, 3× 10m"
          required
          className={inputClass}
        />
      </div>

      {/* Category: Ober + Unter, proposals included */}
      <CategoryPicker
        obers={obers}
        value={categorySelection}
        onChange={updateCategory}
        errors={categoryErrors}
        inputClass={inputClass}
        labelClass={labelClass}
      />

      {/* Recurring toggle */}
      <label className="flex items-start gap-3 p-4 bg-gray-800/50 rounded-xl border border-gray-800 cursor-pointer">
        <input
          type="checkbox"
          checked={form.isRecurring}
          onChange={(e) => set('isRecurring', e.target.checked)}
          className="mt-1 w-4 h-4 accent-amber-500"
        />
        <span className="text-sm text-gray-300">
          Laufende Kosten
        </span>
      </label>

      {/* Date OR recurring fields */}
      {form.isRecurring ? (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>Intervall *</label>
            <select
              value={form.interval}
              onChange={(e) => set('interval', e.target.value)}
              required
              className={inputClass}
            >
              <option value="monthly">Monatlich</option>
              <option value="quarterly">Vierteljährlich</option>
              <option value="yearly">Jährlich</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Startdatum *</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => set('startDate', e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Enddatum (optional)</label>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => set('endDate', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>
      ) : (
        <div>
          <label className={labelClass}>Kaufdatum (Rechnungsdatum) *</label>
          <input
            type="date"
            value={form.purchaseDate}
            onChange={(e) => set('purchaseDate', e.target.value)}
            required
            className={inputClass}
          />
          <div className="mt-2 bg-gray-800/60 border border-gray-700 rounded-xl p-3 text-xs text-gray-400">
            ℹ️ Bitte das Datum der Rechnung bzw. der tatsächlichen Überweisung eintragen – nicht das
            Datum, an dem du dieses Formular ausfüllst. Für die Einnahmen-Überschuss-Rechnung des
            Vereins zählt allein der Tag, an dem das Geld geflossen ist.
          </div>
        </div>
      )}

      {/* Amount */}
      <div>
        <label className={labelClass}>Betrag (EUR) *</label>
        <input
          type="text"
          inputMode="decimal"
          value={form.amountEur}
          onChange={(e) => {
            set('amountEur', e.target.value)
            if (amountError) setAmountError('')
          }}
          onBlur={() => {
            if (!form.amountEur.trim()) return
            const parsed = parseEurInput(form.amountEur)
            if (parsed === null || parsed <= 0) {
              setAmountError('Bitte einen gültigen Betrag größer 0 eingeben (z. B. 12,50).')
              return
            }
            setAmountError('')
            set('amountEur', formatEurInput(parsed))
          }}
          placeholder="0,00"
          required
          className={amountError ? inputErrorClass : inputClass}
        />
        {amountError && <p className="text-red-400 text-xs mt-1">{amountError}</p>}
      </div>

      {/* Payment mode */}
      <div>
        <label className={labelClass}>Wie wird das bezahlt? *</label>
        <div className="space-y-3">
          {PAYMENT_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`block border rounded-xl p-3 cursor-pointer transition-colors ${
                form.paymentMode === option.value
                  ? 'border-amber-500 bg-amber-500/5'
                  : 'border-gray-700 bg-gray-800/50 hover:border-gray-600'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="paymentMode"
                  value={option.value}
                  checked={form.paymentMode === option.value}
                  onChange={() => set('paymentMode', option.value)}
                  className="mt-1 w-4 h-4 accent-amber-500 shrink-0"
                />
                <span>
                  <span className="block text-sm font-semibold text-white">{option.title}</span>
                  <span className="block text-xs text-gray-400 mt-0.5">{option.hint}</span>
                </span>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* IBAN – only relevant when a reimbursement is due */}
      {form.paymentMode === 'reimbursement' && (
        <div>
          <label className={labelClass}>IBAN *</label>
          <input
            type="text"
            value={form.iban}
            onChange={(e) => set('iban', e.target.value.toUpperCase())}
            placeholder="DE00 0000 0000 0000 0000 00"
            required
            className={inputClass}
          />
        </div>
      )}

      {/* Extra fields for invoices the association still has to pay */}
      {form.paymentMode === 'association_pay' && (
        <div className="space-y-5">
          <div>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.paymentAuthorizedConfirmed}
                onChange={(e) => set('paymentAuthorizedConfirmed', e.target.checked)}
                required
                className="mt-1 w-4 h-4 accent-amber-500 shrink-0"
              />
              <span className="text-sm text-gray-300">
                Ich habe alle Zahlungsmodalitäten an eine im Konto bevollmächtigte Person weitergegeben
                und die Zahlung so angewiesen.
              </span>
            </label>
            <p className="text-xs text-gray-500 mt-1">
              So ist sichergestellt, dass alle Infos beim Kassenwart liegen und die Zahlung ausgeführt
              werden kann.
            </p>
          </div>

          <div>
            <label className={labelClass}>Zahlungsinformationen / Rechnung (optional)</label>
            <input
              ref={paymentInfoInputRef}
              type="file"
              accept={RECEIPT_ACCEPT}
              onChange={handlePaymentInfoChange}
              className={fileInputClass}
            />
            <p className="text-xs text-gray-500 mt-1">PDF oder Bild (JPG, PNG, WebP), maximal 10 MB.</p>
            {paymentInfoError && <p className="text-red-400 text-xs mt-1">{paymentInfoError}</p>}
            {paymentInfoFile && !paymentInfoError && (
              <p className="text-xs text-gray-400 mt-1">Ausgewählt: {paymentInfoFile.name}</p>
            )}
          </div>
        </div>
      )}

      {/* Purchased By + Paid To */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>Eingereicht von (Name) *</label>
          <input
            type="text"
            value={form.purchasedBy}
            onChange={(e) => set('purchasedBy', e.target.value)}
            placeholder="Dein Name"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Gezahlt an *</label>
          <input
            type="text"
            value={form.paidTo}
            onChange={(e) => set('paidTo', e.target.value)}
            placeholder="z. B. Baumarkt Meyer"
            required
            className={inputClass}
          />
        </div>
      </div>

      {/* Receipt Upload */}
      <div>
        <label className={labelClass}>Beleg hochladen (optional)</label>
        <input
          ref={fileInputRef}
          type="file"
          accept={RECEIPT_ACCEPT}
          onChange={handleReceiptChange}
          className={fileInputClass}
        />
        <p className="text-xs text-gray-500 mt-1">PDF oder Bild (JPG, PNG, WebP), maximal 10 MB.</p>
        {receiptError && <p className="text-red-400 text-xs mt-1">{receiptError}</p>}
        {receiptFile && !receiptError && (
          <p className="text-xs text-gray-400 mt-1">Ausgewählt: {receiptFile.name}</p>
        )}
      </div>

      {/* Comment */}
      <div>
        <label className={labelClass}>Kommentar (optional)</label>
        <textarea
          value={form.comment}
          onChange={(e) => set('comment', e.target.value)}
          placeholder="Zusätzliche Infos, Kontext, Belegnummer …"
          rows={3}
          className={inputClass + ' resize-none'}
        />
      </div>

      <button
        type="submit"
        disabled={loading || !!receiptError || !!paymentInfoError || !!amountError}
        className={primaryButtonClass}
      >
        {loading
          ? 'Wird eingereicht …'
          : form.isRecurring
            ? 'Laufende Kosten anlegen'
            : 'Ausgabe einreichen'}
      </button>
    </form>
  )
}
