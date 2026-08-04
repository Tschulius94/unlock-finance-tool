'use client'

import { useState, useEffect } from 'react'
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

type CategoryType = 'expense' | 'income'

export default function CategoryProposalForm() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

  const [categoryType, setCategoryType] = useState<CategoryType>('expense')
  const [obers, setObers] = useState<CategoryNode[]>([])
  const [selection, setSelection] = useState<CategorySelection>(emptyCategorySelection)
  const [categoryErrors, setCategoryErrors] = useState<CategorySelectionErrors>({})
  const [proposedBy, setProposedBy] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`${basePath}/api/categories?type=${categoryType}&grouped=true`)
      .then((r) => r.json())
      .then(setObers)
      .catch(() => setError('Kategorien konnten nicht geladen werden.'))
  }, [basePath, categoryType])

  function switchType(next: CategoryType) {
    setCategoryType(next)
    // The two types have completely separate trees.
    setSelection(emptyCategorySelection)
    setCategoryErrors({})
  }

  function updateCategory(next: CategorySelection) {
    setSelection(next)
    if (hasCategoryErrors(categoryErrors)) setCategoryErrors(validateCategorySelection(next))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const nextCategoryErrors = validateCategorySelection(selection)
    // Only a genuinely new name is worth proposing.
    if (!hasCategoryErrors(nextCategoryErrors) && !isAnythingProposed(selection)) {
      nextCategoryErrors.category = 'Diese Kategorie gibt es schon – wähle „➕ Neue Unterkategorie vorschlagen“.'
    }
    setCategoryErrors(nextCategoryErrors)
    if (hasCategoryErrors(nextCategoryErrors)) return

    setLoading(true)
    setError('')

    try {
      const res = await fetch(`${basePath}/api/category-proposals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposedName: resolvedCategoryName(selection),
          proposalScope: 'unter',
          parentCategoryName: resolvedParentName(selection),
          parentIsNew: isParentNew(selection),
          categoryType,
          proposedBy,
        }),
      })

      if (res.ok) {
        setSuccess(true)
        setSelection(emptyCategorySelection)
        setCategoryErrors({})
        setProposedBy('')
        setTimeout(() => setSuccess(false), 5000)
      } else {
        const data = await res.json()
        setError(data.error || 'Fehler beim Absenden. Bitte erneut versuchen.')
      }
    } catch {
      setError('Verbindungsfehler. Bitte erneut versuchen.')
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors disabled:opacity-50'
  const labelClass = 'block text-sm font-medium text-gray-400 mb-2'

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {success && (
        <div className="p-4 bg-green-900/30 border border-green-700 rounded-xl text-green-400">
          ✅ Vorschlag abgeschickt – der Kassenwart schaut ihn sich an.
        </div>
      )}
      {error && (
        <div className="p-4 bg-red-900/30 border border-red-700 rounded-xl text-red-400">
          {error}
        </div>
      )}

      {/* Type */}
      <div>
        <label className={labelClass}>Wofür ist die Kategorie? *</label>
        <div className="grid grid-cols-2 gap-3">
          {([
            { value: 'expense' as const, label: 'Ausgabe' },
            { value: 'income' as const, label: 'Einnahme' },
          ]).map((option) => (
            <label
              key={option.value}
              className={`flex items-center justify-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-all text-sm font-medium ${
                categoryType === option.value
                  ? 'border-amber-500 bg-amber-500/10 text-amber-400'
                  : 'border-gray-700 bg-gray-800 text-gray-300 hover:border-gray-600'
              }`}
            >
              <input
                type="radio"
                name="categoryType"
                value={option.value}
                checked={categoryType === option.value}
                onChange={() => switchType(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>

      <CategoryPicker
        obers={obers}
        value={selection}
        onChange={updateCategory}
        errors={categoryErrors}
        inputClass={inputClass}
        labelClass={labelClass}
        showBookingHint={false}
      />

      {/* Proposer */}
      <div>
        <label className={labelClass}>Dein Name *</label>
        <input
          type="text"
          value={proposedBy}
          onChange={(e) => setProposedBy(e.target.value)}
          placeholder="Für Rückfragen"
          required
          className={inputClass}
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold py-3 px-4 rounded-xl transition-colors text-base"
      >
        {loading ? 'Wird abgeschickt …' : 'Vorschlag abschicken'}
      </button>
    </form>
  )
}
