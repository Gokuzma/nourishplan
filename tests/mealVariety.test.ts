import { describe, it, expect } from 'vitest'
import {
  cuisineOf, mainProtein, mealKindOf, plannedMealTypes, varietyClash, variedFirst, varySameness, type MealKind,
} from '../supabase/functions/_shared/mealVariety'
import { fitToBudget } from '../supabase/functions/_shared/budgetFit'
import { fitToProtein } from '../supabase/functions/_shared/proteinFit'
import { dishKind } from '../supabase/functions/_shared/dishKind'
import { readyMealSlotsFor } from '../supabase/functions/_shared/houseFood'

const ing = (ingredient_name: string, quantity_grams: number) => ({ ingredient_name, quantity_grams })

describe('mainProtein', () => {
  it('names the meat a recipe is built on', () => {
    expect(mainProtein([ing('Boneless Skinless Chicken Thighs', 600), ing('Broccoli', 300)], 4)).toBe('chicken')
    expect(mainProtein([ing('Ground beef', 450), ing('Bacon', 100)], 4)).toBe('beef')
    expect(mainProtein([ing('Shrimp, peeled', 300), ing('Spaghetti', 300)], 3)).toBe('shellfish')
    expect(mainProtein([ing('Turkey bacon', 200)], 2)).toBe('turkey')
  })

  it('does not count broth, sauces or a garnish as the meat', () => {
    expect(mainProtein([ing('Chicken broth', 900), ing('Lentils', 300)], 4)).toBeNull()
    expect(mainProtein([ing('Fish sauce', 30), ing('Oyster sauce', 40), ing('Tofu', 400)], 4)).toBeNull()
    expect(mainProtein([ing('Bacon', 40), ing('Potatoes', 800)], 4)).toBeNull()
    expect(mainProtein([], 4)).toBeNull()
  })
})

describe('cuisineOf and the stir fry limit', () => {
  it('reads the cuisine from the name', () => {
    expect(cuisineOf('Crispy Thai Basil Chicken Stir-Fry with Rice')).toBe('Thai')
    expect(cuisineOf('Thai Red Chicken Drumstick Curry with Rice')).toBe('Thai')
    expect(cuisineOf('Beef Tacos with Fresh Toppings')).toBe('Mexican')
    expect(cuisineOf('Chicken & Veggie Stir-Fry')).toBeNull()
  })

  it('allows one stir fry a week', () => {
    expect(dishKind('Chicken & Veggie Stir-Fry')).toEqual({ kind: 'stir fry', limit: 1 })
  })
})

describe('plannedMealTypes', () => {
  it('keeps a dip filed under snacks out of lunch and dinner', () => {
    expect(plannedMealTypes('Homestyle Ranch Dressing & Dip with Veggie Platter', ['Snacks', 'Lunch'])).toEqual(['Snacks'])
  })

  it('leaves real meals as they are', () => {
    expect(plannedMealTypes('Besan Vegetable Fritters with Yogurt Dip', ['Lunch', 'Snacks'])).toEqual(['Lunch', 'Snacks'])
    expect(plannedMealTypes('Beef and Oyster Sauce', ['Dinner'])).toEqual(['Dinner'])
    expect(plannedMealTypes('Anything', null)).toEqual([])
  })
})

describe('readyMealSlotsFor', () => {
  it('plans a breakfast food saved without its meals at breakfast, not lunch', () => {
    const item = { eat_as_is: false, is_ready_meal: true, is_leftover: false, ready_meal_slots: null }
    expect(readyMealSlotsFor({ ...item, food_name: 'Instant Oatmeal, Regular' })).toEqual(['Breakfast'])
    expect(readyMealSlotsFor({ ...item, food_name: 'Chili Classique with Beans' })).toEqual(['Lunch', 'Dinner'])
  })
})

