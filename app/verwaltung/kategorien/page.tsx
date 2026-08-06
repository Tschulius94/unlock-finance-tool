'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import NavBar from '@/components/NavBar'
import Link from 'next/link'
import { formatEur } from '@/lib/format'
import { cardClass } from '@/lib/ui'

interface CategoryNode {
  id: string
  name: string
  type: string
  isActive: boolean
  entryCount: number
  plannedAmountEur: number | null
  children: CategoryNode[]
}

interface Proposal {
  id: string
  proposedName: string
  proposalScope: 'ober' | 'unter'
  parentCategoryName: string | null
  parentIsNew: boolean
  categoryType: 'expense' | 'income'
  proposedBy: string
  createdAt: string
  status: string
  /** Bookings already made on this proposed name (all categoryPending). */
  affectedEntries: number
}

// Declining leaves those bookings stranded on a category that will never
// exist – remember them so we can point the treasurer at the clean-up.
interface DeclineNotice {
  proposedName: string
  affectedEntries: number
  categoryType: 'expense' | 'income'
}

type CategoryType = 'expense' | 'income'

interface RecurringExpense {
  id: string
  description: string
  categoryParent: string
  category: string
  amountEur: string
  interval: 'monthly' | 'quarterly' | 'yearly'
  startDate: string
  endDate: string | null
  isActive: boolean
}

const INTERVAL_LABEL: Record<RecurringExpense['interval'], string> = {
  monthly: 'monatlich',
  quarterly: 'vierteljährlich',
  yearly: 'jährlich',
}

const COLLAPSE_STORAGE_KEY = 'unlock-finance:kategorien-collapsed-ober'

function loadCollapsedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = window.localStorage.getItem(COLLAPSE_STORAGE_KEY)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch {
    return new Set()
  }
}

