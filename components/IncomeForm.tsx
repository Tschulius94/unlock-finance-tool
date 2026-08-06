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
import { inputClass, labelClass } from '@/lib/ui'

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024
const RECEIPT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp'

// See ExpenseForm.tsx for why this is a standalone string rather than a
// composed override of inputClass.
const inputErrorClass =
  'w-full bg-gray-800 border border-red-600 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-colors disabled:opacity-50'

export default function IncomeForm() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [obers, setObers] = useState<CategoryNode[]>([])
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptError, setReceiptError] = useState('')
  const [categorySelection, setCategorySelection] = useState<CategorySelection>(emptyCategorySelection)
  const [categoryErrors, setCategoryErrors] = useState<CategorySelectionErrors>({})
  const [amountError, setAmountError] = useState('')

  const [form, setForm] = useState({
    description: '',
    receivedFrom: '',
    incomeDate: new Date().toISOString().split('T')[0],
    amountEur: '',
    comment: '',
  })

  useEffect(() => {
    fetch(`${basePath}/api/categories?type=income&grouped=true`)
      .then((r) => r.json())
      .then(setObers)
      .catch(() => setError('Kategorien konnten nicht geladen werden.'))
  }, [basePath])

  function set(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function updateCategory(next: CategorySelection) {
    setCategorySelection(next)
    if (hasCategoryErrors(categoryErrors)) setCategoryErrors(validateCategorySelection(next))
  }

  function resetForm() {
    setForm({
      description: '',
      receivedFrom: '',
      incomeDate: new Date().toISOString().split('T')[0],
      amountEur: '',
      comment: '',
    })
    setCategorySelection(emptyCategorySelection)
    setCategoryErrors({})
    setAmountError('')
    setReceiptFile(null)
    setReceiptError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] || null
    setReceiptError('')
    if (!file) {
      setReceiptFile(null)
      return
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setReceiptError('Die Datei ist zu groß (maximal 10 MB).')
      setReceiptFile(null)
      e.target.value = ''
      return
    }
    setReceiptFile(file)
  }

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
    fd.append('description', form.description)
    fd.append('category', categoryName)
    fd.append('categoryParent', parentName)
    fd.append('categoryPending', String(proposed))
    if (proposed) {
      fd.append('categoryProposal', categoryName)
      fd.append('categoryProposalScope', 'unter')
      fd.append('categoryProposalParent', parentName)
      fd.append('categoryProposalParentIsNew', String(isParentNew(categorySelection)))
    }
    fd.append('receivedFrom', form.receivedFrom)
    fd.append('incomeDate', form.incomeDate)
    fd.append('amountEur', String(parsedAmount))
    if (form.comment) fd.append('comment', form.comment)
    if (receiptFile) fd.append('receipt', receiptFile)

    try {
      const res = await fetch(`${basePath}/api/income`, {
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
          ✅ Einnahme erfolgreich eingetragen!
        </div>
      )}
      {error && (
        <div className="p-4 bg-red-900/30 border border-red-700 rounded-xl text-red-400">
          {error}
        </div>
      )}

      {/* Description */}
      <div>
        <label className={labelClass}>Beschreibung *</label>
        <input
          type="text"
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          placeholder="z. B. Ticketverkauf Vorverkauf Phase 1"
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

      {/* Received From */}
      <div>
        <label className={labelClass}>Erhalten von *</label>
        <input
          type="text"
          value={form.receivedFrom}
          onChange={(e) => set('receivedFrom', e.target.value)}
          placeholder="z. B. Ticket-Käufer:in, Förderverein …"
          required
          className={inputClass}
        />
      </div>

      {/* Date + Amount */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={labelClass}>Datum *</label>
          <input
            type="date"
            value={form.incomeDate}
            onChange={(e) => set('incomeDate', e.target.value)}
            required
            className={inputClass}
          />
        </div>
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
      </div>

      {/* Receipt Upload */}
      <div>
        <label className={labelClass}>Beleg hochladen (optional)</label>
        <input
          ref={fileInputRef}
          type="file"
          accept={RECEIPT_ACCEPT}
          onChange={handleReceiptChange}
          className={inputClass + ' file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-green-600 file:text-white file:font-medium file:cursor-pointer cursor-pointer'}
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
          placeholder="Zusätzliche Infos …"
          rows={3}
          className={inputClass + ' resize-none'}
        />
      </div>

      <button
        type="submit"
        disabled={loading || !!receiptError || !!amountError}
        className="w-full bg-green-600 hover:bg-green-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-semibold py-3 px-4 rounded-xl transition-colors text-base"
      >
        {loading ? 'Wird eingetragen …' : 'Einnahme eintragen'}
      </button>
    </form>
  )
}
