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
    const { result } = renderHook(() => useMonotonyWarnings(slots, '2026-12-07', []))
    expect(result.current).toEqual([])
  })

  it('says how many are this week and how many last week', () => {
    const slots = [slot(1, 'Oats'), slot(2, 'Oats')]
    const prior = [slot(3, 'Oats'), slot(4, 'Oats')]
    const { result } = renderHook(() => useMonotonyWarnings(slots, '2026-12-07', prior))
    expect(result.current).toEqual([{ recipeId: 'Oats', recipeName: 'Oats', count: 4, thisWeek: 2, lastWeek: 2 }])
  })
})
