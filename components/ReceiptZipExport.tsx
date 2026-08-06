'use client'

import { useState, useEffect, useCallback } from 'react'
import { cardClass } from '@/lib/ui'

type ExportType = 'all' | 'expenses' | 'income'

interface CountPreview {
  entryCount: number
  fileCount: number
  missingCount: number
  estimatedBytes: number
}

const selectClass =
  'bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500'

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return '<1 MB'
  return `${Math.round(mb)} MB`
}

export default function ReceiptZipExport() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

  const [years, setYears] = useState<number[]>([])
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [type, setType] = useState<ExportType>('all')
  const [freeRange, setFreeRange] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [preview, setPreview] = useState<CountPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`${basePath}/api/category-budgets/years`)
      .then((r) => r.json())
      .then(setYears)
      .catch(() => {})
  }, [basePath])

  // Always keep the currently selected year selectable, even before the
  // years list has loaded or if it holds no bookings yet.
  const yearOptions = years.includes(year) ? years : [...years, year].sort((a, b) => b - a)

  const rangeIncomplete = freeRange && (!from || !to)

  const buildParams = useCallback(() => {
    const params = new URLSearchParams()
    params.set('type', type)
    if (freeRange) {
      params.set('from', from)
      params.set('to', to)
    } else {
      params.set('year', String(year))
    }
    return params
  }, [type, freeRange, from, to, year])

  useEffect(() => {
    if (rangeIncomplete) {
      setPreview(null)
      setPreviewLoading(false)
      return
    }

    let cancelled = false
    setPreviewLoading(true)
    const params = buildParams()
    params.set('count', 'true')

    fetch(`${basePath}/verwaltung/export/receipts?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setPreview(data)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [basePath, buildParams, rangeIncomplete])

  async function handleDownload() {
    setDownloading(true)
    setError('')
    try {
      const res = await fetch(`${basePath}/verwaltung/export/receipts?${buildParams().toString()}`)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'Fehler beim Erstellen des ZIP-Archivs.')
        return
      }

      const blob = await res.blob()
      const disposition = res.headers.get('Content-Disposition') || ''
      const fileName = disposition.match(/filename="([^"]+)"/)?.[1] || 'belege.zip'

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setError('Fehler beim Erstellen des ZIP-Archivs.')
    } finally {
      setDownloading(false)
    }
  }

  const noReceipts = !rangeIncomplete && !previewLoading && preview !== null && preview.fileCount === 0
  const canDownload = !rangeIncomplete && !downloading && !noReceipts

  return (
    <div className={cardClass + ' p-4 space-y-3'}>
      <h3 className="font-medium text-white text-sm">Belege als ZIP exportieren</h3>

      <div className="flex flex-wrap items-center gap-3">
        {!freeRange && (
          <label className="flex items-center gap-2 text-xs text-gray-400">
            Jahr
            <select value={year} onChange={(e) => setYear(parseInt(e.target.value))} className={selectClass}>
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
        )}

        <label className="flex items-center gap-2 text-xs text-gray-400">
          Typ
          <select value={type} onChange={(e) => setType(e.target.value as ExportType)} className={selectClass}>
            <option value="all">Alles</option>
            <option value="expenses">Nur Ausgaben</option>
            <option value="income">Nur Einnahmen</option>
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs text-gray-400">
          <input
            type="checkbox"
            checked={freeRange}
            onChange={(e) => setFreeRange(e.target.checked)}
            className="accent-amber-500"
          />
          Freier Zeitraum
        </label>
      </div>

      {freeRange && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-gray-400">
            von
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={selectClass} />
          </label>
          <label className="flex items-center gap-2 text-xs text-gray-400">
            bis
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass} />
          </label>
        </div>
      )}

      <div className="text-xs text-gray-500">
        {rangeIncomplete
          ? 'Bitte Start- und Enddatum wählen.'
          : previewLoading
            ? 'Lade …'
            : preview
              ? `${preview.fileCount} Belege · ca. ${formatMb(preview.estimatedBytes)} · ${preview.missingCount} Buchung${preview.missingCount !== 1 ? 'en' : ''} ohne Beleg`
              : 'Vorschau nicht verfügbar.'}
      </div>

      {error && <p className="text-red-400 text-xs">{error}</p>}

      <button
        type="button"
        onClick={handleDownload}
        disabled={!canDownload}
        className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed text-gray-200 rounded-xl text-sm transition-colors"
      >
        {downloading ? 'Wird gepackt …' : noReceipts ? 'Keine Belege im Zeitraum' : 'Belege als ZIP ↓'}
      </button>
    </div>
  )
}
