import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'

/**
 * Every calendar year the budget selector should offer: years that already
 * have a CategoryBudget row, years that have at least one Expense (by
 * purchaseDate – the same calendar-year basis the budget GET route uses),
 * plus the current and next year so a fresh year is always plannable ahead
 * of time.
 */
export async function GET() {
  const session = await getSession()
  if (!session.isLoggedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [budgetYears, expenseYears] = await Promise.all([
    prisma.categoryBudget.findMany({ distinct: ['year'], select: { year: true } }),
    prisma.$queryRaw<{ year: number }[]>`
      SELECT DISTINCT EXTRACT(YEAR FROM "purchaseDate")::int AS year FROM "Expense"
    `,
  ])

  const currentYear = new Date().getFullYear()

  const years = new Set<number>([
    ...budgetYears.map((b) => b.year),
    ...expenseYears.map((e) => Number(e.year)),
    currentYear,
    currentYear + 1,
  ])

  return NextResponse.json(Array.from(years).sort((a, b) => b - a))
}
