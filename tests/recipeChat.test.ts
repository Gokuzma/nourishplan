import { describe, it, expect } from 'vitest'
import { recipeChatHistory } from '../supabase/functions/_shared/recipeChat'
import type { ProposedRecipe } from '../supabase/functions/_shared/recipeProposals'

function draft(name: string): ProposedRecipe {
  return {
    name,
    slot: 'Dinner',
    servings: 4,
    instructions: '1. Cook.',
    description: '',
    ingredients: [{ name: 'Rice', quantity_grams: 200, display_amount: 1, display_unit: 'cup', calories_per_100g: 360, protein_per_100g: 7, fat_per_100g: 1, carbs_per_100g: 79 }],
  }
}

describe('recipeChatHistory', () => {
  it('gives nothing for an empty conversation', () => {
    expect(recipeChatHistory([])).toEqual({ turns: [], latestDrafts: [] })
  })

  it('sends a past assistant turn as its words and the names of its drafts only', () => {
    const { turns } = recipeChatHistory([
      { role: 'user', content: 'Two dinners please', recipes: [] },
      { role: 'assistant', content: 'Here are two.', recipes: [draft('Fried Rice'), draft('Bean Chili')] },
    ])
    expect(turns).toEqual([
      { role: 'user', content: 'Two dinners please' },
      { role: 'assistant', content: 'Here are two.\n(Drafts shown with this reply: Fried Rice; Bean Chili)' },
    ])
    expect(JSON.stringify(turns)).not.toContain('quantity_grams')
  })

  it('returns the most recent drafts in full, written with meal_types as the model writes them', () => {
    const { latestDrafts } = recipeChatHistory([
      { role: 'user', content: 'A dinner', recipes: [] },
      { role: 'assistant', content: 'First.', recipes: [draft('Fried Rice')] },
      { role: 'user', content: 'Another', recipes: [] },
      { role: 'assistant', content: 'Second.', recipes: [draft('Bean Chili')] },
      { role: 'user', content: 'How long does it keep?', recipes: [] },
      { role: 'assistant', content: 'Three days.', recipes: [] },
    ])
    expect(latestDrafts).toHaveLength(1)
    expect(latestDrafts[0]).toMatchObject({ name: 'Bean Chili', meal_types: ['Dinner'], instructions: '1. Cook.' })
    expect(latestDrafts[0]).not.toHaveProperty('slot')
    expect((latestDrafts[0] as ProposedRecipe).ingredients[0].quantity_grams).toBe(200)
  })

  it('starts with the person: a leading assistant turn is left out but its drafts still count', () => {
    const { turns, latestDrafts } = recipeChatHistory([
      { role: 'assistant', content: 'Here is one.', recipes: [draft('Fried Rice')] },
      { role: 'user', content: 'No mushrooms', recipes: [] },
    ])
    expect(turns).toEqual([{ role: 'user', content: 'No mushrooms' }])
    expect(latestDrafts).toHaveLength(1)
  })

  it('joins two turns in a row from the same side', () => {
    const { turns } = recipeChatHistory([
      { role: 'user', content: 'A dinner', recipes: null },
      { role: 'user', content: 'With rice', recipes: null },
    ])
    expect(turns).toEqual([{ role: 'user', content: 'A dinner\nWith rice' }])
  })
})
