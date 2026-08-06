import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { buildExpenseCsv, buildIncomeCsv } from '@/lib/csvExport'
import { resolveCalendarRange } from '@/lib/dateRange'

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type') || 'expenses'
  // Calendar (purchase-/incomeDate) is the tax-relevant basis and now the
  // default; "festival" keeps the old behaviour of grouping by
  // Expense/Income.festivalYear, a free-form label that can disagree with
  // the actual cash-flow date.
  const basis = searchParams.get('basis') === 'festival' ? 'festival' : 'calendar'

  if (type === 'expenses') {
    let label: string
    let expenses
    if (basis === 'festival') {
      const festivalYear = parseInt(process.env.FESTIVAL_YEAR || '2025')
      label = String(festivalYear)
      expenses = await prisma.expense.findMany({
        where: { festivalYear },
        orderBy: [{ category: 'asc' }, { purchaseDate: 'asc' }],
      })
    } else {
      const range = resolveCalendarRange(searchParams)
      label = range.label
      expenses = await prisma.expense.findMany({
        where: { purchaseDate: { gte: range.start, lt: range.end } },
        orderBy: [{ category: 'asc' }, { purchaseDate: 'asc' }],
      })
    }

    return new NextResponse(buildExpenseCsv(expenses), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ausgaben-${label}.csv"`,
      },
    })
  }

  if (type === 'income') {
    let label: string
    let incomes
    if (basis === 'festival') {
      const festivalYear = parseInt(process.env.FESTIVAL_YEAR || '2025')
      label = String(festivalYear)
      incomes = await prisma.income.findMany({
        where: { festivalYear },
        orderBy: [{ category: 'asc' }, { incomeDate: 'asc' }],
      })
    } else {
      const range = resolveCalendarRange(searchParams)
      label = range.label
      incomes = await prisma.income.findMany({
        where: { incomeDate: { gte: range.start, lt: range.end } },
        orderBy: [{ category: 'asc' }, { incomeDate: 'asc' }],
      })
    }

    return new NextResponse(buildIncomeCsv(incomes), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="einnahmen-${label}.csv"`,
      },
    })
  }

  return NextResponse.json({ error: 'Ungültiger Typ. Verwende ?type=expenses oder ?type=income' }, { status: 400 })
}
