import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { pendingEntriesFilter } from '@/lib/categoryProposals'

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const proposals = await prisma.categoryProposal.findMany({
    where: { status: 'open' },
    orderBy: { createdAt: 'desc' },
  })

  // How many entries are already booked on each proposed name – that's what
  // the treasurer is really deciding about. Open proposals are few, so a
  // count per proposal is cheap enough.
  const withCounts = await Promise.all(
    proposals.map(async (p) => {
      const filter = pendingEntriesFilter(p)
      const affectedEntries =
        p.categoryType === 'expense'
          ? await prisma.expense.count({ where: filter })
          : await prisma.income.count({ where: filter })
      return { ...p, affectedEntries }
    })
  )

  return NextResponse.json(withCounts)
}

// Open to every logged-in role: proposing a category is what members do when
// one is missing – only reviewing them is treasurer business.
export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const proposedName = typeof body.proposedName === 'string' ? body.proposedName.trim() : ''
  const proposedBy = typeof body.proposedBy === 'string' ? body.proposedBy.trim() : ''
  const parentCategoryName =
    typeof body.parentCategoryName === 'string' ? body.parentCategoryName.trim() : ''
  const proposalScope = body.proposalScope === 'ober' ? 'ober' : 'unter'
  const categoryType = body.categoryType === 'income' ? 'income' : 'expense'

  if (!proposedName) {
    return NextResponse.json({ error: 'Bitte einen Namen für die Kategorie angeben.' }, { status: 400 })
  }
  if (!proposedBy) {
    return NextResponse.json({ error: 'Bitte deinen Namen angeben.' }, { status: 400 })
  }
  if (proposalScope === 'unter' && !parentCategoryName) {
    return NextResponse.json({ error: 'Bitte eine Oberkategorie angeben.' }, { status: 400 })
  }

  const proposal = await prisma.categoryProposal.create({
    data: {
      proposedName,
      proposalScope,
      parentCategoryName: proposalScope === 'unter' ? parentCategoryName : null,
      parentIsNew: proposalScope === 'unter' && body.parentIsNew === true,
      categoryType,
      proposedBy,
    },
  })

  return NextResponse.json(proposal, { status: 201 })
}
