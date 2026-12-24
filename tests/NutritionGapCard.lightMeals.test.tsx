import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NutritionGapCard } from '../src/components/plan/NutritionGapCard'

describe('NutritionGapCard: light meals', () => {
  const borscht = { dayIndex: 2, slotName: 'Dinner', mealName: 'Vegetarian Borscht', calories: 243, wanted: 714 }

  it('names a light meal with its day and how far it falls short, though nobody is short over the week', () => {
    render(<NutritionGapCard gaps={[]} lightMeals={[borscht]} weekStart="2026-12-21" />)
    fireEvent.click(screen.getByRole('button', { name: /1 light meal this week/ }))
    expect(screen.getByText('Wednesday dinner: Vegetarian Borscht')).toBeInTheDocument()
    expect(screen.getByText('243 of 714 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Add a side on the meal’s card, or a snack/)).toBeInTheDocument()
  })

  it('shows nothing with nothing to say', () => {
    const { container } = render(<NutritionGapCard gaps={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