function sortByName<T extends { name: string }>(items: T[]): T[] {
  return items.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

function sortTree(tree: CategoryNode[]): CategoryNode[] {
  return sortByName(tree).map((o) => ({ ...o, children: sortByName(o.children) }))
}

export default function KategorienPage() {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

  const [expenseTree, setExpenseTree] = useState<CategoryNode[]>([])
  const [incomeTree, setIncomeTree] = useState<CategoryNode[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([])
  const [loading, setLoading] = useState(true)
  const [declineNotice, setDeclineNotice] = useState<DeclineNotice | null>(null)
  const [search, setSearch] = useState('')
  const [collapsedOberIds, setCollapsedOberIds] = useState<Set<string>>(loadCollapsedIds)

  const treeUrl = useCallback(
    (type: CategoryType) => `${basePath}/api/categories?type=${type}&grouped=true&includeInactive=true&withStats=true`,
    [basePath]
  )

  const fetchAll = useCallback(async () => {
    const [expRes, incRes, propRes, recurringRes] = await Promise.all([
      fetch(treeUrl('expense')),
      fetch(treeUrl('income')),
      fetch(`${basePath}/api/category-proposals`),
      fetch(`${basePath}/api/recurring-expenses`),
    ])
    if (expRes.ok) setExpenseTree(await expRes.json())
    if (incRes.ok) setIncomeTree(await incRes.json())
    if (propRes.ok) setProposals(await propRes.json())
    if (recurringRes.ok) setRecurringExpenses(await recurringRes.json())
    setLoading(false)
  }, [basePath, treeUrl])

  useEffect(() => { fetchAll() }, [fetchAll])

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(Array.from(collapsedOberIds)))
    } catch {}
  }, [collapsedOberIds])

  // Only used after a proposal is accepted/declined – never toggles
  // `loading`, so the tree below doesn't flicker or reset scroll position.
  const refetchCategoriesAndProposals = useCallback(async () => {
    const [expRes, incRes, propRes] = await Promise.all([
      fetch(treeUrl('expense')),
      fetch(treeUrl('income')),
      fetch(`${basePath}/api/category-proposals`),
    ])
    if (expRes.ok) setExpenseTree(await expRes.json())
    if (incRes.ok) setIncomeTree(await incRes.json())
    if (propRes.ok) setProposals(await propRes.json())
  }, [basePath, treeUrl])

  function updateTree(type: CategoryType, updater: (tree: CategoryNode[]) => CategoryNode[]) {
    if (type === 'expense') setExpenseTree((prev) => sortTree(updater(prev)))
    else setIncomeTree((prev) => sortTree(updater(prev)))
  }

  function toggleOberCollapse(id: string) {
    setCollapsedOberIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function addOberkategorie(type: CategoryType, name: string) {
    const res = await fetch(`${basePath}/api/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, type }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Fehler beim Anlegen.')
    }
    const created = await res.json()
    const node: CategoryNode = {
      id: created.id, name: created.name, type: created.type, isActive: created.isActive,
      entryCount: 0, plannedAmountEur: null, children: [],
    }
    updateTree(type, (tree) => [...tree, node])
  }

  async function addUnterkategorie(type: CategoryType, oberId: string, name: string) {
    const res = await fetch(`${basePath}/api/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, type, parentId: oberId }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Fehler beim Anlegen.')
    }
    const created = await res.json()
    const node: CategoryNode = {
      id: created.id, name: created.name, type: created.type, isActive: created.isActive,
      entryCount: 0, plannedAmountEur: null, children: [],
    }
    updateTree(type, (tree) =>
      tree.map((o) => (o.id === oberId ? { ...o, children: [...o.children, node] } : o))
    )
  }

  async function renameCategory(type: CategoryType, id: string, name: string): Promise<boolean> {
    const res = await fetch(`${basePath}/api/categories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    if (!res.ok) return false
    const updated = await res.json()
    updateTree(type, (tree) =>
      tree.map((o) =>
        o.id === id
          ? { ...o, name: updated.name }
          : { ...o, children: o.children.map((c) => (c.id === id ? { ...c, name: updated.name } : c)) }
      )
    )
    return true
  }

  async function deleteCategory(type: CategoryType, node: CategoryNode, isOber: boolean) {
    const hasChildren = isOber && node.children.length > 0
    const message = hasChildren
      ? `„${node.name}“ und alle ihre Unterkategorien wirklich löschen?`
      : `„${node.name}“ wirklich löschen?`
    if (!confirm(message)) return

    // The API refuses with 409 as long as bookings still point at the name –
    // ask again, this time with the concrete numbers.
    let res = await fetch(`${basePath}/api/categories/${node.id}`, { method: 'DELETE' })

    if (res.status === 409) {
      const data = await res.json()
      if (!data.requiresConfirmation) return
      const confirmed = confirm(
        `„${data.categoryName}“ löschen?\n\n` +
          `${data.affectedExpenses} Ausgaben und ${data.affectedIncomes} Einnahmen verweisen auf diese Kategorie.\n` +
          'Die Buchungen bleiben erhalten, werden aber als „Kategorie offen“ markiert und müssen neu zugeordnet werden.\n' +
          'Auch ein hinterlegtes Budget für diese Kategorie geht verloren.'
      )
      if (!confirmed) return
      res = await fetch(`${basePath}/api/categories/${node.id}?force=true`, { method: 'DELETE' })
    }

    if (!res.ok) return

    updateTree(type, (tree) =>
      isOber
        ? tree.filter((o) => o.id !== node.id)
        : tree.map((o) => ({ ...o, children: o.children.filter((c) => c.id !== node.id) }))
    )
  }

  async function reactivateCategory(type: CategoryType, id: string) {
    const res = await fetch(`${basePath}/api/categories/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: true }),
    })
    if (!res.ok) return
    updateTree(type, (tree) =>
      tree.map((o) =>
        o.id === id
          ? { ...o, isActive: true }
          : { ...o, children: o.children.map((c) => (c.id === id ? { ...c, isActive: true } : c)) }
      )
    )
  }

  async function deactivateRecurring(id: string) {
    if (!confirm('Laufende Kosten wirklich deaktivieren? Zukünftige Ausgaben werden dann nicht mehr automatisch erzeugt.')) return
    const res = await fetch(`${basePath}/api/recurring-expenses/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: false }),
    })
    if (!res.ok) return
    setRecurringExpenses((prev) => prev.map((r) => (r.id === id ? { ...r, isActive: false } : r)))
  }

  async function handleProposal(proposal: Proposal, action: 'accept' | 'decline') {
    const res = await fetch(`${basePath}/api/category-proposals/${proposal.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })

    if (action === 'decline' && res.ok) {
      const data = await res.json()
      setDeclineNotice(
        data.affectedEntries > 0
          ? {
              proposedName: proposal.proposedName,
              affectedEntries: data.affectedEntries,
              categoryType: proposal.categoryType,
            }
          : null
      )
    } else {
      setDeclineNotice(null)
    }

    await refetchCategoriesAndProposals()
  }

  return (
    <div className="min-h-screen bg-gray-950">
      <NavBar role="treasurer" />
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        <div className="flex items-center gap-4">
          <Link href="/verwaltung" className="text-gray-500 hover:text-gray-300 transition-colors">← Zurück</Link>
          <h1 className="text-2xl font-bold text-white">Kategorien</h1>
        </div>

        {/* Recurring Expenses (laufende Kosten) */}
        {recurringExpenses.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold text-white mb-3">Laufende Kosten</h2>
            <div className={cardClass + ' overflow-hidden'}>
              {recurringExpenses.map((r, idx) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 flex-wrap ${idx < recurringExpenses.length - 1 ? 'border-b border-gray-800/50' : ''} ${!r.isActive ? 'opacity-50' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="text-sm text-gray-200 font-medium">{r.description}</div>
                    <div className="text-xs text-gray-500">
                      {r.categoryParent} → {r.category} · {formatEur(r.amountEur)} · {INTERVAL_LABEL[r.interval]} · ab {new Date(r.startDate).toLocaleDateString('de-DE')}
                      {r.endDate ? ` bis ${new Date(r.endDate).toLocaleDateString('de-DE')}` : ''}
                    </div>
                  </div>
                  {r.isActive ? (
                    <button
                      onClick={() => deactivateRecurring(r.id)}
                      className="text-xs px-3 py-1 rounded-lg bg-gray-700 hover:bg-red-900/40 text-gray-300 hover:text-red-400 transition-colors shrink-0"
                    >
                      Deaktivieren
                    </button>
                  ) : (
                    <span className="text-xs px-3 py-1 rounded-lg bg-gray-800 text-gray-500 shrink-0">Inaktiv</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Left-over bookings from a declined proposal */}
        {declineNotice && (
          <div className="bg-amber-900/20 border border-amber-700/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="text-sm text-amber-300 flex-1">
              „{declineNotice.proposedName}“ abgelehnt. {declineNotice.affectedEntries}{' '}
              {declineNotice.categoryType === 'expense' ? 'Ausgabe' : 'Einnahme'}
              {declineNotice.affectedEntries !== 1 ? 'n' : ''} warte
              {declineNotice.affectedEntries !== 1 ? 'n' : 't'} weiter auf eine gültige Kategorie
              und {declineNotice.affectedEntries !== 1 ? 'müssen' : 'muss'} neu zugeordnet werden.
            </p>
            <div className="flex gap-2 shrink-0">
              {declineNotice.categoryType === 'expense' && (
                <Link
                  href="/verwaltung?categoryPending=true"
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-gray-950 font-medium rounded-lg text-xs transition-colors"
                >
                  Buchungen zuordnen →
                </Link>
              )}
              <button
                onClick={() => setDeclineNotice(null)}
                className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg text-xs transition-colors"
              >
                Ausblenden
              </button>
            </div>
          </div>
        )}

        {/* Category Proposals */}
        {proposals.length > 0 && (
          <section className="bg-amber-900/20 border border-amber-700/50 rounded-2xl p-5">
            <h2 className="font-semibold text-amber-300 mb-4 flex items-center gap-2">
              <span>🔔</span>
              {proposals.length} Kategorie-Vorschlag{proposals.length !== 1 ? 'e' : ''} von Mitgliedern
            </h2>
            <div className="space-y-3">
              {proposals.map((p) => (
                <div key={p.id} className="bg-gray-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-white">{p.proposedName}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${p.categoryType === 'expense' ? 'bg-amber-900/40 text-amber-300' : 'bg-green-900/40 text-green-300'}`}>
                        {p.categoryType === 'expense' ? 'Ausgabe' : 'Einnahme'}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-300">
                        {p.proposalScope === 'ober' ? 'Oberkategorie' : 'Unterkategorie'}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      von {p.proposedBy} · {new Date(p.createdAt).toLocaleDateString('de-DE')}
                    </div>
                    {p.proposalScope === 'unter' && (
                      <div className="text-xs text-gray-500 mt-0.5">
                        {p.parentIsNew ? (
                          <>
                            Neue Oberkategorie: {p.parentCategoryName || '–'}
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700">
                              neu
                            </span>
                          </>
                        ) : (
                          <>Unter Oberkategorie: {p.parentCategoryName || '–'}</>
                        )}
                      </div>
                    )}
                    {p.affectedEntries > 0 && (
                      <div className="text-xs text-amber-400/80 mt-0.5">
                        {p.affectedEntries} {p.categoryType === 'expense' ? 'Ausgabe' : 'Einnahme'}
                        {p.affectedEntries !== 1 ? 'n' : ''} bereits auf diesen Namen gebucht
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => handleProposal(p, 'accept')}
                      className="px-3 py-1.5 bg-green-700/50 hover:bg-green-600/60 text-green-300 rounded-lg text-xs transition-colors"
                    >
                      ✓ Akzeptieren
                    </button>
                    <button
                      onClick={() => handleProposal(p, 'decline')}
                      className="px-3 py-1.5 bg-red-900/40 hover:bg-red-800/50 text-red-400 rounded-lg text-xs transition-colors"
                    >
                      ✗ Ablehnen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Search */}
        <div className="sticky top-14 z-[5] py-2 bg-gray-950/95 backdrop-blur">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Kategorie suchen …"
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-gray-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Expense Categories */}
        <CategoryTreeSection
          title="Ausgaben-Kategorien"
          tree={expenseTree}
          loading={loading}
          search={search}
          collapsedOberIds={collapsedOberIds}
          onToggleOber={toggleOberCollapse}
          onRename={(id, name) => renameCategory('expense', id, name)}
          onDelete={(node, isOber) => deleteCategory('expense', node, isOber)}
          onReactivate={(id) => reactivateCategory('expense', id)}
          onAddOber={(name) => addOberkategorie('expense', name)}
          onAddUnter={(oberId, name) => addUnterkategorie('expense', oberId, name)}
        />

        {/* Income Categories */}
        <CategoryTreeSection
          title="Einnahmen-Kategorien"
          tree={incomeTree}
          loading={loading}
          search={search}
          collapsedOberIds={collapsedOberIds}
          onToggleOber={toggleOberCollapse}
          onRename={(id, name) => renameCategory('income', id, name)}
          onDelete={(node, isOber) => deleteCategory('income', node, isOber)}
          onReactivate={(id) => reactivateCategory('income', id)}
          onAddOber={(name) => addOberkategorie('income', name)}
          onAddUnter={(oberId, name) => addUnterkategorie('income', oberId, name)}
        />
      </div>
    </div>
  )
}

function oberMatchesSearch(ober: CategoryNode, q: string): boolean {
  if (!q) return true
  if (ober.name.toLowerCase().includes(q)) return true
  return ober.children.some((c) => c.isActive && c.name.toLowerCase().includes(q))
}

interface DeactivatedItem {
  id: string
  name: string
  isOber: boolean
  parentName: string | null
  node: CategoryNode
}

function CategoryTreeSection({
  title,
  tree,
  loading,
  search,
  collapsedOberIds,
  onToggleOber,
  onRename,
  onDelete,
  onReactivate,
  onAddOber,
  onAddUnter,
}: {
  title: string
  tree: CategoryNode[]
  loading: boolean
  search: string
  collapsedOberIds: Set<string>
  onToggleOber: (id: string) => void
  onRename: (id: string, name: string) => Promise<boolean>
  onDelete: (node: CategoryNode, isOber: boolean) => void
  onReactivate: (id: string) => void
  onAddOber: (name: string) => Promise<void>
  onAddUnter: (oberId: string, name: string) => Promise<void>
}) {
  const [deactivatedOpen, setDeactivatedOpen] = useState(false)

  const q = search.trim().toLowerCase()
  const activeObers = tree.filter((o) => o.isActive)
  const visibleObers = activeObers.filter((o) => oberMatchesSearch(o, q))

  const deactivatedItems: DeactivatedItem[] = tree.flatMap((o) => {
    const items: DeactivatedItem[] = []
    if (!o.isActive) items.push({ id: o.id, name: o.name, isOber: true, parentName: null, node: o })
    for (const c of o.children) {
      if (!c.isActive) items.push({ id: c.id, name: c.name, isOber: false, parentName: o.name, node: c })
    }
    return items
  })

  return (
    <section>
      <h2 className="text-lg font-semibold text-white mb-3">{title}</h2>
      {loading ? (
        <div className={cardClass + ' p-6 text-center text-gray-500 animate-pulse'}>Lade …</div>
      ) : tree.length === 0 ? (
        <div className={cardClass + ' p-6 text-center text-gray-500'}>Keine Kategorien.</div>
      ) : (
        <div className="space-y-3">
          {visibleObers.length === 0 && q && (
            <div className={cardClass + ' p-4 text-center text-gray-500 text-sm'}>Keine Treffer.</div>
          )}

          {visibleObers.map((ober) => (
            <OberCard
              key={ober.id}
              ober={ober}
              search={q}
              collapsed={collapsedOberIds.has(ober.id)}
              onToggleCollapse={() => onToggleOber(ober.id)}
              onRename={onRename}
              onDelete={onDelete}
              onAddUnter={(name) => onAddUnter(ober.id, name)}
            />
          ))}

          <AddOberCard onAdd={onAddOber} />

          {deactivatedItems.length > 0 && (
            <DeactivatedSection
              items={deactivatedItems}
              open={deactivatedOpen}
              onToggle={() => setDeactivatedOpen((v) => !v)}
              onReactivate={onReactivate}
              onDelete={onDelete}
            />
          )}
        </div>
      )}
    </section>
  )
}

function StatsLabel({ entryCount, plannedAmountEur }: { entryCount: number; plannedAmountEur: number | null }) {
  return (
    <span className="text-xs text-gray-500 shrink-0 whitespace-nowrap">
      {entryCount} Buchung{entryCount !== 1 ? 'en' : ''}
      {plannedAmountEur !== null && <> · {formatEur(plannedAmountEur)} geplant</>}
    </span>
  )
}

function CategoryNameEditor({
  id,
  name,
  bold,
  onRename,
}: {
  id: string
  name: string
  bold?: boolean
  onRename: (id: string, name: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)

  useEffect(() => {
    if (!editing) setValue(name)
  }, [name, editing])

  async function save() {
    const trimmed = value.trim()
    setEditing(false)
    if (trimmed && trimmed !== name) {
      const ok = await onRename(id, trimmed)
      if (!ok) setValue(name)
    } else {
      setValue(name)
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); save() }
          if (e.key === 'Escape') { setValue(name); setEditing(false) }
        }}
        className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-white text-sm flex-1 min-w-0 focus:outline-none focus:border-amber-500"
      />
    )
  }

  return (
    <span
      onClick={() => setEditing(true)}
      className={`inline-flex items-center gap-1.5 cursor-text min-w-0 ${bold ? 'font-semibold text-white' : 'text-gray-300'}`}
      title="Klicken zum Umbenennen"
    >
      <span className="truncate">{name}</span>
      <span className="text-[11px] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">✏️</span>
    </span>
  )
}

const deleteButtonClass =
  'text-xs px-3 py-1 rounded-lg bg-gray-700 hover:bg-red-900/40 text-gray-300 hover:text-red-400 transition-colors shrink-0 ' +
  'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100'

function OberCard({
  ober,
  search,
  collapsed,
  onToggleCollapse,
  onRename,
  onDelete,
  onAddUnter,
}: {
  ober: CategoryNode
  search: string
  collapsed: boolean
  onToggleCollapse: () => void
  onRename: (id: string, name: string) => Promise<boolean>
  onDelete: (node: CategoryNode, isOber: boolean) => void
  onAddUnter: (name: string) => Promise<void>
}) {
  const activeChildren = ober.children.filter((c) => c.isActive)
  const oberMatches = !search || ober.name.toLowerCase().includes(search)
  const displayedChildren = activeChildren.filter((c) => oberMatches || c.name.toLowerCase().includes(search))

  return (
    <div className={cardClass + ' overflow-hidden'}>
      <div className="group flex items-center justify-between gap-2 px-4 py-3">
        <button type="button" onClick={onToggleCollapse} className="text-gray-500 hover:text-gray-300 shrink-0">
          <span className="text-xs w-3 inline-block">{collapsed ? '▸' : '▾'}</span>
        </button>
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <CategoryNameEditor id={ober.id} name={ober.name} bold onRename={onRename} />
          <span className="text-gray-500 text-xs font-normal shrink-0">({activeChildren.length})</span>
        </div>
        <StatsLabel entryCount={ober.entryCount} plannedAmountEur={ober.plannedAmountEur} />
        <button type="button" onClick={() => onDelete(ober, true)} className={deleteButtonClass}>
          Löschen
        </button>
      </div>

      {!collapsed && (
        <>
          {displayedChildren.map((unter) => (
            <div key={unter.id} className="border-t border-gray-800/50 pl-6">
              <UnterRow category={unter} onRename={onRename} onDelete={() => onDelete(unter, false)} />
            </div>
          ))}
          <div className="pl-6">
            <AddUnterRow onAdd={onAddUnter} />
          </div>
        </>
      )}
    </div>
  )
}

function UnterRow({
  category,
  onRename,
  onDelete,
}: {
  category: CategoryNode
  onRename: (id: string, name: string) => Promise<boolean>
  onDelete: () => void
}) {
  return (
    <div className="group flex items-center justify-between gap-2 px-4 py-2.5">
      <div className="flex-1 min-w-0">
        <CategoryNameEditor id={category.id} name={category.name} onRename={onRename} />
      </div>
      <StatsLabel entryCount={category.entryCount} plannedAmountEur={category.plannedAmountEur} />
      <button type="button" onClick={onDelete} className={deleteButtonClass}>
        Löschen
      </button>
    </div>
  )
}

/**
 * Shared by AddUnterRow/AddOberCard: a subtle, permanently visible "+ …"
 * trigger that turns into an autofocused input. Enter saves and re-opens the
 * field, cleared, for the next entry; Escape or blur-while-empty closes it.
 */
function InlineAddField({
  label,
  placeholder,
  onAdd,
  triggerClassName,
  fieldClassName,
}: {
  label: string
  placeholder: string
  onAdd: (name: string) => Promise<void>
  triggerClassName: string
  fieldClassName: string
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  async function commit() {
    const trimmed = value.trim()
    if (!trimmed) {
      setEditing(false)
      return
    }
    try {
      await onAdd(trimmed)
      setValue('')
      setError('')
      inputRef.current?.focus()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Anlegen.')
    }
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className={triggerClassName}>
        {label}
      </button>
    )
  }

  return (
    <div className={fieldClassName}>
      <input
        ref={inputRef}
        autoFocus
        value={value}
        onChange={(e) => { setValue(e.target.value); if (error) setError('') }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit() }
          if (e.key === 'Escape') { setValue(''); setError(''); setEditing(false) }
        }}
        onBlur={() => { if (!value.trim()) setEditing(false) }}
        placeholder={placeholder}
        className="w-full bg-transparent text-white text-sm focus:outline-none placeholder-gray-600"
      />
      {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
    </div>
  )
}

function AddUnterRow({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  return (
    <InlineAddField
      label="+ Unterkategorie"
      placeholder="Name der Unterkategorie …"
      onAdd={onAdd}
      triggerClassName="w-full text-left px-4 py-2.5 border-t border-dashed border-gray-800 text-gray-500 hover:text-gray-300 text-sm transition-colors"
      fieldClassName="border-t border-dashed border-gray-800 px-4 py-2"
    />
  )
}

function AddOberCard({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  return (
    <InlineAddField
      label="+ Oberkategorie"
      placeholder="Name der Oberkategorie …"
      onAdd={onAdd}
      triggerClassName="w-full text-left px-4 py-3 rounded-2xl border border-dashed border-gray-800 text-gray-500 hover:text-gray-300 hover:border-gray-700 text-sm transition-colors"
      fieldClassName="rounded-2xl border border-dashed border-gray-700 px-4 py-3"
    />
  )
}

function DeactivatedSection({
  items,
  open,
  onToggle,
  onReactivate,
  onDelete,
}: {
  items: DeactivatedItem[]
  open: boolean
  onToggle: () => void
  onReactivate: (id: string) => void
  onDelete: (node: CategoryNode, isOber: boolean) => void
}) {
  return (
    <div className={cardClass + ' overflow-hidden'}>
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-4 py-3 text-left text-sm text-gray-500 hover:text-gray-300 transition-colors"
      >
        <span className="text-xs w-3 inline-block">{open ? '▾' : '▸'}</span>
        Deaktiviert ({items.length})
      </button>
      {open && (
        <div>
          {items.map((item) => (
            <div
              key={item.id}
              className="group flex items-center justify-between gap-2 px-4 py-2.5 border-t border-gray-800/50 opacity-60"
            >
              <div className="min-w-0">
                <span className="text-sm text-gray-300">{item.name}</span>
                <span className="text-xs text-gray-600 ml-2">
                  {item.isOber ? 'Oberkategorie' : `Unterkategorie von „${item.parentName}“`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onReactivate(item.id)}
                  className="text-xs px-3 py-1 rounded-lg bg-green-900/30 hover:bg-green-700/40 text-green-400 transition-colors"
                >
                  Aktivieren
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.node, item.isOber)}
                  className={deleteButtonClass}
                >
                  Löschen
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
