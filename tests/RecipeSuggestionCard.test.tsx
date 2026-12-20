import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import React from 'react'
import { RecipeSuggestionCard } from '../src/components/plan/RecipeSuggestionCard'

const suggestions = [
  { name: 'Lentil Soup', prepMinutes: 30, description: 'A pot of soup' },
  { name: 'Veggie Tacos', prepMinutes: 20, description: 'Quick tacos' },
]
const card = () => React.createElement(RecipeSuggestionCard, { suggestions, onAdd: async () => true })

describe('meal ideas on the plan', () => {
  beforeEach(() => localStorage.clear())

  it('folds out of the way with a tap and stays folded on the next visit', () => {
    render(card())
    expect(screen.getByText('Lentil Soup')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Meal ideas for this week' }))
    expect(screen.queryByText('Lentil Soup')).toBeNull()
    expect(screen.getByRole('button', { name: 'Meal ideas for this week · 2' })).toHaveAttribute('aria-expanded', 'false')
    cleanup()
    render(card())
    expect(screen.queryByText('Lentil Soup')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Meal ideas for this week · 2' }))
    expect(screen.getByText('Veggie Tacos')).toBeInTheDocument()
  })
})
