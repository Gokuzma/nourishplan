import { describe, expect, it } from 'vitest'
import { searchName, withoutRecipe } from '../src/utils/useUpRecipes'
import { usesStockItem } from '../supabase/functions/_shared/foodNames'
import { recipesUsingListed } from '../supabase/functions/_shared/shoppingList'

describe('usesStockItem', () => {
  it('matches the food under its brand or pack wording', () => {
    expect(usesStockItem('spinach', "Farmer's Market Spinach")).toBe(true)
    expect(usesStockItem('soy sauce', 'Soy Sauce')).toBe(true)
    expect(usesStockItem('sour cherries', 'Pitted Sour Cherries in Light Syrup')).toBe(true)
    expect(usesStockItem('cherries', 'Frozen Pitted Cherries')).toBe(true)
    expect(usesStockItem('tomato paste', 'Tomato Paste, No Salt Added')).toBe(true)
  })

  it('does not match another food', () => {
    expect(usesStockItem('butter', 'Natural Creamy Peanut Butter')).toBe(false)
    expect(usesStockItem('chicken', 'Chicken Broth')).toBe(false)
    expect(usesStockItem('ginger', 'Ground Ginger')).toBe(false)
    expect(usesStockItem(null, 'Spinach')).toBe(false)
  })
})

describe('withoutRecipe', () => {
  const item = (id: string, food_name: string, extra: Record<string, unknown> = {}) => ({ id, food_name, use_up: true, ...extra })
  const recipes = new Map([
    ['r1', ['fresh spinach', 'eggs']],
    ['r2', ['sour cherries', 'flour']],
  ])

  it('lists stock that no recipe calls for', () => {
    const items = [item('a', "Farmer's Market Spinach"), item('b', 'Sauerkraut'), item('c', 'Pitted Sour Cherries in Light Syrup')]
    expect(withoutRecipe(items, recipes).map(i => i.id)).toEqual(['b'])
  })

  it('leaves out leftovers, snacks, ready meals and what has run out, and lists a food once', () => {
    const items = [
      item('a', 'Sauerkraut', { quantity_remaining: 0 }),
      item('b', 'Haggis', { is_leftover: true }),
      item('c', 'Fruit Pops', { eat_as_is: true }),
      item('f', 'Kraft Dinner', { is_ready_meal: true }),
      item('d', 'Harissa'),
      item('e', 'harissa'),
    ]
    expect(withoutRecipe(items, recipes).map(i => i.id)).toEqual(['d'])
  })
})

describe('withoutRecipe, seasonings and baking supplies', () => {
  const item = (food_name: string, use_up = false) => ({ id: food_name, food_name, use_up })
  const listed = (items: ReturnType<typeof item>[], rack: string[] = []) => withoutRecipe(items, new Map([['r1', ['eggs']]]), rack).map(i => i.id)

  it('leaves them out: no recipe is needed for a jar of sumac', () => {
    expect(listed([item('Ground Sumac'), item('Mustard Seeds')], ['Ground Sumac', 'Mustard Seeds'])).toEqual([])
    expect(listed(['MSG', 'Kala Namak (Black Salt)', 'Pectin Crystals', 'Vegetable Glycerin, Food Grade', 'Agave Syrup, Blue, Organic', 'Honey Garlic Sauce pouch (from wings)'].map(name => item(name)))).toEqual([])
  })

  it('still lists foods, and a sauce marked to use up', () => {
    expect(listed([item('Tabouli Salad Mix'), item('Honey Ham'), item('Cranberries, frozen'), item('Malt Vinegar', true)], ['Table Salt'])).toEqual(['Tabouli Salad Mix', 'Honey Ham', 'Cranberries, frozen', 'Malt Vinegar'])
  })
})

describe('besan', () => {
  it('is chickpea flour, and no other flour', () => {
    for (const name of ['chickpea flour', 'Chickpea flour (besan)', 'gram flour', 'garbanzo bean flour', 'besan']) expect(usesStockItem(name, 'Besan (Gram Flour)')).toBe(true)
    expect(usesStockItem('besan', 'Chickpea Flour')).toBe(true)
    for (const name of ['all-purpose flour', 'flour', 'chickpeas', 'chickpea flour tortillas', 'almond flour']) expect(usesStockItem(name, 'Besan (Gram Flour)')).toBe(false)
  })
})

