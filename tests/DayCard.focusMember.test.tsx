import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DayCard } from '../src/components/plan/DayCard'
import type { SlotWithMeal } from '../src/hooks/useMealPlan'
import type { PortionResult } from '../src/utils/portionSuggestions'
import type { NutritionTarget } from '../src/types/database'

// One serving = 500 kcal
function slot(slotName: string): SlotWithMeal {
  return {
    id: `slot-${slotName}`,
    plan_id: 'p',
    day_index: 0,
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

function portions(servingsByMember: Record<string, number>, first: string): PortionResult {
  const suggestions = Object.entries(servingsByMember)
    .map(([memberId, servings]) => ({
      memberId, memberName: memberId === 'adult' ? 'You' : 'Kid', memberType: 'user' as const,
      percentage: null, servings, hasMacroWarning: false,
    }))
    .sort((a, b) => Number(b.memberId === first) - Number(a.memberId === first))
  return { suggestions, leftoverPercentage: 0 }
}

const target = { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 70 } as NutritionTarget

function renderDay(focus: string, onSuggestAlternative?: (slotName: string) => void) {
  // The kid eats dinner but not lunch
  const slotSuggestions = new Map<string, PortionResult | null>([
    ['Lunch', portions({ adult: 1.5 }, focus)],
    ['Dinner', portions({ adult: 1.5, kid: 0.5 }, focus)],
  ])
  return render(
    <DayCard
      dayIndex={0}
      weekStart="2026-11-30"
      slots={[slot('Lunch'), slot('Dinner')]}
      memberTarget={target}
      currentUserId={focus}
      slotSuggestions={slotSuggestions}
      onAssignSlot={vi.fn()}
      onClearSlot={vi.fn()}
      onSwapSlot={vi.fn()}
      onSuggestAlternative={onSuggestAlternative}
    />,
  )
}

describe('DayCard follows the picked person', () => {
  it('shows that person\'s portion on each meal and totals what they get', () => {
    renderDay('adult')
    expect(screen.getAllByTestId('focus-portion').map(el => el.textContent)).toEqual([
      'You: 1½ serv = 750 kcal',
      'You: 1½ serv = 750 kcal',
    ])
    expect(screen.getByText('1500 kcal')).toBeTruthy()
  })

  it('counts nothing from a meal the person is not at', () => {
    renderDay('kid')
    expect(screen.getAllByTestId('focus-portion').map(el => el.textContent)).toEqual(['Kid: ½ serv = 250 kcal'])
    expect(screen.getByText('250 kcal')).toBeTruthy()
  })

  it('labels the small rings E, P, C and F', () => {
    const { container } = renderDay('adult')
    const letters = [...container.querySelectorAll('svg[width="20"] text')].map(el => el.textContent)
    expect(letters.slice(0, 4)).toEqual(['E', 'P', 'C', 'F'])
  })

  it('offers "Suggest alternative" on a meal the planner did not choose', () => {
    const onSuggestAlternative = vi.fn()
    renderDay('adult', onSuggestAlternative)
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Dinner' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Suggest alternative' }))
    expect(onSuggestAlternative).toHaveBeenCalledWith('Dinner')
  })
})

describe('DayCard courses', () => {
  it("opens a course's recipe when its name is tapped", () => {
    const onViewCourse = vi.fn()
    const borscht = { id: 'side-1', plan_id: 'p', day_index: 0, slot_name: 'Dinner', description: 'Vegetarian Borscht', calories: 300, protein_g: 10, carbs_g: 40, fat_g: 10, recipe_id: 'r-borscht' }
    render(
      <DayCard
        dayIndex={0}
        weekStart="2026-11-30"
        slots={[slot('Dinner')]}
        memberTarget={target}
        currentUserId="adult"
        slotSuggestions={new Map([['Dinner', portions({ adult: 1 }, 'adult')]])}
        slotSides={[borscht] as never}
        onViewCourse={onViewCourse}
        onAssignSlot={vi.fn()}
        onClearSlot={vi.fn()}
        onSwapSlot={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'View recipe for Vegetarian Borscht' }))
    expect(onViewCourse).toHaveBeenCalledWith(expect.objectContaining({ recipe_id: 'r-borscht' }))
  })
})
