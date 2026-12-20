import { describe, it, expect } from 'vitest'
import { missingStandIns } from './houseStandIns'
import { buildStock } from '../../supabase/functions/_shared/planBudget'

const food = (ingredient_name: string, quantity_grams = 100) => ({ id: ingredient_name, ingredient_type: 'food' as const, ingredient_id: null as unknown as string, ingredient_name, quantity_grams })
const inHouse = (food_name: string, grams = 2000) => ({ food_id: null, food_name, quantity_remaining: grams, unit: 'g' })

describe('missingStandIns', () => {
  const stock = () => buildStock([inHouse('Yellow Onions, 3 lb Bag'), inHouse('Organic Black Beans'), inHouse('Dark Red Kidney Beans'), inHouse('Carrots')])

  it('gives a meal the close stand-ins the house has, named as its own recipe words the ingredient', () => {
    const meals = [
      { recipe_id: 'borscht', scale: 1, ingredients: [food('White Onion, chopped'), food('Carrots'), food('beets')] },
      { recipe_id: 'chili', scale: 1, ingredients: [food('white onion'), food('light red kidney beans')] },
    ]
    expect(missingStandIns(meals, stock(), new Set())).toEqual([
      { recipe_id: 'borscht', ingredient_name: 'White Onion, chopped', with_name: 'Yellow Onions, 3 lb Bag' },
      { recipe_id: 'chili', ingredient_name: 'white onion', with_name: 'Yellow Onions, 3 lb Bag' },
      { recipe_id: 'chili', ingredient_name: 'light red kidney beans', with_name: 'Dark Red Kidney Beans' },
    ])
  })

  it('leaves an ingredient the recipe already has a change for this week, and a meal nobody is cooking', () => {
    const meals = [
      { recipe_id: 'borscht', scale: 1, ingredients: [food('White Onion, chopped')] },
      { recipe_id: 'chili', scale: 0, ingredients: [food('white onion')] },
    ]
    expect(missingStandIns(meals, stock(), new Set(['borscht|white onion, chopped']))).toEqual([])
  })

  it('makes no stand-in for a food the house has, or has nothing like', () => {
    const meals = [{ recipe_id: 'soup', scale: 1, ingredients: [food('Carrots'), food('beets')] }]
    expect(missingStandIns(meals, stock(), new Set())).toEqual([])
  })
})
