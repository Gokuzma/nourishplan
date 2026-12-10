import { describe, it, expect } from 'vitest'
import { onlyWhatWeHaveNote } from './onlyWhatWeHaveNote'

describe('the note under an "Only what we have" plan', () => {
  it('says what the house covers, the swaps, and each empty meal with what it was short of', () => {
    const note = onlyWhatWeHaveNote({
      covered: 18, of: 133, swaps: 2,
      emptied: [{ day_index: 1, slot_name: 'Dinner', recipe: 'Butter Chicken', short: ['chicken thighs', 'heavy cream'] }],
    }, '2026-12-14')
    expect(note?.text).toBe('Only what we have: the house covers 18 of your 133 recipes. 2 meals were swapped so the week fits what you have. Left empty, nothing else fit: 1.')
    expect(note?.emptied).toEqual(['Tue dinner (Butter Chicken: short of chicken thighs, heavy cream)'])
  })

  it('is nothing for a plan made another way', () => {
    expect(onlyWhatWeHaveNote(undefined, '2026-12-14')).toBeNull()
  })
})
