import type { MealPlanSlot } from '../types/database'

export interface FillLabel {
  text: string
  tooltip: string
}

type FillFields = Pick<MealPlanSlot, 'fill_source' | 'fill_note' | 'extra_portions'>
  & Partial<Pick<MealPlanSlot, 'packed_source' | 'packed_for' | 'packed_note' | 'freezer_portions'>>
  // Worked out by PlanGrid: how many times the recipe has to be made, and the
  // later meals that eat this one's leftovers
  & { cook_scale?: number; leftover_for?: string[]; cook_servings_set?: number | null }

// Labels for how the planner filled an "Eat" slot, for a cooked meal that
// must be made with extra portions to provide those leftovers or to put in
// the freezer, and for what someone eating away from home takes with them.
export function slotFillLabels(slot: FillFields | null): FillLabel[] {
  if (!slot) return []
  const labels: FillLabel[] = []
  const note = slot.fill_note ?? ''
  if (slot.fill_source === 'leftover') {
    const from = note.replace(/^from\s+/i, '')
    labels.push({ text: from ? `Leftovers · ${from}` : 'Leftovers', tooltip: `Leftovers ${note}`.trim() })
  } else if (slot.fill_source === 'ready_meal') {
    const [location, usage] = note.split(' · ')
    labels.push({
      text: location ? `From ${location.toLowerCase()}` : 'Ready meal',
      tooltip: usage ? `Ready meal from inventory — ${usage} servings` : 'Ready meal from inventory',
    })
  } else if (slot.fill_source === 'make_ahead') {
    labels.push({ text: 'Make ahead', tooltip: "Nobody's cooking at this meal — prep it ahead of time" })
  }
  if (slot.cook_servings_set != null && slot.cook_servings_set > 0) {
    const n = Math.round(slot.cook_servings_set * 100) / 100
    labels.push({ text: `Make ${n} serving${n === 1 ? '' : 's'} (set)`, tooltip: `Set by hand on the recipe card: ${n} serving${n === 1 ? '' : 's'} in place of the plan's own figure. The grocery list buys for it.` })
  } else if (slot.cook_scale !== undefined && slot.cook_scale > 0 && Math.abs(slot.cook_scale - 1) >= 0.1) {
    const times = Number(slot.cook_scale.toFixed(1))
    labels.push({ text: `Make ×${times}`, tooltip: `Make ${times} times the recipe: that is what the people eating this meal need. The grocery list buys for it.` })
  }
  if (slot.leftover_for && slot.leftover_for.length > 0) {
    const meals = slot.leftover_for.join(', ')
    labels.push({ text: `Also ${meals}`, tooltip: `Cooked with enough for ${meals} as leftovers. The grocery list buys for it.` })
  }
  if (slot.extra_portions > 0) {
    const n = slot.extra_portions
    labels.push({ text: `+${n} portion${n === 1 ? '' : 's'}`, tooltip: `Cook ${n} extra portion${n === 1 ? '' : 's'} for leftovers later this week` })
  }
  if (slot.freezer_portions !== undefined && slot.freezer_portions > 0) {
    const n = slot.freezer_portions
    labels.push({ text: `+${n} serving${n === 1 ? '' : 's'} for the freezer`, tooltip: `Cook ${n} extra serving${n === 1 ? '' : 's'} to put in the freezer. The grocery list buys for ${n === 1 ? 'it' : 'them'}.` })
  }
  const packed = packedLabel(slot)
  if (packed) labels.push(packed)
  return labels
}

// packed_note is "<dish> · <where>": where is "from Mon dinner" for leftovers
// and the storage place for a ready meal.
function packedLabel(slot: FillFields): FillLabel | null {
  if (!slot.packed_source) return null
  const who = slot.packed_for || 'Packed'
  const takes = slot.packed_for ? `${slot.packed_for} takes` : 'Take'
  const [dish, where] = (slot.packed_note ?? '').split(' · ')
  if (slot.packed_source === 'leftover') {
    const from = (where ?? '').replace(/^from\s+/i, '')
    return {
      text: from ? `${who}: ${from} leftovers` : `${who}: leftovers`,
      tooltip: `${takes} leftovers${dish ? ` of ${dish}` : ''}${where ? ` ${where}` : ''}`,
    }
  }
  if (slot.packed_source === 'ready_meal') {
    return {
      text: where ? `${who}: from ${where.toLowerCase()}` : `${who}: ready meal`,
      tooltip: `${takes} ${dish || 'a ready meal'}${where ? ` from the ${where.toLowerCase()}` : ''}`,
    }
  }
  return {
    text: `${who}: nothing to pack`,
    tooltip: 'Nothing is cooked earlier this week to take along. Cook extra at an earlier meal or add a ready meal to inventory.',
  }
}
