import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useMonotonyWarnings } from './useMonotonyWarnings'
import type { SlotWithMeal } from './useMealPlan'

const slot = (dayIndex: number, mealId: string, extra: Partial<SlotWithMeal> = {}) => ({
  id: `${mealId}-${dayIndex}`,
  day_index: dayIndex,
  slot_name: 'Dinner',
  meal_id: mealId,
  fill_source: null,
  leftover_of_day: null,
  meals: { id: mealId, name: mealId, meal_items: [] },
  ...extra,
}) as unknown as SlotWithMeal

describe('useMonotonyWarnings', () => {
  it('does not count leftovers or ready meals as repeats', () => {
    const slots = [
      slot(1, 'Pork', { fill_source: 'leftover' } as Partial<SlotWithMeal>),
      slot(5, 'Pork'),
      slot(6, 'Pork', { fill_source: 'leftover' } as Partial<SlotWithMeal>),
      slot(2, 'Peaches', { fill_source: 'ready_meal' } as Partial<SlotWithMeal>),
      slot(3, 'Peaches', { fill_source: 'ready_meal' } as Partial<SlotWithMeal>),
      slot(4, 'Peaches', { fill_source: 'ready_meal' } as Partial<SlotWithMeal>),
    ]
    const { result } = renderHook(() => useMonotonyWarnings(slots, '2026-12-07'))
    expect(result.current).toEqual([])
  })

  it('counts this week only', () => {
    const slots = [slot(1, 'Oats'), slot(2, 'Oats'), slot(3, 'Stew'), slot(4, 'Stew'), slot(5, 'Stew')]
    const { result } = renderHook(() => useMonotonyWarnings(slots, '2026-12-07'))
    expect(result.current).toEqual([{ recipeId: 'Stew', recipeName: 'Stew', count: 3 }])
  })

  it('warns about a second recipe of the same dish, not about two soups', () => {
    const slots = [slot(1, 'Keto Pancakes'), slot(3, 'Paleo Pancakes'), slot(2, 'Lentil Soup'), slot(4, 'Miso Soup'), slot(5, 'Keto Pancakes')]
    const { result } = renderHook(() => useMonotonyWarnings(slots, '2026-12-07'))
    expect(result.current).toEqual([
      { recipeId: 'Paleo Pancakes', recipeName: 'Paleo Pancakes', count: 0, sameDish: { kind: 'pancakes', keptNames: ['Keto Pancakes'] } },
    ])
  })
})
