'use client'

import { useState, useEffect, useCallback, useRef, Fragment } from 'react'
import Link from 'next/link'
import { formatEur } from '@/lib/format'
import { parseEurInput, formatEurInput } from '@/lib/money'
import { cardClass } from '@/lib/ui'
import BudgetCharts from './BudgetCharts'

interface BudgetUnterCategory {
  id: string
  name: string
  parentId: string
  plannedAmountEur: number | null
  spent: number
}

interface BudgetOberCategory {
  id: string
  name: string
  parentId: null
  ownPlannedAmountEur: number | null
  childrenPlannedSum: number
  effectivePlannedAmountEur: number
  spent: number
  children: BudgetUnterCategory[]
}

interface BudgetData {
  year: number
  totalPlanned: number
  totalSpent: number
  unassignedSpent: number
  categories: BudgetOberCategory[]
}

interface BudgetOverviewProps {
  role: 'member' | 'treasurer'
}

const budgetInputBaseClass =
  'w-24 sm:w-28 text-right bg-gray-800 border rounded-lg px-2 py-1 text-white text-sm focus:outline-none transition-colors'

export default function BudgetOverview({ role }: BudgetOverviewProps) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

  const [year, setYear] = useState(() => new Date().getFullYear())
  const [years, setYears] = useState<number[]>([])
  const [data, setData] = useState<BudgetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [collapsedOberIds, setCollapsedOberIds] = useState<Set<string>>(new Set())
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  const [rowFlash, setRowFlash] = useState<Record<string, boolean>>({})

  const rowRefs = useRef(new Map<string, HTMLTableRowElement>())
  const flashTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const errorTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  useEffect(() => {
    fetch(`${basePath}/api/category-budgets/years`)
      .then((r) => r.json())
      .then(setYears)
      .catch(() => {})
  }, [basePath])

  // Only ever toggled on first load and on an actual year switch – a budget
  // save must never make the table flicker back to a loading state.
  const fetchBudgets = useCallback(async (y: number) => {
    setLoading(true)
    const res = await fetch(`${basePath}/api/category-budgets?year=${y}`)
    if (res.ok) setData(await res.json())
    setLoading(false)
  }, [basePath])

  useEffect(() => { fetchBudgets(year) }, [fetchBudgets, year])

  useEffect(() => {
    const flashes = flashTimers.current
    const errors = errorTimers.current
    return () => {
      flashes.forEach((t) => clearTimeout(t))
      errors.forEach((t) => clearTimeout(t))
    }
  }, [])

  function flashRow(categoryId: string) {
    setRowFlash((prev) => ({ ...prev, [categoryId]: true }))
    const existing = flashTimers.current.get(categoryId)
    if (existing) clearTimeout(existing)
    flashTimers.current.set(
      categoryId,
      setTimeout(() => {
        setRowFlash((prev) => {
          const next = { ...prev }
          delete next[categoryId]
          return next
        })
      }, 1500)
    )
  }

  function showRowError(categoryId: string, message: string) {
    setRowErrors((prev) => ({ ...prev, [categoryId]: message }))
    const existing = errorTimers.current.get(categoryId)
    if (existing) clearTimeout(existing)
    errorTimers.current.set(
      categoryId,
      setTimeout(() => {
        setRowErrors((prev) => {
          const next = { ...prev }
          delete next[categoryId]
          return next
        })
      }, 4000)
    )
  }

  function clearRowError(categoryId: string) {
    setRowErrors((prev) => {
      if (!(categoryId in prev)) return prev
      const next = { ...prev }
      delete next[categoryId]
      return next
    })
  }

  function findCommittedValue(categoryId: string): number | null | undefined {
    if (!data) return undefined
    for (const ober of data.categories) {
      if (ober.id === categoryId) return ober.ownPlannedAmountEur
      const unter = ober.children.find((c) => c.id === categoryId)
      if (unter) return unter.plannedAmountEur
    }
    return undefined
  }

  function applyLocalUpdate(prev: BudgetData, categoryId: string, value: number | null): BudgetData {
    const categories = prev.categories.map((ober) => {
      if (ober.id === categoryId) {
        return { ...ober, ownPlannedAmountEur: value, effectivePlannedAmountEur: value ?? ober.childrenPlannedSum }
      }
      const childIdx = ober.children.findIndex((c) => c.id === categoryId)
      if (childIdx === -1) return ober
      const children = ober.children.map((c, i) => (i === childIdx ? { ...c, plannedAmountEur: value } : c))
      const childrenPlannedSum = children.reduce((sum, c) => sum + (c.plannedAmountEur ?? 0), 0)
      return {
        ...ober,
        children,
        childrenPlannedSum,
        effectivePlannedAmountEur: ober.ownPlannedAmountEur ?? childrenPlannedSum,
      }
    })
    const totalPlanned = categories.reduce((sum, c) => sum + c.effectivePlannedAmountEur, 0)
    return { ...prev, categories, totalPlanned }
  }

  // Optimistic: the UI updates (and the request fires) immediately; a failed
  // request rolls the single edited value back and flags just that row.
  async function saveBudget(categoryId: string, value: number | null) {
    const previous = findCommittedValue(categoryId)
    if (previous === undefined || previous === value) return

    setData((prev) => (prev ? applyLocalUpdate(prev, categoryId, value) : prev))
    clearRowError(categoryId)

    try {
      const res = await fetch(`${basePath}/api/category-budgets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryId, year, plannedAmountEur: value }),
      })
      if (!res.ok) throw new Error('save failed')
      flashRow(categoryId)
    } catch {
      setData((prev) => (prev ? applyLocalUpdate(prev, categoryId, previous) : prev))
      showRowError(categoryId, 'Speichern fehlgeschlagen.')
    }
  }

  function toggleOber(id: string) {
    setCollapsedOberIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectOber(id: string) {
    setCollapsedOberIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    rowRefs.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const yearOptions = years.includes(year) ? years : [...years, year].sort((a, b) => b - a)

  return (
    <div className="space-y-4">
      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-4">
        <div className={cardClass + ' p-5'}>
          <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Geplante Ausgaben</div>
          <div className="text-2xl font-bold text-white">{formatEur(data?.totalPlanned ?? 0)}</div>
        </div>
        <div className={cardClass + ' p-5'}>
          <div className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Bereits ausgegeben</div>
          <div className="text-2xl font-bold text-amber-400">{formatEur(data?.totalSpent ?? 0)}</div>
        </div>
      </div>

      {/* Category link + year selector */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {role === 'treasurer' ? (
          <Link href="/verwaltung/kategorien" className="text-sm text-amber-400 hover:text-amber-300 transition-colors">
            Kategorien verwalten →
          </Link>
        ) : (
          <Link href="/kategorie-vorschlagen" className="text-sm text-amber-400 hover:text-amber-300 transition-colors">
            Kategorie vorschlagen →
          </Link>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-400">
          Kalenderjahr
          <select
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value))}
            className="bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <div className={cardClass + ' p-6 text-center text-gray-500 animate-pulse'}>Lade …</div>
      ) : !data || data.categories.length === 0 ? (
        <div className={cardClass + ' p-6 text-center text-gray-500'}>Keine Kategorien.</div>
      ) : (
        <>
          <BudgetTable
            data={data}
            role={role}
            collapsedOberIds={collapsedOberIds}
            onToggleOber={toggleOber}
            onSave={saveBudget}
            rowErrors={rowErrors}
            rowFlash={rowFlash}
            rowRefs={rowRefs}
          />
          <BudgetCharts
            categories={data.categories.map((c) => ({
              id: c.id,
              name: c.name,
              effectivePlannedAmountEur: c.effectivePlannedAmountEur,
              spent: c.spent,
            }))}
            onSelectOber={selectOber}
          />
        </>
      )}
    </div>
  )
}

type RowKind = 'normal' | 'warn' | 'dim'

function rowKind(hasPlan: boolean, spent: number): RowKind {
  if (hasPlan) return 'normal'
  return spent > 0 ? 'warn' : 'dim'
}

function BudgetTable({
  data,
  role,
  collapsedOberIds,
  onToggleOber,
  onSave,
  rowErrors,
  rowFlash,
  rowRefs,
}: {
  data: BudgetData
  role: 'member' | 'treasurer'
  collapsedOberIds: Set<string>
  onToggleOber: (id: string) => void
  onSave: (categoryId: string, value: number | null) => void
  rowErrors: Record<string, string>
  rowFlash: Record<string, boolean>
  rowRefs: { current: Map<string, HTMLTableRowElement> }
}) {
  return (
    <div className={cardClass + ' overflow-hidden'}>
      <div className="overflow-x-auto overflow-y-auto max-h-[70vh]">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-[1] bg-gray-900">
            <tr className="border-b border-gray-800 text-left">
              <th className="px-3 py-2 text-gray-400 font-medium">Kategorie</th>
              <th className="px-3 py-2 text-gray-400 font-medium text-right">Geplant</th>
              <th className="px-3 py-2 text-gray-400 font-medium text-right">Ausgegeben</th>
              <th className="px-3 py-2 text-gray-400 font-medium text-right">Differenz</th>
            </tr>
          </thead>
          <tbody>
            {data.categories.map((ober) => {
              const collapsed = collapsedOberIds.has(ober.id)
              const hasPlan = ober.ownPlannedAmountEur !== null || ober.childrenPlannedSum > 0
              const kind = rowKind(hasPlan, ober.spent)
              const overAllocated =
                ober.ownPlannedAmountEur !== null && ober.childrenPlannedSum > ober.ownPlannedAmountEur

              return (
                <Fragment key={ober.id}>
                  <tr
                    ref={(el) => {
                      if (el) rowRefs.current.set(ober.id, el)
                      else rowRefs.current.delete(ober.id)
                    }}
                    className={`border-b border-gray-800/50 font-semibold ${
                      kind === 'warn' ? 'bg-amber-900/10 border-l-2 border-l-amber-500' : 'bg-gray-800/40'
                    }`}
                  >
                    <td className="px-3 py-1.5">
                      <button type="button" onClick={() => onToggleOber(ober.id)} className="inline-flex items-center gap-1.5 text-left">
                        <span className="text-gray-500 text-xs w-3 inline-block shrink-0">{collapsed ? '▸' : '▾'}</span>
                        <span className={kind === 'dim' ? 'text-gray-500' : kind === 'warn' ? 'text-amber-300' : 'text-white'}>
                          {kind === 'warn' && '⚠️ '}
                          {ober.name}
                        </span>
                        <span className="text-gray-500 text-xs font-normal">({ober.children.length})</span>
                      </button>
                    </td>
                    <td className="px-3 py-1.5 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {role === 'treasurer' ? (
                        <BudgetMoneyInput
                          committedValue={ober.ownPlannedAmountEur}
                          onCommit={(v) => onSave(ober.id, v)}
                          error={rowErrors[ober.id]}
                          saved={!!rowFlash[ober.id]}
                        />
                      ) : (
                        <span className={kind === 'dim' ? 'text-gray-500' : 'text-gray-100'}>
                          {formatEur(ober.effectivePlannedAmountEur)}
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right ${kind === 'dim' ? 'text-gray-500' : 'text-gray-100'}`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {formatEur(ober.spent)}
                    </td>
                    <td className="px-3 py-1.5 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      <DifferenzCell hasPlan={hasPlan} planned={ober.effectivePlannedAmountEur} spent={ober.spent} />
                    </td>
                  </tr>

                  {/* Rahmenbudget vs. sum-of-children breakdown */}
                  <tr className={overAllocated ? 'bg-amber-900/10' : undefined}>
                    <td colSpan={4} className={`px-3 pb-1.5 pl-8 text-[11px] ${overAllocated ? 'text-amber-400' : 'text-gray-500'}`}>
                      {overAllocated
                        ? `Unterkategorien überschreiten den Rahmen um ${formatEur(ober.childrenPlannedSum - (ober.ownPlannedAmountEur ?? 0))}`
                        : ober.ownPlannedAmountEur !== null
                          ? `Rahmenbudget · ${formatEur(ober.childrenPlannedSum)} auf Unterkategorien verteilt · ${formatEur(
                              ober.ownPlannedAmountEur - ober.childrenPlannedSum
                            )} noch frei`
                          : `Kein Rahmenbudget · ${formatEur(ober.childrenPlannedSum)} aus Unterkategorien summiert`}
                    </td>
                  </tr>

                  {!collapsed &&
                    ober.children.map((unter) => (
                      <UnterRow
                        key={unter.id}
                        category={unter}
                        role={role}
                        onSave={onSave}
                        error={rowErrors[unter.id]}
                        saved={!!rowFlash[unter.id]}
                      />
                    ))}
                </Fragment>
              )
            })}

            {data.unassignedSpent > 0 && (
              <tr className="border-t border-amber-700/30 bg-amber-900/10">
                <td className="px-3 py-2 text-amber-300 font-medium">
                  ⚠️ Ohne gültige Kategorie
                  {role === 'treasurer' && (
                    <Link href="/verwaltung?categoryPending=true" className="ml-2 text-xs text-amber-400 hover:text-amber-300 underline">
                      ansehen →
                    </Link>
                  )}
                </td>
                <td className="px-3 py-2 text-right text-gray-600">–</td>
                <td className="px-3 py-2 text-right text-amber-400 font-medium" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatEur(data.unassignedSpent)}
                </td>
                <td className="px-3 py-2 text-right text-gray-600">–</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function UnterRow({
  category,
  role,
  onSave,
  error,
  saved,
}: {
  category: BudgetUnterCategory
  role: 'member' | 'treasurer'
  onSave: (categoryId: string, value: number | null) => void
  error?: string
  saved: boolean
}) {
  const hasPlan = category.plannedAmountEur !== null
  const kind = rowKind(hasPlan, category.spent)

  return (
    <tr className={`border-b border-gray-800/30 ${kind === 'warn' ? 'bg-amber-900/10 border-l-2 border-l-amber-500' : ''}`}>
      <td className={`px-3 py-1.5 pl-8 ${kind === 'dim' ? 'text-gray-500' : kind === 'warn' ? 'text-amber-300' : 'text-gray-300'}`}>
        {kind === 'warn' && '⚠️ '}
        {category.name}
      </td>
      <td className="px-3 py-1.5 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {role === 'treasurer' ? (
          <BudgetMoneyInput
            committedValue={category.plannedAmountEur}
            onCommit={(v) => onSave(category.id, v)}
            error={error}
            saved={saved}
          />
        ) : (
          <span className={kind === 'dim' ? 'text-gray-500' : 'text-gray-200'}>
            {category.plannedAmountEur === null ? '–' : formatEur(category.plannedAmountEur)}
          </span>
        )}
      </td>
      <td className={`px-3 py-1.5 text-right ${kind === 'dim' ? 'text-gray-500' : 'text-gray-300'}`} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatEur(category.spent)}
      </td>
      <td className="px-3 py-1.5 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <DifferenzCell hasPlan={hasPlan} planned={category.plannedAmountEur ?? 0} spent={category.spent} />
      </td>
    </tr>
  )
}

