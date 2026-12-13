// Is a meal idea a dish the household can already make? The planner suggests
// ideas when the cookbook has no fit, and often suggests one it already has
// under another name ("Trail Mix" beside "Trail Mix with Dates", "Hummus &
// Veggie Sticks" beside "Hummus and Vegetable Sticks"). Such an idea is hidden.
// An idea that adds something the recipe lacks ("Greek Yogurt with Berries and
// Almonds" beside one with granola) is a new version, and stays.

import { stockName } from './foodNames.ts'
import { closeSwapsFor } from './foodSwaps.ts'

// Words about how a dish is served or described, not what is in it
const SERVING_WORDS = new Set([
  'with', 'and', 'or', 'the', 'a', 'an', 'of', 'on', 'in', 'for', 'to', 'topped',
  'simple', 'quick', 'easy', 'homemade', 'classic', 'healthy', 'basic',
  'plate', 'platter', 'stick', 'tray', 'board', 'cup', 'mixed', 'assorted', 'style',
  'big', 'batch', 'crudite', 'up', 'side', 'snack',
])

// Words that mean the same food
const SAME_WORD: Record<string, string> = {
  veggie: 'vegetable', veggies: 'vegetable', veg: 'vegetable', yoghurt: 'yogurt',
}

function plainWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** One food word as the planner knows it, a stand-in group taken as one food. */
function canonical(word: string): string {
  const single = stockName(SAME_WORD[word] ?? word)
  if (!single || single.includes(' ')) return single
  if (single.endsWith('berry')) return 'berry'
  const swaps = closeSwapsFor(single)
  return swaps.length > 0 ? [single, ...swaps].sort()[0] : single
}

/** The foods a dish's name (or an ingredient's) names, as planner foods. */
export function dishWords(text: string): Set<string> {
  const words = new Set<string>()
  for (const word of plainWords(text)) {
    if (SERVING_WORDS.has(word)) continue
    const food = canonical(word)
    if (food && !SERVING_WORDS.has(food)) words.add(food)
  }
  return words
}

export interface CookbookRecipe {
  name: string
  ingredients: string[]
}

/**
 * True when the recipe is this idea already: one name is the other's with
 * words left out, and everything the idea names is in the recipe, by its name
 * or its ingredients, allowing the planner's stand-ins.
 */
export function ideaCoveredBy(ideaName: string, recipe: CookbookRecipe): boolean {
  const idea = dishWords(ideaName)
  const named = dishWords(recipe.name)
  if (idea.size === 0 || named.size === 0) return false
  const related = [...named].every(word => idea.has(word)) || [...idea].every(word => named.has(word))
  if (!related) return false
  const has = new Set(named)
  for (const ingredient of recipe.ingredients) for (const word of dishWords(ingredient)) has.add(word)
  return [...idea].every(word => has.has(word))
}

/** The recipe in the cookbook that this idea already is, if any. */
export function recipeForIdea<T extends CookbookRecipe>(ideaName: string, recipes: T[]): T | undefined {
  return recipes.find(recipe => ideaCoveredBy(ideaName, recipe))
}

/** The meals an idea can be for, in the order the Recipes page lists them. */
export const IDEA_MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']

/** The meal an idea is most likely for, from its name (ideas saved without one). */
export function guessIdeaMeal(name: string): string {
  if (/overnight oats|oatmeal|parfait|scrambl|omelet|shakshuka|smoothie|toast with avocado|pancake|waffle|breakfast/i.test(name)) return 'Breakfast'
  if (/hummus|trail mix|mixed nuts|nuts and|apple slices|vegetable sticks|veggie sticks|crudit|crackers|cottage cheese|edamame|greek yogurt with|hard-boiled|rice cakes|string cheese|granola & fruit|roll-ups|snack/i.test(name)) return 'Snacks'
  if (/big-batch/i.test(name)) return 'Dinner'
  if (/ramen|bowl|wrap|sandwich|salad|soup|lunch/i.test(name)) return 'Lunch'
  return 'Dinner'
}
