import { NextRequest, NextResponse } from 'next/server'
import { promises as fs } from 'fs'
import path from 'path'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { buildReceiptFileName } from '@/lib/receiptNaming'

export async function GET(
  request: NextRequest,
  { params }: { params: { type: string; id: string } }
) {
  const session = await getSession()
  if (!session.isLoggedIn) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { type, id } = params
  if (type !== 'expenses' && type !== 'income') {
    return NextResponse.json({ error: 'Ungültiger Typ' }, { status: 400 })
  }

  // ?doc=payment serves the separate payment information of an expense;
  // anything else (the default) serves the receipt.
  const wantsPayment = new URL(request.url).searchParams.get('doc') === 'payment'

  let storedPath: string | null = null
  // Fields needed to build the human-readable download name via
  // buildReceiptFileName – only ever read once a matching row is found.
  let date = new Date()
  let counterparty = ''
  let description = ''
  let amountEur = 0

  if (type === 'expenses') {
    const expense = await prisma.expense.findUnique({
      where: { id },
      select: {
        receiptPath: true,
        paymentInfoPath: true,
        purchaseDate: true,
        paidTo: true,
        itemDescription: true,
        amountEur: true,
      },
    })
    storedPath = (wantsPayment ? expense?.paymentInfoPath : expense?.receiptPath) ?? null
    if (expense) {
      date = expense.purchaseDate
      counterparty = expense.paidTo
      description = expense.itemDescription
      amountEur = Number(expense.amountEur)
    }
  } else if (!wantsPayment) {
    const income = await prisma.income.findUnique({
      where: { id },
      select: { receiptPath: true, incomeDate: true, receivedFrom: true, description: true, amountEur: true },
    })
    storedPath = income?.receiptPath ?? null
    if (income) {
      date = income.incomeDate
      counterparty = income.receivedFrom
      description = income.description
      amountEur = Number(income.amountEur)
    }
  }

  if (!storedPath) {
    return NextResponse.json({ error: 'Kein Beleg vorhanden' }, { status: 404 })
  }

  const absolutePath = path.join(process.cwd(), storedPath)
  let buffer: Buffer
  try {
    buffer = await fs.readFile(absolutePath)
  } catch {
    return NextResponse.json({ error: 'Beleg-Datei nicht gefunden' }, { status: 404 })
  }

  const ext = path.extname(absolutePath).slice(1)
  const contentType = ext === 'pdf' ? 'application/pdf' : 'image/webp'
  const downloadName = buildReceiptFileName({
    date,
    counterparty,
    description,
    amountEur,
    kind: wantsPayment ? 'rechnung' : 'beleg',
    id,
    ext,
  })

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': contentType,
      // "inline" so receipts keep opening in the browser instead of forcing
      // a download – only the suggested file name changes.
      'Content-Disposition': `inline; filename="${downloadName}"`,
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
