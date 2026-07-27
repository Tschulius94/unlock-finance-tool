import { requireAuth } from '@/lib/auth'
import NavBar from '@/components/NavBar'
import BudgetOverview from '@/components/BudgetOverview'

export const metadata = {
  title: 'Budget – Festival Finance',
}

export default async function BudgetPage() {
  const session = await requireAuth()

  return (
    <div className="min-h-screen bg-gray-950">
      <NavBar role={session.role!} />
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white">Budget</h1>
          <p className="text-gray-400 text-sm mt-1">
            Geplantes vs. bereits ausgegebenes Budget nach Kategorie.
          </p>
        </div>
        <BudgetOverview role={session.role!} />
      </div>
    </div>
  )
}
