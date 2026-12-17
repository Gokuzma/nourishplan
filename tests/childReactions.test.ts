import { describe, expect, it } from 'vitest'
import { reactionSettles, summariseChildReactions } from '../src/utils/childReactions'
import { childWasAtMeal } from '../src/utils/childReactions'

const row = (recipe_id: string | null, recipe_name: string, eaten_on: string, reaction: 'loved' | 'some' | 'refused' | 'skipped', note: string | null = null) =>
  ({ recipe_id, recipe_name, eaten_on, reaction, note })

describe('reactionSettles', () => {
  it('is settled by a reaction for that day or later', () => {
    expect(reactionSettles({ eaten_on: '2026-12-16' }, '2026-12-16')).toBe(true)
    expect(reactionSettles({ eaten_on: '2026-12-17' }, '2026-12-16')).toBe(true)
  })
  it('is not settled by an older reaction to the same recipe', () => {
    expect(reactionSettles({ eaten_on: '2026-12-09' }, '2026-12-16')).toBe(false)
  })
})

describe('summariseChildReactions', () => {
  it('counts each answer per recipe and lists entries newest first', () => {
    const [pie] = summariseChildReactions([
      row('r1', 'Pot Pie', '2026-12-01', 'refused'),
      row('r1', 'Pot Pie', '2026-12-10', 'loved', 'ate the crust'),
      row('r1', 'Pot Pie', '2026-12-05', 'some'),
    ])
    expect(pie).toMatchObject({ recipeId: 'r1', served: 3, loved: 1, some: 1, refused: 1, lastEatenOn: '2026-12-10' })
    expect(pie.entries.map(entry => entry.eatenOn)).toEqual(['2026-12-10', '2026-12-05', '2026-12-01'])
    expect(pie.entries[0].note).toBe('ate the crust')
  })

  it('leaves out days the child did not have the meal', () => {
    const summaries = summariseChildReactions([
      row('r1', 'Pot Pie', '2026-12-01', 'skipped'),
      row('r2', 'Tacos', '2026-12-02', 'loved'),
      row('r2', 'Tacos', '2026-12-03', 'skipped'),
    ])
    expect(summaries.map(summary => summary.recipeName)).toEqual(['Tacos'])
    expect(summaries[0].served).toBe(1)
  })

  it('puts the most recently eaten recipe first and keeps deleted recipes by name', () => {
    const summaries = summariseChildReactions([
      row('r1', 'Pot Pie', '2026-12-01', 'loved'),
      row(null, 'Old Soup', '2026-12-08', 'refused'),
    ])
    expect(summaries.map(summary => summary.recipeName)).toEqual(['Old Soup', 'Pot Pie'])
    expect(summaries[0].recipeId).toBeNull()
  })
})

describe('childWasAtMeal', () => {
  it('counts a child as there when nothing says otherwise', () => {
    expect(childWasAtMeal({ status: undefined, skipped: false, servings: undefined })).toBe(true)
    expect(childWasAtMeal({ status: 'prep', skipped: false, servings: undefined })).toBe(true)
    expect(childWasAtMeal({ status: 'packed', skipped: false, servings: 1 })).toBe(true)
  })
  it('leaves out a meal the schedule has them away for', () => {
    expect(childWasAtMeal({ status: 'away', skipped: false, servings: undefined })).toBe(false)
  })
  it('leaves out a skipped meal or one set to 0 servings for them', () => {
    expect(childWasAtMeal({ status: 'prep', skipped: true, servings: undefined })).toBe(false)
    expect(childWasAtMeal({ status: 'prep', skipped: false, servings: 0 })).toBe(false)
  })
})