const kinds: Record<string, MealKind> = {
  stirfry: mealKindOf({ name: 'Chicken & Veggie Stir-Fry', servings: 4, recipe_ingredients: [ing('Chicken breast', 500)] }),
  thaiBasil: mealKindOf({ name: 'Crispy Thai Basil Chicken Stir-Fry with Rice', servings: 4, recipe_ingredients: [ing('Chicken thighs', 500)] }),
  thaiCurry: mealKindOf({ name: 'Thai Red Chicken Drumstick Curry with Rice', servings: 5, recipe_ingredients: [ing('Chicken drumsticks', 900)] }),
  honeyChicken: mealKindOf({ name: 'Honey Garlic Chicken', servings: 4, recipe_ingredients: [ing('Chicken thighs', 600)] }),
  lemonChicken: mealKindOf({ name: 'One Pan Lemon Chicken and Potatoes', servings: 4, recipe_ingredients: [ing('Chicken thighs', 600)] }),
  stew: mealKindOf({ name: 'Slow Cooker Beef Stew', servings: 6, recipe_ingredients: [ing('Stewing beef', 900)] }),
  tacos: mealKindOf({ name: 'Beef Tacos with Fresh Toppings', servings: 4, recipe_ingredients: [ing('Ground beef', 450)] }),
  chops: mealKindOf({ name: 'Sour Cherry Glazed Pork Chops', servings: 4, recipe_ingredients: [ing('Pork chops', 700)] }),
  salmon: mealKindOf({ name: 'Baked Salmon with Roasted Vegetables', servings: 4, recipe_ingredients: [ing('Salmon fillets', 600)] }),
  lentils: mealKindOf({ name: 'Lentils with Creamy Mushroom Gravy', servings: 4, recipe_ingredients: [ing('Lentils', 300)] }),
  quesadilla: mealKindOf({ name: 'Ham and Cheese Quesadilla', servings: 2, recipe_ingredients: [ing('Ham', 100)] }),
}
const dinners = [0, 1, 2, 3, 4].map((day) => ({ key: `${day}|Dinner`, day_index: day, slot_name: 'Dinner' }))
const lunches = [0, 1, 2, 3, 4].map((day) => ({ key: `${day}|Lunch`, day_index: day, slot_name: 'Lunch' }))
const checker = (decided: { day_index: number; slot_name: string; recipe_id: string }[] = []) =>
  varietyClash({ kindOf: (id) => kinds[id], meals: [...dinners, ...lunches], decided })
const week = (entries: Record<string, string>) => new Map<string, string | null>(Object.entries(entries))

describe('varietyClash', () => {
  it('refuses the same meat two nights running', () => {
    const clash = checker()
    expect(clash('1|Dinner', 'honeyChicken', week({ '0|Dinner': 'lemonChicken' }))).toBe('chicken is dinner the night before or after')
    expect(clash('2|Dinner', 'honeyChicken', week({ '0|Dinner': 'lemonChicken' }))).toBeNull()
  })

  it('refuses a third dinner of the same meat in the week', () => {
    const clash = checker()
    const planned = week({ '0|Dinner': 'lemonChicken', '2|Dinner': 'honeyChicken' })
    expect(clash('4|Dinner', 'thaiCurry', planned)).toBe('chicken is already dinner twice this week')
    expect(clash('4|Dinner', 'stew', planned)).toBeNull()
  })

  it('counts meals already decided, and a lunch does not count as a dinner', () => {
    const clash = checker([{ day_index: 1, slot_name: 'Dinner', recipe_id: 'chops' }])
    expect(clash('2|Dinner', 'chops', week({}))).toBeNull() // the same recipe again is its leftovers
    expect(clash('0|Dinner', 'stew', week({ '1|Lunch': 'tacos' }))).toBeNull()
  })

  it('refuses the same cuisine twice in a row or more than twice', () => {
    const clash = checker()
    expect(clash('1|Dinner', 'thaiCurry', week({ '0|Lunch': 'thaiBasil' }))).toBeNull()
    expect(clash('0|Dinner', 'thaiCurry', week({ '0|Lunch': 'thaiBasil' }))).toBe('Thai food is on right before or after')
    expect(clash('4|Lunch', 'quesadilla', week({ '0|Lunch': 'tacos' }))).toBeNull()
  })

  it('refuses a second stir fry wherever it is', () => {
    const clash = checker()
    expect(clash('4|Dinner', 'stirfry', week({ '0|Lunch': 'thaiBasil' }))).toBe('stir fry is already on this week')
  })

  it('has nothing to say about a meal without meat, cuisine or dish', () => {
    expect(checker()('1|Dinner', 'lentils', week({ '0|Dinner': 'lentils2' }))).toBeNull()
  })
})

