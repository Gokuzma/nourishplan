import { describe, it, expect } from 'vitest'
import { dropLockedAssignments } from '../supabase/functions/_shared/lockedSlots'

describe('dropLockedAssignments', () => {
  const locked = [
    { day_index: 2, slot_name: 'Lunch' },
    { day_index: 3, slot_name: 'Snacks' },
  ]

  it('drops what the model assigned to a locked slot and keeps the rest', () => {
    const assigned = [
      { day_index: 2, slot_name: 'Lunch', recipe_id: 'r-soup' },
      { day_index: 2, slot_name: 'Dinner', recipe_id: 'r-curry' },
      { day_index: 3, slot_name: 'Snacks', recipe_id: 'r-bites' },
    ]
    expect(dropLockedAssignments(assigned, locked)).toEqual([{ day_index: 2, slot_name: 'Dinner', recipe_id: 'r-curry' }])
  })

  it('matches the slot name however the model cased it', () => {
    expect(dropLockedAssignments([{ day_index: 3, slot_name: 'snacks' }, { day_index: 2, slot_name: ' LUNCH ' }], locked)).toEqual([])
  })

  it('changes nothing when no slot is locked', () => {
    const assigned = [{ day_index: 0, slot_name: 'Breakfast' }]
    expect(dropLockedAssignments(assigned, [])).toEqual(assigned)
  })
})
