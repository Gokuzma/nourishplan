import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DesktopPlanGrid } from '../src/components/plan/DesktopPlanGrid'
import { WeekList } from '../src/components/plan/WeekList'
import { DayCard } from '../src/components/plan/DayCard'
import { planSlotNames, withoutHiddenSnacks } from '../src/utils/mealPlan'
import { dropUnplannedMeals, slotNamesToPlan } from '../supabase/functions/_shared/planSlots'
import type { SlotWithMeal } from '../src/hooks/useMealPlan'

vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

// A planned meal of 500 kcal a serving
function slot(dayIndex: number, slotName: string): SlotWithMeal {
  return {
    id: `slot-${dayIndex}-${slotName}`,
    plan_id: 'p',
    day_index: dayIndex,
    slot_name: slotName,
    slot_order: 0,
    meal_id: `meal-${slotName}`,
    is_override: false,
    is_locked: false,
    generation_rationale: null,
    meals: {
      id: `meal-${slotName}`,
      name: `${slotName} meal`,
      meal_items: [{
        item_type: 'food', item_id: 'f1', quantity_grams: 100,
        calories_per_100g: 500, protein_per_100g: 20, fat_per_100g: 10, carbs_per_100g: 50,
      }],
    },
  } as unknown as SlotWithMeal
}

function wrap(node: React.ReactNode) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>
  )
}

const noop = () => {}

function grid(slotNames?: ReturnType<typeof planSlotNames>) {
  return render(wrap(
    <DesktopPlanGrid
      weekStart="2026-12-21"
      slotNames={slotNames}
      slotsByDay={{ 0: [slot(0, 'Breakfast'), slot(0, 'Snacks')] }}
      todayDateStr="2026-12-21"
      weekNumber={52}
      weekRange="Dec 21–27"
      getSlotFreezerFriendly={() => false}
      pendingDropSlotKey={null}
      onAssign={noop}
      onSwap={noop}
      onClear={noop}
      onToggleLock={noop}
      onDropSwap={noop}
      onDropReplace={noop}
      onDropCancel={noop}
    />,
  ))
}

describe('the meals a household plans', () => {
  it('leaves Snacks out only when plan_snacks is off', () => {
    expect(planSlotNames(true)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks'])
    expect(planSlotNames(undefined)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks'])
    expect(planSlotNames(false)).toEqual(['Breakfast', 'Lunch', 'Dinner'])
  })

  it('takes snacks out of a week only when they are off', () => {
    const week = [slot(0, 'Lunch'), slot(0, 'Snacks')]
    expect(withoutHiddenSnacks(week, true)).toHaveLength(2)
    expect(withoutHiddenSnacks(week, false).map(s => s.slot_name)).toEqual(['Lunch'])
  })
})

describe('Generate Plan with snacks off', () => {
  it('has no Snacks slot to fill', () => {
    expect(slotNamesToPlan(false)).toEqual(['Breakfast', 'Lunch', 'Dinner'])
    expect(slotNamesToPlan(true)).toContain('Snacks')
    expect(slotNamesToPlan(null)).toContain('Snacks')
  })

  it('drops a snack the model returned anyway, whatever its case', () => {
    const returned = [
      { day_index: 0, slot_name: 'Lunch', recipe_id: 'r1' },
      { day_index: 0, slot_name: 'snacks', recipe_id: 'r2' },
      { day_index: 1, slot_name: 'Snacks ', recipe_id: 'r3' },
    ]
    expect(dropUnplannedMeals(returned, false).map(s => s.recipe_id)).toEqual(['r1'])
    expect(dropUnplannedMeals(returned, true)).toHaveLength(3)
  })

  it('builds its slots from the household setting and drops snacks before writing', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'supabase/functions/generate-plan/index.ts'), 'utf8')
    expect(source).toContain('.select("weekly_budget, batch_freezer_portions, meal_cutoff_hours, plan_snacks")')
    expect(source).toContain('const DEFAULT_SLOT_NAMES = slotNamesToPlan(planSnacks);')
    expect(source).toContain('const upsertRows = dropUnplannedMeals(bestResult.slots, planSnacks)')
    expect(source).toContain('for (const r of dropUnplannedMeals(readyMealSlotRows, planSnacks))')
    // The slots to fill come from that list, nowhere else
    const build = source.slice(source.indexOf('const slotsToFill:'), source.indexOf('// Input for the Eat/packed fill'))
    expect(build).toContain('for (const slotName of DEFAULT_SLOT_NAMES)')
    expect(build).not.toContain('"Snacks"')
  })
})

describe('the Plan page with snacks off', () => {
  it('desktop grid has no Snacks column and three meals across', () => {
    grid(planSlotNames(false))
    const table = screen.getByTestId('desktop-plan-grid')
    expect(table.className).toContain('three-meals')
    expect(within(table).queryByText('Snacks')).toBeNull()
    expect(within(table).queryByText('Snacks meal')).toBeNull()
    expect(within(table).getByText('Breakfast meal')).toBeTruthy()
  })

  it('desktop grid shows Snacks when they are on', () => {
    grid()
    const table = screen.getByTestId('desktop-plan-grid')
    expect(table.className).not.toContain('three-meals')
    expect(within(table).getByText('Snacks')).toBeTruthy()
    expect(within(table).getByText('Snacks meal')).toBeTruthy()
  })

  it('phone week list has no snack line', () => {
    render(wrap(
      <WeekList weekStart="2026-12-21" slotNames={planSlotNames(false)} todayDateStr="2026-12-21" slots={[slot(0, 'Snacks')]} onOpenDay={noop} />,
    ))
    expect(screen.queryAllByLabelText('Snacks')).toHaveLength(0)
    expect(screen.getAllByLabelText('Dinner')).toHaveLength(7)
    expect(screen.queryByText('Snacks meal')).toBeNull()
  })

  it('phone day view has no Snacks slot, and its snack is not in the day total', () => {
    render(wrap(
      <DayCard
        dayIndex={0}
        weekStart="2026-12-21"
        slotNames={planSlotNames(false)}
        slots={[slot(0, 'Dinner'), slot(0, 'Snacks')]}
        memberTarget={null}
        onAssignSlot={noop}
        onClearSlot={noop}
        onSwapSlot={noop}
      />,
    ))
    expect(screen.queryByText('Snacks meal')).toBeNull()
    expect(screen.getByText('Dinner meal')).toBeTruthy()
    expect(screen.getByText('500 kcal')).toBeTruthy()
  })
})
