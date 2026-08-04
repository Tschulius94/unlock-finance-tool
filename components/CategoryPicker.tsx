'use client'

export interface CategoryNode {
  id: string
  name: string
  type: string
  children: { id: string; name: string; type: string }[]
}

/**
 * Sentinel value of the "propose a new one" entry in both selects. Proposing
 * lives inside the dropdowns instead of a separate block so a member never has
 * to fill in a category twice: the entry is booked right away with the
 * proposed names and flagged categoryPending until the treasurer approves it.
 */
export const PROPOSE = '__propose__'

export interface CategorySelection {
  /** An existing Ober-category name, PROPOSE, or '' */
  categoryParent: string
  /** An existing Unter-category name, PROPOSE, or '' */
  category: string
  newParentName: string
  newCategoryName: string
}

export const emptyCategorySelection: CategorySelection = {
  categoryParent: '',
  category: '',
  newParentName: '',
  newCategoryName: '',
}

export function isParentNew(s: CategorySelection) {
  return s.categoryParent === PROPOSE
}

// A brand-new Ober-category can only hold a brand-new Unter-category.
export function isCategoryNew(s: CategorySelection) {
  return s.categoryParent === PROPOSE || s.category === PROPOSE
}

export function isAnythingProposed(s: CategorySelection) {
  return isParentNew(s) || isCategoryNew(s)
}

export function resolvedParentName(s: CategorySelection) {
  return isParentNew(s) ? s.newParentName.trim() : s.categoryParent
}

export function resolvedCategoryName(s: CategorySelection) {
  return isCategoryNew(s) ? s.newCategoryName.trim() : s.category
}

export interface CategorySelectionErrors {
  parent?: string
  category?: string
}

/** Field-level validation – an expanded proposal field must not be empty. */
export function validateCategorySelection(s: CategorySelection): CategorySelectionErrors {
  const errors: CategorySelectionErrors = {}
  if (isParentNew(s)) {
    if (!s.newParentName.trim()) errors.parent = 'Bitte einen Namen für die neue Oberkategorie eingeben.'
  } else if (!s.categoryParent) {
    errors.parent = 'Bitte eine Oberkategorie wählen.'
  }
  if (isCategoryNew(s)) {
    if (!s.newCategoryName.trim()) errors.category = 'Bitte einen Namen für die neue Unterkategorie eingeben.'
  } else if (!s.category) {
    errors.category = 'Bitte eine Unterkategorie wählen.'
  }
  return errors
}

export function hasCategoryErrors(errors: CategorySelectionErrors) {
  return Boolean(errors.parent || errors.category)
}

export default function CategoryPicker({
  obers,
  value,
  onChange,
  errors = {},
  inputClass,
  labelClass,
  /** Off on the standalone proposal page, where no entry is being booked. */
  showBookingHint = true,
}: {
  obers: CategoryNode[]
  value: CategorySelection
  onChange: (next: CategorySelection) => void
  errors?: CategorySelectionErrors
  inputClass: string
  labelClass: string
  showBookingHint?: boolean
}) {
  const unterOptions = obers.find((o) => o.name === value.categoryParent)?.children ?? []

  function setParent(next: string) {
    // Switching the Ober-category always invalidates the Unter-selection.
    onChange({ ...value, categoryParent: next, category: '', newCategoryName: '' })
  }

  const errorClass = 'text-red-400 text-xs mt-1'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Oberkategorie */}
        <div>
          <label className={labelClass}>Oberkategorie *</label>
          <select
            value={value.categoryParent}
            onChange={(e) => setParent(e.target.value)}
            required
            className={inputClass}
          >
            <option value="">Bitte auswählen …</option>
            {obers.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
              </option>
            ))}
            <option value={PROPOSE}>➕ Neue Oberkategorie vorschlagen</option>
          </select>
          {isParentNew(value) && (
            <div className="mt-3">
              <label className={labelClass}>Name der neuen Oberkategorie *</label>
              <input
                type="text"
                value={value.newParentName}
                onChange={(e) => onChange({ ...value, newParentName: e.target.value })}
                placeholder="z. B. Nachhaltigkeit"
                required
                className={inputClass}
              />
              {errors.parent && <p className={errorClass}>{errors.parent}</p>}
            </div>
          )}
          {!isParentNew(value) && errors.parent && <p className={errorClass}>{errors.parent}</p>}
        </div>

        {/* Unterkategorie */}
        <div>
          {isParentNew(value) ? (
            <>
              <label className={labelClass}>Name der neuen Unterkategorie *</label>
              <input
                type="text"
                value={value.newCategoryName}
                onChange={(e) => onChange({ ...value, newCategoryName: e.target.value })}
                placeholder="z. B. Mehrwegbecher"
                required
                className={inputClass}
              />
              <p className="text-xs text-gray-500 mt-1">
                Jede Buchung braucht eine Unterkategorie – schlag also gleich beide zusammen vor.
              </p>
              {errors.category && <p className={errorClass}>{errors.category}</p>}
            </>
          ) : (
            <>
              <label className={labelClass}>Unterkategorie *</label>
              <select
                value={value.category}
                onChange={(e) => onChange({ ...value, category: e.target.value, newCategoryName: '' })}
                required
                disabled={!value.categoryParent}
                className={inputClass}
              >
                <option value="">Bitte auswählen …</option>
                {unterOptions.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                <option value={PROPOSE}>➕ Neue Unterkategorie vorschlagen</option>
              </select>
              {value.category === PROPOSE && (
                <div className="mt-3">
                  <label className={labelClass}>Name der neuen Unterkategorie *</label>
                  <input
                    type="text"
                    value={value.newCategoryName}
                    onChange={(e) => onChange({ ...value, newCategoryName: e.target.value })}
                    placeholder="z. B. Mehrwegbecher"
                    required
                    className={inputClass}
                  />
                </div>
              )}
              {errors.category && <p className={errorClass}>{errors.category}</p>}
            </>
          )}
        </div>
      </div>

      {showBookingHint && isAnythingProposed(value) && (
        <div className="bg-amber-900/20 border border-amber-700/50 rounded-xl p-3 text-xs text-amber-300">
          Dein Vorschlag geht an den Kassenwart. Die Buchung wird trotzdem sofort gespeichert und ist
          bis zur Freigabe als „Kategorie offen“ markiert.
        </div>
      )}
    </div>
  )
}