describe('searchName', () => {
  it('keeps the plain food', () => {
    expect(searchName('Pitted Sour Cherries in Light Syrup')).toBe('Pitted Sour Cherries')
    expect(searchName('Tomato Paste, No Salt Added')).toBe('Tomato Paste')
    expect(searchName('Haggis (homemade)')).toBe('Haggis')
  })
})

describe('recipesUsingListed with a matcher', () => {
  it('uses the matcher it is given', () => {
    const recipes = [{ id: 'r1', ingredient_names: ['spinach'] }]
    expect(recipesUsingListed(["farmer's market spinach"], recipes)).toEqual([])
    expect(recipesUsingListed(["farmer's market spinach"], recipes, 8, 3, (recipe, food) => recipe.ingredient_names.some(name => usesStockItem(name, food)))).toEqual(['r1'])
  })
})

describe('usesStockItem, looser wording', () => {
  it('matches what the cookbook calls these foods', () => {
    expect(usesStockItem('almond milk, unsweetened', 'Unsweetened Original Almond Milk')).toBe(true)
    expect(usesStockItem('sliced deli ham', 'Sliced Ham')).toBe(true)
    expect(usesStockItem('haggis', 'Haggis (homemade)')).toBe(true)
    expect(usesStockItem('pizza sauce', 'Pizza Sauce, Traditional (Pizza Squeeze)')).toBe(true)
  })

  it('still keeps different foods apart', () => {
    expect(usesStockItem('peanut butter', 'Butter')).toBe(false)
    expect(usesStockItem('sour cream', 'Whipping Cream')).toBe(false)
    expect(usesStockItem('cherry tomatoes', 'Frozen Pitted Cherries')).toBe(false)
    expect(usesStockItem('rice vinegar', 'Fish & Chip Malt Vinegar')).toBe(false)
    expect(usesStockItem('almond milk', 'Almonds')).toBe(false)
  })
})

describe('usesStockItem, a bare word', () => {
  it('does not take a generic one-word ingredient as a specific product', () => {
    expect(usesStockItem('Sauce, pasta, spaghetti or marinara, ready-to-serve', 'Worcestershire Sauce')).toBe(false)
    expect(usesStockItem('worcestershire sauce', 'Worcestershire Sauce')).toBe(true)
  })
})

describe('usesStockItem, pack wording', () => {
  it('leaves out how the food is sold or cut', () => {
    expect(usesStockItem('Greek yogurt', "President's Choice Plain Greek Yogurt 2% M.F")).toBe(true)
    expect(usesStockItem('3.25% Homogenized Milk', 'Lactose Free 2% Milk')).toBe(true)
    expect(usesStockItem('penne', 'Penne Rigate')).toBe(true)
    expect(usesStockItem('oregano', 'Oregano Rubbed')).toBe(true)
    expect(usesStockItem('Dill', 'Dill Weed')).toBe(true)
    expect(usesStockItem('olives', 'Sliced Ripe Olives')).toBe(true)
    expect(usesStockItem('fresh squeezed orange juice', 'Orange Juice, No Pulp')).toBe(true)
    expect(usesStockItem('peaches', 'Sliced Peaches in Light Syrup')).toBe(true)
  })

  it('still keeps different foods apart', () => {
    expect(usesStockItem('almond milk, unsweetened', 'Lactose Free 2% Milk')).toBe(false)
    expect(usesStockItem('mustard', 'Ground Mustard')).toBe(false)
    expect(usesStockItem('pecans', 'Maple Pecans (homemade)')).toBe(false)
    expect(usesStockItem('tahini', 'Tahini Sauce with Herbs')).toBe(false)
  })
})

