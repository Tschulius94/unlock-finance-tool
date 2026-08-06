'use client'

import { useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatEur } from '@/lib/format'
import { cardClass } from '@/lib/ui'

export interface ChartOberCategory {
  id: string
  name: string
  effectivePlannedAmountEur: number
  spent: number
}

const COLORS = [
  '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#a855f7',
  '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#84cc16',
]

type View = 'distribution' | 'planVsActual'

export default function BudgetCharts({
  categories,
  onSelectOber,
}: {
  categories: ChartOberCategory[]
  onSelectOber: (id: string) => void
}) {
  const [view, setView] = useState<View>('distribution')

  const distributionData = categories
    .filter((c) => c.effectivePlannedAmountEur > 0)
    .map((c) => ({ id: c.id, name: c.name, value: c.effectivePlannedAmountEur }))
  const totalPlanned = distributionData.reduce((sum, d) => sum + d.value, 0)
  const maxPlanned = Math.max(1, ...categories.map((c) => c.effectivePlannedAmountEur))

  return (
    <div className={cardClass + ' p-5'}>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <h2 className="font-semibold text-white">Budget-Visualisierung</h2>
        <div className="flex gap-1 bg-gray-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setView('distribution')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              view === 'distribution' ? 'bg-amber-500 text-gray-950' : 'text-gray-300 hover:text-white'
            }`}
          >
            Verteilung
          </button>
          <button
            type="button"
            onClick={() => setView('planVsActual')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              view === 'planVsActual' ? 'bg-amber-500 text-gray-950' : 'text-gray-300 hover:text-white'
            }`}
          >
            Plan vs. Ist
          </button>
        </div>
      </div>

      {view === 'distribution' ? (
        <DistributionView data={distributionData} totalPlanned={totalPlanned} onSelectOber={onSelectOber} />
      ) : (
        <PlanVsActualView categories={categories} maxPlanned={maxPlanned} onSelectOber={onSelectOber} />
      )}
    </div>
  )
}

function DistributionView({
  data,
  totalPlanned,
  onSelectOber,
}: {
  data: { id: string; name: string; value: number }[]
  totalPlanned: number
  onSelectOber: (id: string) => void
}) {
  if (data.length === 0) {
    return <div className="flex items-center justify-center h-48 text-gray-500 text-sm">Noch kein Budget geplant.</div>
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="w-56 h-56 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="55%"
              outerRadius="90%"
              paddingAngle={2}
              onClick={(entry) => onSelectOber(entry.id)}
              style={{ cursor: 'pointer' }}
              isAnimationActive={false}
            >
              {data.map((entry, index) => (
                <Cell key={entry.id} fill={COLORS[index % COLORS.length]} stroke="#111827" strokeWidth={2} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [formatEur(value), name]}
              contentStyle={{
                backgroundColor: '#1f2937',
                border: '1px solid #374151',
                borderRadius: '0.75rem',
                color: '#f9fafb',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 flex-1 w-full">
        {data.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => onSelectOber(entry.id)}
            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-sm hover:bg-gray-800/50 transition-colors text-left"
          >
            <span className="flex items-center gap-2 text-gray-200 truncate">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
              {entry.name}
            </span>
            <span className="text-gray-400 text-xs shrink-0">
              {totalPlanned > 0 ? Math.round((entry.value / totalPlanned) * 100) : 0}%
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function PlanVsActualView({
  categories,
  maxPlanned,
  onSelectOber,
}: {
  categories: ChartOberCategory[]
  maxPlanned: number
  onSelectOber: (id: string) => void
}) {
  if (categories.length === 0) {
    return <div className="flex items-center justify-center h-48 text-gray-500 text-sm">Keine Kategorien.</div>
  }

  return (
    <div className="space-y-2.5">
      {categories.map((c) => {
        const ratio = c.effectivePlannedAmountEur > 0 ? c.spent / c.effectivePlannedAmountEur : c.spent > 0 ? 1 : 0
        const fillPct = Math.min(100, ratio * 100)
        // The rail itself scales to the category with the biggest plan; a
        // small floor keeps zero-budget rows visible instead of collapsing.
        const trackPct = Math.max(4, (c.effectivePlannedAmountEur / maxPlanned) * 100)
        const isHot = ratio >= 0.9

        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectOber(c.id)}
            className="w-full flex items-center gap-3 text-left hover:bg-gray-800/40 rounded-lg px-2 py-1.5 transition-colors"
          >
            <span className="w-28 sm:w-36 shrink-0 text-sm text-gray-200 truncate">{c.name}</span>
            <span className="flex-1 h-2.5 rounded-full bg-gray-900 overflow-hidden relative">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-gray-700 overflow-hidden"
                style={{ width: `${trackPct}%` }}
              >
                <span
                  className={`block h-full rounded-full ${isHot ? 'bg-red-500' : 'bg-amber-500'}`}
                  style={{ width: `${fillPct}%` }}
                />
              </span>
            </span>
            <span
              className="w-32 sm:w-40 shrink-0 text-right text-xs text-gray-400 font-mono"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {formatEur(c.spent)} / {formatEur(c.effectivePlannedAmountEur)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
