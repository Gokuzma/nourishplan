import { describe, it, expect } from 'vitest'
import { listedItemsUsed, recipesUsingListed } from '../supabase/functions/_shared/shoppingList'

const recipes = [
  { id: 'omelette', ingredient_names: ['Egg, whole, raw', 'Butter, salted'] },
  { id: 'parm', ingredient_names: ['Eggplant', 'Tomato sauce'] },
  { id: 'fried-rice', ingredient_names: ['Rice, white', 'large eggs', 'Soy sauce'] },
  { id: 'quiche', ingredient_names: ['eggs', 'Cream'] },
  { id: 'frittata', ingredient_names: ['Egg', 'Spinach'] },
  { id: 'curry', ingredient_names: ['Coconut milk', 'Chicken thigh'] },
]

describe('recipesUsingListed', () => {
  it('finds recipes that name a listed item, singular or plural, as a whole word', () => {
    expect(recipesUsingListed(['eggs'], recipes, 10)).toEqual(['omelette', 'fried-rice', 'quiche', 'frittata'])
  })

  it('takes at most a few recipes for each item, in the order given', () => {
    expect(recipesUsingListed(['eggs'], recipes, 2)).toEqual(['omelette', 'fried-rice'])
    expect(recipesUsingListed(['eggs', 'spinach'], recipes, 1)).toEqual(['omelette', 'frittata'])
  })

  it('returns nothing for things no recipe uses', () => {
    expect(recipesUsingListed(['toilet paper', 'dish soap'], recipes)).toEqual([])
    expect(recipesUsingListed([], recipes)).toEqual([])
  })
})

describe('listedItemsUsed', () => {
  it('counts the planned meals that use each listed item and leaves out the unused', () => {
    const planned = [recipes[0], recipes[0], recipes[5], recipes[1]]
    expect(listedItemsUsed(['eggs', 'coconut milk', 'toilet paper'], planned)).toEqual([
      { name: 'eggs', meals: 2 },
      { name: 'coconut milk', meals: 1 },
    ])
  })
})
