'use client'

import { useState, useEffect, useCallback, Fragment } from 'react'
import Link from 'next/link'

interface BudgetCategory {
  id: string
  name: string
  parentId: string | null
  plannedAmountEur: number | null
  spent: number
}

interface BudgetOberCategory extends BudgetCategory {
  children: BudgetCategory[]
}

interface BudgetOverviewProps {
  role: 'member' | 'treasurer'
}

function formatEur(amount: number) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount)
}

export default function BudgetOverview({ role }: BudgetOverviewProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

  const [year, setYear] = useState(new Date().getFullYear())
  const [categories, setCategories] = useState<BudgetOberCategory[]>([])
  const [loading, setLoading] = useState(true)

  const fetchBudgets = useCallback(async (y: number) => {
    setLoading(true)
    const res = await fetch(`${basePath}/api/category-budgets?year=${y}`)
    if (res.ok) setCategories(await res.json())
    setLoading(false)
  }, [basePath])

  useEffect(() => { fetchBudgets(year) }, [fetchBudgets, year])

  async function saveBudget(categoryId: string, plannedAmountEur: number) {
    await fetch(`${basePath}/api/category-budgets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId, year, plannedAmountEur }),
    })
    fetchBudgets(year)
  }

  const inputClass = 'bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500'

  return (
    <div className="space-y-4">
      {/* Year selector + treasurer-only category management link */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {role === 'treasurer' ? (
          <Link
            href="/verwaltung/kategorien"
            className="text-sm text-amber-400 hover:text-amber-300 transition-colors"
          >
            Kategorien verwalten →
          </Link>
        ) : (
          <Link
            href="/kategorie-vorschlagen"
            className="text-sm text-amber-400 hover:text-amber-300 transition-colors"
          >
            Kategorie vorschlagen →
          </Link>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-400">
          Jahr
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value) || new Date().getFullYear())}
            className={inputClass + ' w-28'}
          />
        </label>
      </div>

      <BudgetTable categories={categories} loading={loading} role={role} onSave={saveBudget} />
    </div>
  )
}

function BudgetTable({
  categories,
  loading,
  role,
  onSave,
}: {
  categories: BudgetOberCategory[]
  loading: boolean
  role: 'member' | 'treasurer'
  onSave: (categoryId: string, plannedAmountEur: number) => void
}) {
  if (loading) return <div className="bg-gray-900 rounded-2xl border border-gray-800 p-6 text-center text-gray-500 animate-pulse">Lade …</div>
  if (!categories.length) return <div className="bg-gray-900 rounded-2xl border border-gray-800 p-6 text-center text-gray-500">Keine Kategorien.</div>

  return (
    <div className="bg-gray-900 rounded-2xl border border-gray-800 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left">
              <th className="px-3 py-2 text-gray-400 font-medium">Kategorie</th>
              <th className="px-3 py-2 text-gray-400 font-medium text-right">Geplant (€)</th>
              <th className="px-3 py-2 text-gray-400 font-medium text-right">Ausgegeben (€)</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((ober) => {
              const oberOverBudget = ober.plannedAmountEur !== null && ober.plannedAmountEur > 0 && ober.spent > ober.plannedAmountEur
              return (
                <Fragment key={ober.id}>
                  <tr className="border-b border-gray-800/50 bg-gray-800/40 font-semibold">
                    <td className="px-3 py-1.5 text-white">{ober.name}</td>
                    <td className={`px-3 py-1.5 text-right ${oberOverBudget ? 'text-red-400' : 'text-gray-100'}`}>
                      {formatEur(ober.plannedAmountEur ?? 0)}
                    </td>
                    <td className={`px-3 py-1.5 text-right ${oberOverBudget ? 'text-red-400' : 'text-gray-100'}`}>
                      {formatEur(ober.spent)}
                    </td>
                  </tr>
                  {ober.children.map((unter) => (
                    <BudgetRow key={unter.id} category={unter} role={role} onSave={onSave} />
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function BudgetRow({
  category,
  role,
  onSave,
}: {
  category: BudgetCategory
  role: 'member' | 'treasurer'
  onSave: (categoryId: string, plannedAmountEur: number) => void
}) {
  const [planned, setPlanned] = useState(category.plannedAmountEur === null ? '' : String(category.plannedAmountEur))

  useEffect(() => {
    setPlanned(category.plannedAmountEur === null ? '' : String(category.plannedAmountEur))
  }, [category.plannedAmountEur])

  const overBudget = category.plannedAmountEur !== null && category.plannedAmountEur > 0 && category.spent > category.plannedAmountEur

  function handleBlur() {
    const value = parseFloat(planned)
    if (!Number.isNaN(value) && value >= 0) onSave(category.id, value)
  }

  return (
    <tr className={`border-b border-gray-800/30 ${overBudget ? 'bg-red-900/10' : ''}`}>
      <td className="px-3 py-1.5 pl-8 text-gray-300">{category.name}</td>
      <td className="px-3 py-1.5 text-right">
        {role === 'treasurer' ? (
          <input
            type="number"
            step="0.01"
            min="0"
            value={planned}
            onChange={(e) => setPlanned(e.target.value)}
            onBlur={handleBlur}
            placeholder="–"
            className={`w-24 text-right bg-gray-800 border rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:border-amber-500 ${overBudget ? 'border-red-600' : 'border-gray-700'}`}
          />
        ) : (
          <span className={overBudget ? 'text-red-400 font-medium' : 'text-gray-200'}>
            {category.plannedAmountEur === null ? '–' : formatEur(category.plannedAmountEur)}
          </span>
        )}
      </td>
      <td className={`px-3 py-1.5 text-right ${overBudget ? 'text-red-400 font-medium' : 'text-gray-300'}`}>
        {formatEur(category.spent)}
      </td>
    </tr>
  )
}