describe('usesStockItem, what the pack leaves out or adds', () => {
  it('knows a barista carton is that milk', () => {
    expect(usesStockItem('Barista Soy Milk', 'Barista Soy')).toBe(true)
    expect(usesStockItem('Barista Soy Milk, cold', 'Barista Soy')).toBe(true)
    expect(usesStockItem('soy milk', 'Barista Soy')).toBe(true)
    expect(usesStockItem('soy sauce', 'Barista Soy')).toBe(false)
    expect(usesStockItem('milk', 'Barista Soy')).toBe(false)
    expect(usesStockItem('oat milk', 'Barista Soy')).toBe(false)
  })

  it('knows a pasta by its shape', () => {
    expect(usesStockItem('fusilli pasta, dry', 'Fusilli')).toBe(true)
    expect(usesStockItem('penne pasta', 'Fusilli')).toBe(false)
    expect(usesStockItem('spaghetti pasta sauce', 'Spaghetti')).toBe(false)
  })

  it('knows bouillon makes the broth', () => {
    expect(usesStockItem('vegetable broth', 'Vegetable Bouillon (cubes)')).toBe(true)
    expect(usesStockItem('Vegetable Bouillon Cubes', 'Vegetable Bouillon (cubes)')).toBe(true)
    expect(usesStockItem('beef broth', 'Vegetable Bouillon (cubes)')).toBe(false)
    expect(usesStockItem('vegetable oil', 'Vegetable Bouillon (cubes)')).toBe(false)
  })

  it('leaves out pack sizes, chunks and where vinegar is from', () => {
    expect(usesStockItem('Mixed Sweet Peppers', 'Naturally Imperfect Mixed Sweet Peppers 2.5lb Bag')).toBe(true)
    expect(usesStockItem('butternut squash', 'Butternut Squash Chunks, frozen')).toBe(true)
    expect(usesStockItem('spaghetti squash', 'Butternut Squash Chunks, frozen')).toBe(false)
    expect(usesStockItem('balsamic vinegar', 'Balsamic Vinegar of Modena')).toBe(true)
    expect(usesStockItem('rice vinegar', 'Balsamic Vinegar of Modena')).toBe(false)
    expect(usesStockItem('vinegar', 'Balsamic Vinegar of Modena')).toBe(false)
    expect(usesStockItem('pepper', 'Naturally Imperfect Mixed Sweet Peppers 2.5lb Bag')).toBe(false)
  })
})

describe('usesStockItem, one food under two names', () => {
  it.each([
    ['ground chipotle chile', 'Chipotle Powder'],
    ['cardamom seeds, green', 'Green Cardamom'],
    ['light corn syrup', 'Corn Syrup, Lily White'],
    ['pancake mix', 'Buttermilk Protein Pancake Mix'],
    ['Spray Oil', 'Canola Oil Cooking Spray'],
    ['Graham Wafer Crumbs', 'Graham Crackers'],
    ['Healthy Crunch Super Hero Trail Mix', 'Fruit & Seed Mix, Super Hero'],
    ['dry pasta', 'Elicoidali'],
    ['low sodium chicken broth', 'Organic Roasted Chicken Base, Reduced Sodium'],
    ['pure maple syrup', 'Sugar Free Syrup'],
    ['ranch dressing', 'Ranch Dip pouch (from wings)'],
    ['Homestyle Ranch Dressing & Dip', 'Ranch Dip pouch (from wings)'],
    ['honey garlic sauce', 'Honey Garlic Sauce pouch (from wings)'],
    ['plum sauce', 'Plum Sauce pouches'],
  ])('%s is %s', (ingredient, product) => {
    expect(usesStockItem(ingredient, product)).toBe(true)
  })

  it.each([
    ['chipotle chiles in adobo', 'Chipotle Powder'],
    ['Ground Cardamom', 'Green Cardamom'],
    ['maple syrup', 'Corn Syrup, Lily White'],
    ['maple syrup', 'Chocolate Syrup'],
    ['ranch dressing mix', 'Ranch Dip pouch (from wings)'],
    ['Thousand Island dressing', 'Ranch Dip pouch (from wings)'],
    ['chicken wings', 'Ranch Dip pouch (from wings)'],
    ['garlic sauce', 'Honey Garlic Sauce pouch (from wings)'],
    ['honey', 'Honey Garlic Sauce pouch (from wings)'],
    ['light corn syrup', 'Sugar Free Syrup'],
    ['sugar free syrup', 'Maple Syrup, 100% Pure, Grade A Amber'],
    ['dark corn syrup', 'Corn Syrup, Lily White'],
    ['pancake mix', 'Hunter Gravy Mix'],
    ['Canola Oil', 'Canola Oil Cooking Spray'],
    ['Rice crackers', 'Graham Crackers'],
    ['Trail Mix, Dark Chocolatey Cranberry', 'Fruit & Seed Mix, Super Hero'],
    ['Lasagna pasta', 'Elicoidali'],
    ['roasted garlic pasta sauce', 'Elicoidali'],
    ['dry pasta', 'Spaghetti Squash'],
    ['beef broth', 'Organic Roasted Chicken Base, Reduced Sodium'],
    ['chicken', 'Organic Roasted Chicken Base, Reduced Sodium'],
    ['Dried Cranberries', 'Cranberries, frozen'],
    ['Mustard', 'Ground Mustard'],
  ])('%s is not %s', (ingredient, product) => {
    expect(usesStockItem(ingredient, product)).toBe(false)
  })
})
