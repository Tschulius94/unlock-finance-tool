import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'

interface CategoryStatsInput {
  id: string
  name: string
  type: string
  parentId: string | null
}

interface CategoryStats {
  entryCountByCategoryId: Map<string, number>
  plannedByCategoryId: Map<string, number>
}

// Names are unique per (name, type) – but NOT unique across the two types,
// so an expense category and an income category may share a name and must
// not be merged into the same count bucket.
function statsKey(type: string, name: string) {
  return `${type}:${name}`
}

/**
 * Per category: how many bookings reference it (an Unterkategorie counts
 * Expense/Income rows whose `category` matches its name; an Oberkategorie
 * counts rows whose `categoryParent` matches, i.e. everything booked under
 * any of its Unterkategorien), and its own CategoryBudget for the current
 * calendar year, if one is set.
 */
async function loadStats(categories: CategoryStatsInput[]): Promise<CategoryStats> {
  const entryCountByCategoryId = new Map<string, number>()
  const plannedByCategoryId = new Map<string, number>()
  if (categories.length === 0) return { entryCountByCategoryId, plannedByCategoryId }

  const expenseNames = categories.filter((c) => c.type === 'expense').map((c) => c.name)
  const incomeNames = categories.filter((c) => c.type === 'income').map((c) => c.name)
  const currentYear = new Date().getFullYear()

  const [expUnter, expOber, incUnter, incOber, budgets] = await Promise.all([
    expenseNames.length
      ? prisma.expense.groupBy({ by: ['category'], where: { category: { in: expenseNames } }, _count: { _all: true } })
      : Promise.resolve([]),
    expenseNames.length
      ? prisma.expense.groupBy({ by: ['categoryParent'], where: { categoryParent: { in: expenseNames } }, _count: { _all: true } })
      : Promise.resolve([]),
    incomeNames.length
      ? prisma.income.groupBy({ by: ['category'], where: { category: { in: incomeNames } }, _count: { _all: true } })
      : Promise.resolve([]),
    incomeNames.length
      ? prisma.income.groupBy({ by: ['categoryParent'], where: { categoryParent: { in: incomeNames } }, _count: { _all: true } })
      : Promise.resolve([]),
    prisma.categoryBudget.findMany({
      where: { year: currentYear, categoryId: { in: categories.map((c) => c.id) } },
    }),
  ])

  const unterCountByKey = new Map<string, number>()
  for (const row of expUnter) unterCountByKey.set(statsKey('expense', row.category), row._count._all)
  for (const row of incUnter) unterCountByKey.set(statsKey('income', row.category), row._count._all)

  const oberCountByKey = new Map<string, number>()
  for (const row of expOber) oberCountByKey.set(statsKey('expense', row.categoryParent), row._count._all)
  for (const row of incOber) oberCountByKey.set(statsKey('income', row.categoryParent), row._count._all)

  for (const c of categories) {
    const map = c.parentId === null ? oberCountByKey : unterCountByKey
    entryCountByCategoryId.set(c.id, map.get(statsKey(c.type, c.name)) ?? 0)
  }

  for (const b of budgets) plannedByCategoryId.set(b.categoryId, Number(b.plannedAmountEur))

  return { entryCountByCategoryId, plannedByCategoryId }
}

function withStatsFields<T extends CategoryStatsInput>(category: T, stats: CategoryStats) {
  return {
    ...category,
    entryCount: stats.entryCountByCategoryId.get(category.id) ?? 0,
    plannedAmountEur: stats.plannedByCategoryId.get(category.id) ?? null,
  }
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const includeInactive = searchParams.get('includeInactive') === 'true'
  const grouped = searchParams.get('grouped') === 'true'
  const withStats = searchParams.get('withStats') === 'true'

  const where: Record<string, unknown> = {}
  if (!includeInactive) where.isActive = true
  if (type) where.type = type

  if (grouped) {
    const obers = await prisma.category.findMany({
      where: { ...where, parentId: null },
      include: {
        children: {
          where: includeInactive ? {} : { isActive: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    })

    if (!withStats) return NextResponse.json(obers)

    const stats = await loadStats(obers.flatMap((o) => [o, ...o.children]))
    return NextResponse.json(
      obers.map((o) => ({
        ...withStatsFields(o, stats),
        children: o.children.map((c) => withStatsFields(c, stats)),
      }))
    )
  }

  const categories = await prisma.category.findMany({
    where,
    orderBy: [{ name: 'asc' }],
  })

  if (!withStats) return NextResponse.json(categories)

  const stats = await loadStats(categories)
  return NextResponse.json(categories.map((c) => withStatsFields(c, stats)))
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { name, type, parentId } = await request.json()
  if (!name?.trim() || !type) {
    return NextResponse.json({ error: 'Name und Typ sind erforderlich' }, { status: 400 })
  }

  if (parentId) {
    const parent = await prisma.category.findUnique({ where: { id: parentId } })
    if (!parent || parent.type !== type || parent.parentId) {
      return NextResponse.json({ error: 'Ungültige Oberkategorie' }, { status: 400 })
    }
  }

  // The (name, type) unique key spans the whole table, so a name taken by an
  // Unter-category elsewhere blocks it everywhere. Say exactly where it is
  // instead of a bare "already exists".
  const existing = await prisma.category.findUnique({
    where: { name_type: { name: name.trim(), type } },
    include: { parent: true },
  })

  if (existing) {
    const where = existing.parent
      ? `als Unterkategorie von „${existing.parent.name}“`
      : 'als Oberkategorie'
    const error = existing.isActive
      ? `„${existing.name}“ existiert bereits ${where}.`
      : `„${existing.name}“ existiert bereits als deaktivierte ${
          existing.parent ? `Unterkategorie von „${existing.parent.name}“` : 'Oberkategorie'
        }. Du kannst sie reaktivieren oder endgültig löschen.`

    return NextResponse.json(
      {
        error,
        existingId: existing.id,
        existingIsActive: existing.isActive,
        existingParentName: existing.parent?.name ?? null,
      },
      { status: 409 }
    )
  }

  try {
    const category = await prisma.category.create({
      data: { name: name.trim(), type, parentId: parentId || null },
    })
    return NextResponse.json(category, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Kategorie existiert bereits' }, { status: 409 })
  }
}
