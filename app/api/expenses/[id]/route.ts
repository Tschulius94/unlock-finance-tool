import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const expense = await prisma.expense.findUnique({ where: { id: params.id } })
  if (!expense) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

  return NextResponse.json(expense)
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const { markReimbursed, markPaid, reset, ...updateFields } = body

  const current = await prisma.expense.findUnique({ where: { id: params.id } })
  if (!current) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

  const data: Record<string, unknown> = {}

  if (updateFields.itemDescription !== undefined) data.itemDescription = updateFields.itemDescription

  // An empty category would strip the entry of its booking info – ignore it.
  if (updateFields.category) {
    data.category = updateFields.category
    // Keep categoryParent in sync with the selected Unter-category; the
    // hierarchy wins over whatever parent the client happened to send along.
    const category = await prisma.category.findUnique({
      where: { name_type: { name: updateFields.category, type: 'expense' } },
      include: { parent: true },
    })
    if (category?.parent) data.categoryParent = category.parent.name
    else if (updateFields.categoryParent) data.categoryParent = updateFields.categoryParent
  } else if (updateFields.categoryParent) {
    data.categoryParent = updateFields.categoryParent
  }

  // Re-assigning the category by hand is exactly what resolves a pending one.
  // Only an actual change counts – the edit form always sends both fields.
  const categoryChanged =
    (data.category !== undefined && data.category !== current.category) ||
    (data.categoryParent !== undefined && data.categoryParent !== current.categoryParent)
  if (categoryChanged) data.categoryPending = false

  if (updateFields.purchasedBy !== undefined) data.purchasedBy = updateFields.purchasedBy
  if (updateFields.amountEur !== undefined) data.amountEur = parseFloat(updateFields.amountEur)
  if (updateFields.reimbursementNeeded !== undefined) data.reimbursementNeeded = updateFields.reimbursementNeeded
  if (updateFields.iban !== undefined) data.iban = updateFields.iban || null
  if (updateFields.comment !== undefined) data.comment = updateFields.comment || null
  if (updateFields.treasurerNote !== undefined) data.treasurerNote = updateFields.treasurerNote || null
  if (updateFields.purchaseDate !== undefined) data.purchaseDate = new Date(updateFields.purchaseDate)

  if (markReimbursed === true) {
    data.status = 'reimbursed'
    data.reimbursedAt = new Date()
  } else if (markPaid === true) {
    data.status = 'paid'
    data.reimbursedAt = new Date()
  } else if (reset === true || updateFields.status === 'pending') {
    // Back to whatever is still open for this payment mode.
    data.status = current.paymentMode === 'reimbursement' ? 'pending' : 'open_payment'
    data.reimbursedAt = null
  }

  const expense = await prisma.expense.update({
    where: { id: params.id },
    data,
  })

  return NextResponse.json(expense)
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  await prisma.expense.delete({ where: { id: params.id } })
  return NextResponse.json({ success: true })
}
