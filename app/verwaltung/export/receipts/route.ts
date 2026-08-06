import { NextRequest, NextResponse } from 'next/server'
import { createWriteStream, promises as fs } from 'fs'
import { randomUUID } from 'crypto'
import os from 'os'
import path from 'path'
import archiver from 'archiver'
import type { Expense, Income } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { buildExpenseCsv, buildIncomeCsv, escapeCsv, formatAmount } from '@/lib/csvExport'
import { formatDate } from '@/lib/format'
import { resolveCalendarRange } from '@/lib/dateRange'
import { buildReceiptFileName } from '@/lib/receiptNaming'

const MAX_FILES = 800

type ExportType = 'all' | 'expenses' | 'income'

interface ReceiptFileTask {
  /** Path relative to the project root, as stored in the DB. */
  relativePath: string
  zipDir: 'ausgaben' | 'einnahmen'
  fileName: string
  entryId: string
}

function expenseFileTasks(expenses: Expense[]): ReceiptFileTask[] {
  const tasks: ReceiptFileTask[] = []
  for (const e of expenses) {
    if (e.receiptPath) {
      tasks.push({
        relativePath: e.receiptPath,
        zipDir: 'ausgaben',
        entryId: e.id,
        fileName: buildReceiptFileName({
          date: e.purchaseDate,
          counterparty: e.paidTo,
          description: e.itemDescription,
          amountEur: Number(e.amountEur),
          kind: 'beleg',
          id: e.id,
          ext: path.extname(e.receiptPath).slice(1),
        }),
      })
    }
    if (e.paymentInfoPath) {
      tasks.push({
        relativePath: e.paymentInfoPath,
        zipDir: 'ausgaben',
        entryId: e.id,
        fileName: buildReceiptFileName({
          date: e.purchaseDate,
          counterparty: e.paidTo,
          description: e.itemDescription,
          amountEur: Number(e.amountEur),
          kind: 'rechnung',
          id: e.id,
          ext: path.extname(e.paymentInfoPath).slice(1),
        }),
      })
    }
  }
  return tasks
}

function incomeFileTasks(incomes: Income[]): ReceiptFileTask[] {
  const tasks: ReceiptFileTask[] = []
  for (const i of incomes) {
    if (i.receiptPath) {
      tasks.push({
        relativePath: i.receiptPath,
        zipDir: 'einnahmen',
        entryId: i.id,
        fileName: buildReceiptFileName({
          date: i.incomeDate,
          counterparty: i.receivedFrom,
          description: i.description,
          amountEur: Number(i.amountEur),
          kind: 'beleg',
          id: i.id,
          ext: path.extname(i.receiptPath).slice(1),
        }),
      })
    }
  }
  return tasks
}

/** The first file per entry (receipt before payment info) becomes the CSV's "Dateiname" column. */
function fileNameByEntryId(tasks: ReceiptFileTask[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const t of tasks) {
    if (!map.has(t.entryId)) map.set(t.entryId, t.fileName)
  }
  return map
}

function buildMissingReceiptsCsv(expenses: Expense[], incomes: Income[]): string {
  const headers = [
    'Typ', 'Datum', 'Beschreibung', 'Oberkategorie', 'Kategorie',
    'Betrag (EUR)', 'Eingereicht von / Erhalten von', 'ID',
  ]
  let csv = '﻿' + headers.join(';') + '\n'

  for (const e of expenses) {
    if (e.receiptPath) continue
    const row = [
      'Ausgabe', formatDate(e.purchaseDate), e.itemDescription, e.categoryParent,
      e.category, formatAmount(e.amountEur), e.purchasedBy, e.id,
    ]
    csv += row.map(escapeCsv).join(';') + '\n'
  }
  for (const i of incomes) {
    if (i.receiptPath) continue
    const row = [
      'Einnahme', formatDate(i.incomeDate), i.description, i.categoryParent,
      i.category, formatAmount(i.amountEur), i.receivedFrom, i.id,
    ]
    csv += row.map(escapeCsv).join(';') + '\n'
  }

  return csv
}

function stripBom(csv: string): string {
  return csv.startsWith('﻿') ? csv.slice(1) : csv
}

async function fileSize(relativePath: string): Promise<number | null> {
  try {
    const stat = await fs.stat(path.join(process.cwd(), relativePath))
    return stat.size
  } catch {
    return null
  }
}

