import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const data: Record<string, unknown> = {}
  if (body.name !== undefined) data.name = body.name.trim()
  if (body.isActive !== undefined) data.isActive = body.isActive

  try {
    const category = await prisma.category.update({
      where: { id: params.id },
      data,
    })
    return NextResponse.json(category)
  } catch {
    return NextResponse.json({ error: 'Kategorie existiert bereits oder ungültig' }, { status: 409 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const category = await prisma.category.findUnique({
    where: { id: params.id },
    include: { children: true },
  })
  if (!category) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

  // Entries store category names as text, so "affected" means: the name would
  // no longer resolve to a real category. Deleting an Ober-category takes its
  // Unter-categories with it (onDelete: Cascade), so those count too.
  const isOber = category.parentId === null
  const oberNames = isOber ? [category.name] : []
  const unterNames = isOber ? category.children.map((c) => c.name) : [category.name]

  const nameFilter = {
    OR: [
      ...(oberNames.length ? [{ categoryParent: { in: oberNames } }] : []),
      ...(unterNames.length ? [{ category: { in: unterNames } }] : []),
    ],
  }

  const [affectedExpenses, affectedIncomes] = await Promise.all([
    prisma.expense.count({ where: nameFilter }),
    prisma.income.count({ where: nameFilter }),
  ])

  const force = new URL(request.url).searchParams.get('force') === 'true'
  const affectedTotal = affectedExpenses + affectedIncomes

  if (!force && affectedTotal > 0) {
    return NextResponse.json(
      {
        requiresConfirmation: true,
        affectedExpenses,
        affectedIncomes,
        childCount: category.children.length,
        categoryName: category.name,
      },
      { status: 409 }
    )
  }

  // Hard delete – a soft-deleted row would keep occupying the (name, type)
  // unique key and silently block re-creating the name somewhere else.
  // CategoryBudget rows for this category disappear via Cascade; that is
  // intended, a deleted category has no budget.
  await prisma.$transaction([
    prisma.expense.updateMany({ where: nameFilter, data: { categoryPending: true } }),
    prisma.income.updateMany({ where: nameFilter, data: { categoryPending: true } }),
    prisma.category.delete({ where: { id: params.id } }),
  ])

  return NextResponse.json({
    success: true,
    deleted: 1 + category.children.length,
    flagged: affectedTotal,
  })
}
