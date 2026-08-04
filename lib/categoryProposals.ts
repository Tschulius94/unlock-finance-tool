/**
 * Entries that were booked on the names of a still-open proposal and are
 * therefore flagged categoryPending. Accepting a proposal clears the flag on
 * exactly these rows; declining leaves them behind, so the treasurer needs to
 * be pointed at them.
 */
export function pendingEntriesFilter(proposal: {
  proposedName: string
  proposalScope: string
  parentCategoryName: string | null
}) {
  // An "ober"-scoped proposal names the parent itself; an "unter"-scoped one
  // names the leaf category the entry is booked on.
  if (proposal.proposalScope === 'ober') {
    return { categoryParent: proposal.proposedName, categoryPending: true }
  }
  return {
    category: proposal.proposedName,
    ...(proposal.parentCategoryName ? { categoryParent: proposal.parentCategoryName } : {}),
    categoryPending: true,
  }
}
