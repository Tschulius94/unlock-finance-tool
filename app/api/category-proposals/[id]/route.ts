import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { pendingEntriesFilter } from '@/lib/categoryProposals'

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { action } = await request.json()

  if (action === 'accept') {
    const proposal = await prisma.categoryProposal.findUnique({ where: { id: params.id } })
    if (!proposal) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

    // Resolve the member's chosen Oberkategorie by name (only relevant for
    // "unter"-scoped proposals). When the proposal also introduced a brand-new
    // Oberkategorie, create that first so the Unterkategorie can hang off it.
    let parentId: string | null = null
    if (proposal.proposalScope === 'unter' && proposal.parentCategoryName) {
      let parent = await prisma.category.findUnique({
        where: { name_type: { name: proposal.parentCategoryName, type: proposal.categoryType } },
      })
      if (!parent && proposal.parentIsNew) {
        parent = await prisma.category.create({
          data: { name: proposal.parentCategoryName, type: proposal.categoryType, parentId: null },
        })
      }
      if (parent && !parent.parentId) parentId = parent.id
    }

    try {
      await prisma.category.create({
        data: { name: proposal.proposedName, type: proposal.categoryType, parentId },
      })
    } catch {
      // Category already exists – still mark as reviewed
    }

    // Entries that were booked on the proposed names now have a real category.
    const categoryFilter = pendingEntriesFilter(proposal)
    if (proposal.categoryType === 'expense') {
      await prisma.expense.updateMany({ where: categoryFilter, data: { categoryPending: false } })
    } else {
      await prisma.income.updateMany({ where: categoryFilter, data: { categoryPending: false } })
    }

    await prisma.categoryProposal.update({
      where: { id: params.id },
      data: { status: 'reviewed' },
    })
    return NextResponse.json({ success: true, action: 'accepted' })
  }

  if (action === 'decline') {
    const proposal = await prisma.categoryProposal.findUnique({ where: { id: params.id } })
    if (!proposal) return NextResponse.json({ error: 'Nicht gefunden' }, { status: 404 })

    // Declining does not fix the entries that were already booked on these
    // names – they stay categoryPending and have to be re-assigned by hand.
    // Report how many, so the UI can link straight to them.
    const filter = pendingEntriesFilter(proposal)
    const affectedEntries =
      proposal.categoryType === 'expense'
        ? await prisma.expense.count({ where: filter })
        : await prisma.income.count({ where: filter })

    await prisma.categoryProposal.update({
      where: { id: params.id },
      data: { status: 'reviewed' },
    })
    return NextResponse.json({
      success: true,
      action: 'declined',
      affectedEntries,
      categoryType: proposal.categoryType,
    })
  }

  return NextResponse.json({ error: 'Ungültige Aktion' }, { status: 400 })
}
