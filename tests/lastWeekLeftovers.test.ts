import { describe, it, expect } from 'vitest'
import { lastWeekLeftoverSources, plannerLeftoversOf, type LastWeekMeals, type StateSlot } from '../src/utils/slotStates'
import { cookBreakdown } from '../src/utils/cookBreakdown'
import { weekPortions } from '../src/utils/planPortions'
import { resolveWeek } from '../supabase/functions/_shared/slotSchedule'

type Slot = LastWeekMeals['slots'][number]
const slot = (day_index: number, slot_name: string, name: string | null, more: Partial<Slot> = {}): Slot => ({
  day_index, slot_name, meal_id: name ? `meal-${name}` : null, fill_source: null, is_placeholder: false,
  leftover_of_day: null, leftover_of_slot: null, cooked_on: null,
  meals: name ? { name, meal_items: [{ item_type: 'recipe', item_id: `recipe-${name}` }] } : null, ...more,
})
const lastWeek: LastWeekMeals = {
  weekStart: '2026-12-21',
  slots: [
    slot(3, 'Dinner', 'Ham'), slot(4, 'Dinner', 'Soup'), slot(5, 'Lunch', 'Soup', { fill_source: 'leftover' }),
    slot(5, 'Dinner', null, { is_placeholder: true }), slot(6, 'Breakfast', 'Oats'), slot(6, 'Lunch', 'Grilled Cheese'),
    slot(6, 'Dinner', 'Sliders'),
  ],
}
const names = (day: number, name: string, slots: StateSlot[] = []) => lastWeekLeftoverSources(slots, lastWeek, day, name).map(source => source.mealName)

describe('leftovers of the week before', () => {
  it('offers the cooked meals of the last three days, latest first', () => {
    expect(names(0, 'Lunch')).toEqual(['Sliders', 'Grilled Cheese', 'Soup'])
    expect(lastWeekLeftoverSources([], lastWeek, 0, 'Lunch')[0]).toEqual({
      cookedOn: '2026-12-27', slotName: 'Dinner', mealId: 'meal-Sliders', mealName: 'Sliders', recipeId: 'recipe-Sliders',
    })
  })
  it('keeps to the same kind of meal and stops after the days leftovers keep', () => {
    expect(names(1, 'Breakfast')).toEqual(['Oats'])
    expect(names(2, 'Dinner')).toEqual(['Sliders', 'Grilled Cheese'])
    expect(names(3, 'Dinner')).toEqual([])
    expect(lastWeekLeftoverSources([], null, 0, 'Lunch')).toEqual([])
  })
  it('is not offered to a meal that others eat the leftovers of', () => {
    expect(names(0, 'Lunch', [slot(1, 'Lunch', null, { leftover_of_day: 0, leftover_of_slot: 'Lunch' })])).toEqual([])
  })
  it('is not taken for the leftovers of the same meal cooked this week', () => {
    const carried = slot(1, 'Lunch', 'Sliders', { fill_source: 'leftover', cooked_on: '2026-12-27' })
    expect(plannerLeftoversOf([carried], 0, 'Dinner', 'meal-Sliders')).toEqual([])
    expect(plannerLeftoversOf([{ ...carried, cooked_on: null }], 0, 'Dinner', 'meal-Sliders')).toHaveLength(1)
  })
  it('says the servings are leftovers', () => {
    const carried = { ...slot(0, 'Lunch', 'Sliders', { fill_source: 'leftover', cooked_on: '2026-12-27' }), id: 's', slot_order: 1 }
    const { groups } = cookBreakdown(carried, [carried], new Map([['s', [{ memberName: 'A', servings: 1 }]]]), '2026-12-28')
    expect(groups[0].heading).toBe('Leftovers for Mon lunch')
  })
  it('cooks nothing for it, and still counts it as eaten', () => {
    const item = { item_type: 'recipe', item_id: 'r', quantity_grams: 100, calories_per_100g: 600, protein_per_100g: 30, fat_per_100g: 20, carbs_per_100g: 50 }
    const at = (cooked_on: string | null) => [{ day_index: 0, slot_name: 'Lunch', extra_portions: 0, meal_id: 'm', fill_source: 'leftover', cooked_on, meals: { meal_items: [item] } }]
    const run = (cooked_on: string | null) => weekPortions(at(cooked_on), resolveWeek([], [{ id: 'a', isChild: false }]), '2026-12-28', ['a'], [])
    expect(run(null).servingsBySlot[0]).toBeGreaterThan(0)
    expect(run('2026-12-27').servingsBySlot[0]).toBe(0)
    expect(run('2026-12-27').eaterServingsBySlot[0].get('a')).toBeGreaterThan(0)
  })
})