describe('varySameness', () => {
  const run = (planned: Record<string, string>, keep: string[] = [], pool = Object.keys(kinds)) => {
    const uses = new Map<string, number>()
    for (const id of Object.values(planned)) uses.set(id, (uses.get(id) ?? 0) + 1)
    return varySameness({
      meals: [...dinners, ...lunches].map((meal) => ({ ...meal, recipe_id: planned[meal.key] ?? null, keep: keep.includes(meal.key) })),
      clash: checker(),
      poolFor: () => pool,
      uses,
      preference: (id) => -Object.keys(kinds).indexOf(id),
    })
  }

  it('breaks up three chicken dinners in a row', () => {
    const planned = { '0|Dinner': 'stirfry', '1|Dinner': 'thaiBasil', '2|Dinner': 'thaiCurry' }
    const swaps = run(planned)
    const after: Record<string, string> = { ...planned }
    for (const swap of swaps) after[swap.key] = swap.to
    const proteins = [0, 1, 2].map((day) => kinds[after[`${day}|Dinner`]].protein)
    expect(proteins[0] === proteins[1] || proteins[1] === proteins[2]).toBe(false)
    expect(proteins.filter((protein) => protein === 'chicken').length).toBeLessThanOrEqual(2)
    expect(new Set(Object.values(after)).size).toBe(3)
  })

  it('never moves a kept meal, and leaves a clash alone when nothing varied is free', () => {
    const planned = { '0|Dinner': 'lemonChicken', '1|Dinner': 'honeyChicken' }
    expect(run(planned, ['0|Dinner', '1|Dinner'])).toEqual([])
    expect(run(planned, [], ['lemonChicken', 'honeyChicken', 'thaiCurry'])).toEqual([])
  })

  it('leaves a varied week alone', () => {
    expect(run({ '0|Dinner': 'lemonChicken', '1|Dinner': 'stew', '2|Dinner': 'chops', '3|Dinner': 'salmon', '4|Dinner': 'honeyChicken' })).toEqual([])
  })
})

describe('the fits keep the week varied', () => {
  const clash = checker()
  const slots = [
    { key: '0|Dinner', slot_name: 'Dinner', recipe_id: 'lemonChicken', swappable: false },
    { key: '1|Dinner', slot_name: 'Dinner', recipe_id: 'salmon', swappable: true },
  ]

  it('variedFirst falls back to every candidate when all would clash', () => {
    const planned = week({ '0|Dinner': 'lemonChicken' })
    expect(variedFirst(['honeyChicken', 'stew'], '1|Dinner', planned, clash)).toEqual(['stew'])
    expect(variedFirst(['honeyChicken', 'thaiCurry'], '1|Dinner', planned, clash)).toEqual(['honeyChicken', 'thaiCurry'])
    expect(variedFirst(['honeyChicken'], '1|Dinner', planned, undefined)).toEqual(['honeyChicken'])
  })

  it('the budget fit takes the dearer swap that is not chicken again', () => {
    const price: Record<string, number> = { lemonChicken: 5, salmon: 20, honeyChicken: 2, stew: 6 }
    const options = {
      slots, budget: 12, maxUsesPerRecipe: 2,
      costOf: (m: Map<string, string | null>) => [...m.values()].reduce((sum, id) => sum + (id ? price[id] : 0), 0),
      poolFor: () => ['honeyChicken', 'stew'],
    }
    expect(fitToBudget(options).swaps[0].to).toBe('honeyChicken')
    expect(fitToBudget({ ...options, clash }).swaps[0].to).toBe('stew')
  })

  it('the protein fit does the same', () => {
    const density: Record<string, number> = { lemonChicken: 5, salmon: 1, honeyChicken: 9, stew: 6 }
    const options = {
      slots, maxUsesPerRecipe: 2,
      shortfallOf: (m: Map<string, string | null>) => (m.get('1|Dinner') === 'salmon' ? 0.3 : 0),
      poolFor: () => ['honeyChicken', 'stew'],
      proteinDensity: (id: string) => density[id],
    }
    expect(fitToProtein(options).swaps[0].to).toBe('honeyChicken')
    expect(fitToProtein({ ...options, clash }).swaps[0].to).toBe('stew')
  })
})
