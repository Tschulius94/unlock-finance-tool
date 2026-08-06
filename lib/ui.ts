// Shared Tailwind class recipes for the "big form" inputs (ExpenseForm,
// IncomeForm, CategoryProposalForm) and the amber/gray button pair used
// across those forms and the treasurer views. Compact, table-inline input
// styles (filters, category admin) are intentionally NOT unified here – they
// use different padding/sizing on purpose and forcing them onto this recipe
// would visibly change their layout.

export const inputClass =
  'w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors disabled:opacity-50'

export const labelClass = 'block text-sm font-medium text-gray-400 mb-2'

export const cardClass = 'bg-gray-900 rounded-2xl border border-gray-800'

export const fileInputClass =
  inputClass +
  ' file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500 file:text-gray-950 file:font-medium file:cursor-pointer cursor-pointer'

export const primaryButtonClass =
  'w-full bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-950 font-semibold py-3 px-4 rounded-xl transition-colors text-base'

export const secondaryButtonClass =
  'px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-xl text-sm transition-colors'
