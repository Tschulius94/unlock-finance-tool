import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'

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
  // A category's own CategoryBudget row (its "Rahmenbudget") if one is set.
  ownPlannedAmountEur: number | null
  // Sum of its Unterkategorien's own planned amounts.
  childrenPlannedSum: number
  // What actually counts as "planned" for this Oberkategorie: the Rahmenbudget
  // if set, otherwise the sum of its Unterkategorien.
  effectivePlannedAmountEur: number
  spent: number
  children: BudgetUnterCategory[]
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const yearParam = searchParams.get('year')
  const year = yearParam ? parseInt(yearParam) : NaN
  if (!yearParam || Number.isNaN(year)) {
    return NextResponse.json({ error: 'Jahr (year) ist erforderlich' }, { status: 400 })
  }

  const obers = await prisma.category.findMany({
    where: { type: 'expense', isActive: true, parentId: null },
    include: {
      children: { where: { isActive: true }, orderBy: { name: 'asc' } },
    },
    orderBy: { name: 'asc' },
  })

  const allCategoryIds = obers.flatMap((o) => [o.id, ...o.children.map((c) => c.id)])

  const budgets = await prisma.categoryBudget.findMany({
    where: { year, categoryId: { in: allCategoryIds } },
  })
  const plannedByCategoryId = new Map(budgets.map((b) => [b.categoryId, Number(b.plannedAmountEur)]))

  // "Jahr" here is always the real calendar year of the actual cash-flow
  // date (purchaseDate) – not Expense.festivalYear, which is a free-form
  // label that can disagree with it (e.g. a December purchase already
  // tagged with next year's festivalYear). EÜR/tax reporting runs strictly
  // off the calendar date, so budget tracking has to match that basis.
  const rangeStart = new Date(`${year}-01-01`)
  const rangeEnd = new Date(`${year + 1}-01-01`)

  const [spentByCategory, spentByCategoryParent, totalSpentAgg] = await Promise.all([
    prisma.expense.groupBy({
      by: ['category'],
      where: { purchaseDate: { gte: rangeStart, lt: rangeEnd } },
      _sum: { amountEur: true },
    }),
    prisma.expense.groupBy({
      by: ['categoryParent'],
      where: { purchaseDate: { gte: rangeStart, lt: rangeEnd } },
      _sum: { amountEur: true },
    }),
    // The grand total, independent of whether a row's category/categoryParent
    // still resolves to a real Category – this is what unassignedSpent is
    // measured against below.
    prisma.expense.aggregate({
      where: { purchaseDate: { gte: rangeStart, lt: rangeEnd } },
      _sum: { amountEur: true },
    }),
  ])

  const spentByUnterName = new Map(spentByCategory.map((g) => [g.category, Number(g._sum.amountEur || 0)]))
  const spentByOberName = new Map(spentByCategoryParent.map((g) => [g.categoryParent, Number(g._sum.amountEur || 0)]))
  const totalSpent = Number(totalSpentAgg._sum.amountEur || 0)

  const categories: BudgetOberCategory[] = obers.map((ober) => {
    const children: BudgetUnterCategory[] = ober.children.map((unter) => ({
      id: unter.id,
      name: unter.name,
      parentId: ober.id,
      plannedAmountEur: plannedByCategoryId.get(unter.id) ?? null,
      spent: spentByUnterName.get(unter.name) || 0,
    }))
    const childrenPlannedSum = children.reduce((sum, c) => sum + (c.plannedAmountEur ?? 0), 0)
    const ownPlannedAmountEur = plannedByCategoryId.get(ober.id) ?? null
    return {
      id: ober.id,
      name: ober.name,
      parentId: null,
      ownPlannedAmountEur,
      childrenPlannedSum,
      effectivePlannedAmountEur: ownPlannedAmountEur ?? childrenPlannedSum,
      spent: spentByOberName.get(ober.name) || 0,
      children,
    }
  })

  const totalPlanned = categories.reduce((sum, c) => sum + c.effectivePlannedAmountEur, 0)
  const assignedSpent = categories.reduce((sum, c) => sum + c.spent, 0)
  // Spending whose categoryParent no longer matches any active Oberkategorie
  // (e.g. the category was deleted, or the entry is still categoryPending).
  const unassignedSpent = totalSpent - assignedSpent

  return NextResponse.json({ year, totalPlanned, totalSpent, unassignedSpent, categories })
}

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { categoryId, year, plannedAmountEur } = await request.json()

  if (!categoryId || typeof year !== 'number' || Number.isNaN(year)) {
    return NextResponse.json({ error: 'categoryId und year sind erforderlich' }, { status: 400 })
  }

  // A null amount clears the budget line again – for an Oberkategorie this
  // drops the Rahmenbudget back to "sum of its Unterkategorien".
  if (plannedAmountEur === null) {
    await prisma.categoryBudget.deleteMany({ where: { categoryId, year } })
    return NextResponse.json({ success: true, deleted: true })
  }

  const amount = Number(plannedAmountEur)
  if (Number.isNaN(amount) || amount < 0) {
    return NextResponse.json({ error: 'plannedAmountEur muss eine positive Zahl sein' }, { status: 400 })
  }

  try {
    const budget = await prisma.categoryBudget.upsert({
      where: { categoryId_year: { categoryId, year } },
      update: { plannedAmountEur: amount },
      create: { categoryId, year, plannedAmountEur: amount },
    })
    return NextResponse.json(budget)
  } catch {
    return NextResponse.json({ error: 'Kategorie nicht gefunden' }, { status: 400 })
  }
}