function DifferenzCell({ hasPlan, planned, spent }: { hasPlan: boolean; planned: number; spent: number }) {
  if (!hasPlan) {
    return spent > 0 ? (
      <span className="text-amber-400 font-medium">kein Budget</span>
    ) : (
      <span className="text-gray-500">–</span>
    )
  }
  const diff = planned - spent
  return diff >= 0 ? (
    <span className="text-green-400 font-medium">+{formatEur(diff)}</span>
  ) : (
    <span className="text-red-400 font-medium">{formatEur(diff)}</span>
  )
}

/**
 * A budget cell's input. Keeps its own display string so the user can type
 * freely; only commits (parses + saves) on blur or Enter. Escape reverts to
 * the last committed value. Enter also advances focus to the next
 * data-budget-input in document order, so the treasurer can tab through a
 * whole category tree without touching the mouse.
 */
function BudgetMoneyInput({
  committedValue,
  onCommit,
  error,
  saved,
}: {
  committedValue: number | null
  onCommit: (value: number | null) => void
  error?: string
  saved?: boolean
}) {
  const [display, setDisplay] = useState(committedValue === null ? '' : formatEurInput(committedValue))
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    setDisplay(committedValue === null ? '' : formatEurInput(committedValue))
  }, [committedValue])

  function commit() {
    const trimmed = display.trim()
    if (trimmed === '') {
      setLocalError('')
      onCommit(null)
      return
    }
    const parsed = parseEurInput(trimmed)
    if (parsed === null) {
      setLocalError('Ungültiger Betrag.')
      return
    }
    setLocalError('')
    setDisplay(formatEurInput(parsed))
    onCommit(parsed)
  }

  function focusNext() {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-budget-input="true"]'))
    const idx = inputs.indexOf(document.activeElement as HTMLInputElement)
    if (idx >= 0 && idx < inputs.length - 1) inputs[idx + 1].focus()
  }

  const combinedError = localError || error
  const colorClass = combinedError
    ? 'border-red-600 focus:border-red-500'
    : 'border-gray-700 focus:border-amber-500'

  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1">
        <input
          type="text"
          inputMode="decimal"
          data-budget-input="true"
          value={display}
          placeholder="–"
          onChange={(e) => {
            setDisplay(e.target.value)
            if (localError) setLocalError('')
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
              focusNext()
            }
            if (e.key === 'Escape') {
              setDisplay(committedValue === null ? '' : formatEurInput(committedValue))
              setLocalError('')
            }
          }}
          className={`${budgetInputBaseClass} ${colorClass}`}
        />
        {saved && !combinedError && <span className="text-green-400 text-xs">✓</span>}
      </span>
      {combinedError && <span className="text-red-400 text-[10px] mt-0.5">{combinedError}</span>}
    </span>
  )
}