async function loadEntries(searchParams: URLSearchParams, type: ExportType) {
  const range = resolveCalendarRange(searchParams)

  const [expenses, incomes] = await Promise.all([
    type !== 'income'
      ? prisma.expense.findMany({
          where: { purchaseDate: { gte: range.start, lt: range.end } },
          orderBy: [{ category: 'asc' }, { purchaseDate: 'asc' }],
        })
      : Promise.resolve([] as Expense[]),
    type !== 'expenses'
      ? prisma.income.findMany({
          where: { incomeDate: { gte: range.start, lt: range.end } },
          orderBy: [{ category: 'asc' }, { incomeDate: 'asc' }],
        })
      : Promise.resolve([] as Income[]),
  ])

  return { range, expenses, incomes }
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session.isLoggedIn || session.role !== 'treasurer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const typeParam = searchParams.get('type')
  const type: ExportType = typeParam === 'expenses' || typeParam === 'income' ? typeParam : 'all'
  const wantsCount = searchParams.get('count') === 'true'

  const { range, expenses, incomes } = await loadEntries(searchParams, type)
  const expTasks = expenseFileTasks(expenses)
  const incTasks = incomeFileTasks(incomes)
  const tasks = [...expTasks, ...incTasks]

  if (wantsCount) {
    const entryCount = expenses.length + incomes.length
    const missingCount =
      expenses.filter((e) => !e.receiptPath).length + incomes.filter((i) => !i.receiptPath).length

    let fileCount = 0
    let estimatedBytes = 0
    await Promise.all(
      tasks.map(async (t) => {
        const size = await fileSize(t.relativePath)
        if (size !== null) {
          fileCount++
          estimatedBytes += size
        }
      })
    )

    return NextResponse.json({ entryCount, fileCount, missingCount, estimatedBytes })
  }

  if (tasks.length > MAX_FILES) {
    return NextResponse.json(
      {
        error: `Zu viele Belege (${tasks.length}) für einen ZIP-Export. Bitte den Zeitraum einschränken (maximal ${MAX_FILES} Dateien).`,
      },
      { status: 400 }
    )
  }

  const rootDir = `belege-${range.label}`

  let uebersichtCsv: string
  if (type === 'expenses') {
    uebersichtCsv = buildExpenseCsv(expenses, { fileNameByEntryId: fileNameByEntryId(expTasks) })
  } else if (type === 'income') {
    uebersichtCsv = buildIncomeCsv(incomes, { fileNameByEntryId: fileNameByEntryId(incTasks) })
  } else {
    uebersichtCsv =
      buildExpenseCsv(expenses, { fileNameByEntryId: fileNameByEntryId(expTasks) }) +
      '\nEINNAHMEN\n' +
      stripBom(buildIncomeCsv(incomes, { fileNameByEntryId: fileNameByEntryId(incTasks) }))
  }

  const missingReceiptsCsv = buildMissingReceiptsCsv(expenses, incomes)

  const tmpPath = path.join(os.tmpdir(), `belege-export-${randomUUID()}.zip`)
  const missingFiles: string[] = []

  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(tmpPath)
    const archive = archiver('zip', { zlib: { level: 9 } })

    output.on('close', () => resolve())
    archive.on('error', (err) => reject(err))
    archive.pipe(output)

    const run = async () => {
      for (const task of tasks) {
        const absolutePath = path.join(process.cwd(), task.relativePath)
        try {
          await fs.access(absolutePath)
          archive.file(absolutePath, { name: `${rootDir}/${task.zipDir}/${task.fileName}` })
        } catch {
          missingFiles.push(`${task.entryId}: Datei nicht gefunden – ${task.relativePath}`)
        }
      }

      archive.append(uebersichtCsv, { name: `${rootDir}/_uebersicht.csv` })
      archive.append(missingReceiptsCsv, { name: `${rootDir}/_fehlende-belege.csv` })
      if (missingFiles.length > 0) {
        archive.append(missingFiles.join('\n') + '\n', { name: `${rootDir}/_fehler.txt` })
      }

      await archive.finalize()
    }

    run().catch(reject)
  })

  try {
    const zipBuffer = await fs.readFile(tmpPath)
    return new NextResponse(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="belege-${range.label}.zip"`,
      },
    })
  } finally {
    await fs.unlink(tmpPath).catch(() => {})
  }
}
