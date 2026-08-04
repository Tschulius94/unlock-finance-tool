import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const incomeTree: Record<string, string[]> = {
  'Ticketverkäufe': ['Supporter', 'Standard', 'Soli'],
  'Extras': ['Poster'],
  'Getränke': ['Voucherverkauf'],
  'Zuwendungen': ['Spenden', 'Mitgliedsbeiträge'],
}

const expenseTree: Record<string, string[]> = {
  'Verein': ['Miete Lager', 'Veranstaltungsversicherung'],
  'Alte Hölle': ['Miete Venue'],
  'Verpflegung': ['Frühstück', 'Abendessen', 'Aufbauschmaus'],
  'Stages': ['Bühnenbau', 'Technik', 'Deko'],
  'Bar': ['Getränke', 'Gadgets'],
  'Programm': ['Workshop-Needs', 'Geiles Hochleitner Zeug', 'Kaffebar'],
  'Media': ['Poster', 'Timetable'],
  'Logistik': ['Sprinter', 'Sprit Transportautos', 'Leihzelt'],
}

// Upserts by the (name, type) unique key – existing categories (whether from
// this list or added manually via the Kategorien page) are never touched or
// recreated, so their ids stay stable and CategoryBudget rows linked to them
// (onDelete: Cascade) survive repeated seed runs.
async function upsertCategory(name: string, type: string, parentId?: string) {
  const existing = await prisma.category.findUnique({ where: { name_type: { name, type } } })
  const category = await prisma.category.upsert({
    where: { name_type: { name, type } },
    update: {},
    create: { name, type, parentId: parentId || null },
  })
  return { category, created: !existing }
}

async function seedTree(tree: Record<string, string[]>, type: string) {
  let createdCount = 0
  for (const [oberName, unterNames] of Object.entries(tree)) {
    const { category: ober, created: oberCreated } = await upsertCategory(oberName, type)
    if (oberCreated) createdCount++
    for (const unterName of unterNames) {
      const { created: unterCreated } = await upsertCategory(unterName, type, ober.id)
      if (unterCreated) createdCount++
    }
  }
  return createdCount
}

function totalTreeSize(tree: Record<string, string[]>) {
  return Object.values(tree).reduce((sum, unterNames) => sum + 1 + unterNames.length, 0)
}

async function main() {
  // Only ever bootstrap an empty table. Re-seeding a populated one would
  // resurrect categories the treasurer deliberately deleted, on every deploy.
  const count = await prisma.category.count()
  if (count > 0) {
    console.log(`↩︎  ${count} Kategorien vorhanden – Seed übersprungen.`)
    return
  }

  console.log('🌱 Seeding database (upsert – existing categories are kept as-is)...')

  const incomeCreated = await seedTree(incomeTree, 'income')
  console.log(`✅ ${incomeCreated} neue Einnahmen-Kategorien angelegt (${totalTreeSize(incomeTree)} Standard-Kategorien insgesamt, Rest bereits vorhanden)`)

  const expenseCreated = await seedTree(expenseTree, 'expense')
  console.log(`✅ ${expenseCreated} neue Ausgaben-Kategorien angelegt (${totalTreeSize(expenseTree)} Standard-Kategorien insgesamt, Rest bereits vorhanden)`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
