import { getLowStockStaples, convertToGrams, gramsOfOne, itemGrams, type GramsEach } from './inventory'
import { getReferencePriceForIngredient } from './referencePrices'
import type { InventoryItem, FoodPrice, ReferenceFoodPrice } from '../types/database'
import { fallbackCostPer100g, isFreeIngredient, typicalCostPer100g } from '../../supabase/functions/_shared/planBudget'
import { basicCovering, bouillonKind, brothKind, brothPerBouillonGram, isListedProductOf, isSameProduct, standInsAmong, stockName, takesBroth } from '../../supabase/functions/_shared/foodNames'
import { SHOPPING_COUNT_UNITS } from './ingredientDisplay'

const MAX_RECIPE_DEPTH = 5

export const STORE_CATEGORIES = [
  'Produce',
  'Dairy',
  'Meat & Seafood',
  'Bakery',
  'Pantry/Dry Goods',
  'Frozen',
  'Beverages',
  'Condiments & Spices',
  'Snacks',
  'Household',
  'Pharmacy',
  'Other',
] as const

/** Things bought with the groceries that are not food: dish soap, paper towels.
 *  They count towards the budget; they are never planned with or put in the inventory. */
export const NON_FOOD_CATEGORY = 'Household'
/** Toothpaste, vitamins, bandages: in the budget like Household, and never food either. */
export const PHARMACY_CATEGORY = 'Pharmacy'

export function isNonFoodCategory(category: string | null | undefined): boolean {
  return category === NON_FOOD_CATEGORY || category === PHARMACY_CATEGORY
}

export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  // Checked before Household and the foods
  'Pharmacy': [
    'shampoo', 'conditioner', 'toothpaste', 'toothbrush', 'dental floss', 'mouthwash', 'deodorant', 'lotion', 'sunscreen', 'razor',
    'bandage', 'band-aid', 'vitamins', 'multivitamin', 'vitamin c', 'vitamin d', 'vitamin b', 'supplement', 'medicine', 'medicated', 'tylenol', 'advil', 'ibuprofen', 'acetaminophen',
    'cough', 'allergy', 'antacid', 'ointment', 'wart remover', 'tampon', 'menstrual', 'contact lens', 'lip balm',
  ],
  // Checked first, so "dish soap" is not filed under a food
  'Household': [
    'dish soap', 'soap', 'detergent', 'dishwasher', 'paper towel', 'toilet paper', 'tissue', 'napkin',
    'garbage bag', 'trash bag', 'compost bag', 'ziploc', 'plastic wrap', 'foil', 'parchment', 'wax paper',
    'sponge', 'cleaner', 'bleach', 'disinfect', 'laundry', 'fabric softener', 'dryer sheet',
    'diaper', 'wipes', 'battery', 'batteries', 'light bulb', 'candle', 'cat litter', 'pet food', 'dog food', 'cat food',
    'pet treat', 'dog treat', 'cat treat', 'dog chew', 'dog biscuit', 'dog bone', 'dog delights', 'rawhide', 'for dogs', 'for cats', 'puppy', 'kitten',
  ],
  'Produce': [
    'apple', 'banana', 'orange', 'tomato', 'lettuce', 'spinach', 'carrot', 'onion',
    'garlic', 'broccoli', 'cucumber', 'pepper', 'potato', 'mushroom', 'zucchini',
    'celery', 'avocado', 'lemon', 'lime', 'grape', 'berry', 'berries', 'kale',
    'cabbage', 'cauliflower', 'asparagus', 'eggplant', 'squash', 'sweet potato',
    'mango', 'pineapple', 'watermelon', 'melon', 'peach', 'pear', 'plum', 'cherry',
    'corn', 'peas', 'bean', 'herbs', 'basil', 'parsley', 'cilantro', 'ginger',
  ],
  'Dairy': [
    'milk', 'cheese', 'yogurt', 'butter', 'cream', 'sour cream', 'cream cheese',
    'cottage cheese', 'mozzarella', 'cheddar', 'parmesan', 'brie', 'ricotta',
    'ghee', 'kefir', 'half and half', 'whipped cream',
    // Eggs are shelved with the dairy. Not plain 'egg': that would catch egg noodles.
    'eggs', 'large egg', 'medium egg', 'egg white', 'egg yolk',
  ],
  'Meat & Seafood': [
    'chicken', 'beef', 'pork', 'turkey', 'lamb', 'bacon', 'ham', 'sausage',
    'salmon', 'tuna', 'shrimp', 'cod', 'tilapia', 'halibut', 'crab', 'lobster',
    'ground beef', 'steak', 'ribs', 'duck', 'veal', 'venison', 'bison', 'fish',
    'prawn', 'mussel', 'scallop', 'anchovy', 'sardine',
  ],
  'Bakery': [
    'bread', 'bun', 'roll', 'bagel', 'muffin', 'croissant', 'pita', 'tortilla',
    'baguette', 'sourdough', 'rye', 'whole wheat', 'cake', 'cookie', 'pastry',
    'doughnut', 'donut', 'scone', 'waffle', 'pancake',
  ],
  'Pantry/Dry Goods': [
    'rice', 'pasta', 'flour', 'sugar', 'salt', 'oil', 'olive oil', 'lentil',
    'chickpea', 'black bean', 'kidney bean', 'quinoa', 'oat', 'cereal', 'granola',
    'bread crumb', 'panko', 'cornstarch', 'baking soda', 'baking powder', 'yeast',
    'honey', 'syrup', 'vinegar', 'soy sauce', 'canned', 'broth', 'stock', 'soup',
    'tomato paste', 'coconut milk', 'dried', 'lentils', 'nuts', 'seeds', 'almond',
    'walnut', 'peanut', 'cashew', 'sunflower seed', 'flaxseed', 'chia',
  ],
  'Frozen': [
    'frozen', 'ice cream', 'gelato', 'sorbet', 'frozen peas', 'frozen corn',
    'frozen berries', 'frozen vegetables', 'frozen meals', 'fish sticks',
    'frozen pizza', 'ice', 'edamame',
  ],
  'Beverages': [
    'juice', 'water', 'coffee', 'tea', 'soda', 'cola', 'sparkling', 'kombucha',
    'smoothie', 'almond milk', 'oat milk', 'soy milk', 'coconut water', 'energy drink',
    'sports drink', 'wine', 'beer', 'alcohol',
  ],
  'Condiments & Spices': [
    'ketchup', 'mustard', 'mayonnaise', 'hot sauce', 'sriracha', 'salsa', 'pesto',
    'hummus', 'tahini', 'worcestershire', 'fish sauce', 'oyster sauce', 'hoisin',
    'pepper', 'paprika', 'cumin', 'oregano', 'thyme', 'rosemary', 'cinnamon',
    'turmeric', 'chili flakes', 'curry powder', 'spice', 'seasoning', 'sauce',
    'dressing', 'relish', 'jam', 'jelly', 'peanut butter', 'almond butter',
  ],
  'Snacks': [
    'chips', 'crackers', 'popcorn', 'pretzel', 'chocolate', 'candy', 'gummy',
    'protein bar', 'granola bar', 'trail mix', 'dried fruit', 'rice cake',
    'jerky', 'fruit snack', 'cheese string', 'string cheese', 'fruit leather', 'applesauce pouch', 'goldfish', 'cookie',
  ],
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AggregatedIngredient {
  food_id: string | null
  food_name: string
  total_grams: number
  // Set when every recipe asks for this food in the same buy-by-count unit
  // ('' = a count, e.g. eggs; 'can (796 ml)'); null otherwise.
  shop_unit?: string | null
  shop_amount?: number
}

export interface GroceryItemDraft {
  food_id: string | null
  food_name: string
  quantity_grams: number
  shop_unit?: string | null
  shop_amount?: number
  covered_grams?: number
  total_needed_grams?: number
  is_staple_restock?: boolean
}

// Internal recursive ingredient type
export interface RecipeIngredientNode {
  id: string
  ingredient_type: 'food' | 'recipe'
  ingredient_id: string
  quantity_grams: number
  ingredient_name?: string | null
  display_amount?: number | null
  display_unit?: string | null
  recipe_ingredients?: RecipeIngredientNode[]
}

export interface MealItemNode {
  id: string
  item_type: 'food' | 'recipe'
  item_id: string
  quantity_grams: number
  item_name?: string | null
  recipe_ingredients?: RecipeIngredientNode[]
}

export interface ResolvedSlot {
  meal_id: string | null
  meal_items: MealItemNode[]
  /** Share of the meal to buy; 1 (the default) is the recipe as written. See slotBuyScales. */
  scale?: number
}

export interface SlotTable {
  meal_id: string | null
  fill_source: string | null
  extra_portions: number
  /** Recipe servings to cook: the eaters' portions plus the extra portions and the
   *  servings for the freezer (see weekPortions). */
  servings: number
  /** Servings the slot's recipe makes as written; null when the meal is not a recipe. */
  recipeServings: number | null
}

/**
 * How many times each slot's recipe to buy, where 1 is the recipe as written:
 * the servings to cook over the servings the recipe makes. A meal cooked with
 * extra portions buys more, and the leftovers meal those portions feed buys
 * nothing of its own. Leftovers whose source no longer carries extra portions
 * (the source was changed by hand) are bought for their own eaters. A meal
 * that is not a recipe is taken to feed the whole household as written.
 */
export function slotBuyScales(slots: SlotTable[], householdSize: number): number[] {
  if (householdSize <= 0) return slots.map(() => 1)
  const cookedWithExtra = new Set(
    slots.filter(slot => slot.meal_id !== null && slot.extra_portions > 0).map(slot => slot.meal_id)
  )
  return slots.map(slot => {
    if (slot.fill_source === 'leftover' && cookedWithExtra.has(slot.meal_id)) return 0
    const makes = slot.recipeServings && slot.recipeServings > 0 ? slot.recipeServings : householdSize
    return slot.servings / makes
  })
}

/** An "Also making" entry of the plan that is still to be made. */
export interface ExtraToBuy {
  id: string
  recipe_id: string
  /** Times the recipe is made; 1 is the recipe as written. */
  batches: number
  /** The recipe's name, for saying what an ingredient on the list is for. */
  name?: string
}

/**
 * "Also making" entries as slots to buy for, so they are aggregated, checked
 * against the inventory and costed with the meals. One batch is the whole
 * recipe as written, so the scale on its ingredients is the batches. An entry
 * is bought for until it is ticked as made, whatever else was cooked that
 * week: its item carries the entry's own id, not the recipe's, so the
 * "already cooked this week" check on meals does not drop it.
 */
export function extraBuySlots(
  extras: ExtraToBuy[],
  ingredientsByRecipeId: Map<string, RecipeIngredientNode[]>
): ResolvedSlot[] {
  return extras.map(extra => ({
    meal_id: extra.id,
    scale: extra.batches,
    meal_items: [{
      id: extra.id,
      item_type: 'recipe' as const,
      item_id: extra.id,
      item_name: extra.name,
      quantity_grams: 0,
      recipe_ingredients: ingredientsByRecipeId.get(extra.recipe_id) ?? [],
    }],
  }))
}

/** A recipe added to go with a planned meal (a side dish, a dessert). */
export interface SideToBuy {
  id: string
  recipe_id: string
  /** People eating the meal it goes with; 0 when its slot holds no meal. */
  eaters: number
  /** Servings the recipe makes as written. */
  recipeServings: number | null
  /** The recipe's name, for saying what an ingredient on the list is for. */
  name?: string
}

/**
 * Recipes added to go with planned meals as slots to buy for, like the "Also
 * making" entries above. Everyone eating the meal gets one serving, so the
 * scale on the recipe's ingredients is the eaters over the servings the
 * recipe makes; a recipe with no servings set is bought once, as written.
 * Nobody eating the meal buys nothing. The item carries the row's own id, so
 * the "already cooked this week" check on meals does not drop it.
 */
export function sideBuySlots(
  sides: SideToBuy[],
  ingredientsByRecipeId: Map<string, RecipeIngredientNode[]>
): ResolvedSlot[] {
  return sides.map(side => ({
    meal_id: side.id,
    scale: side.recipeServings && side.recipeServings > 0
      ? side.eaters / side.recipeServings
      : side.eaters > 0 ? 1 : 0,
    meal_items: [{
      id: side.id,
      item_type: 'recipe' as const,
      item_id: side.id,
      item_name: side.name,
      quantity_grams: 0,
      recipe_ingredients: ingredientsByRecipeId.get(side.recipe_id) ?? [],
    }],
  }))
}

// ─── aggregateIngredients ────────────────────────────────────────────────────

/** The buy-by-count unit of one recipe ingredient, or null if it's bought by weight. */
export function shoppingUnitOf(ing: { display_amount?: number | null; display_unit?: string | null }): string | null {
  if (ing.display_unit == null || !ing.display_amount || ing.display_amount <= 0) return null
  const head = ing.display_unit.split(/[\s(,]/)[0]
  return SHOPPING_COUNT_UNITS.includes(head) ? ing.display_unit : null
}

/**
 * Traverses resolved slot data and aggregates all food ingredients by food_id.
 * - Skips slots with null meal_id
 * - Multiplies each slot's quantities by its `scale` (default 1); a scale of 0 skips the slot
 * - Skips recipe meal_items whose item_id is in cookedRecipeIds (already cooked this week)
 * - Handles nested recipe references up to MAX_RECIPE_DEPTH levels
 * - Aggregates by food_id; falls back to case-insensitive food_name when food_id is null
 */
// Words that only say how warm the water is: "cold water", "boiling water"
const WATER_WORDS = new Set(['water', 'cold', 'warm', 'hot', 'boiling', 'lukewarm', 'tap', 'ice', 'iced', 'filtered', 'room', 'temperature', 'very'])

/** Water from the tap, which is never bought: "water", "1 cup warm water". Coconut or sparkling water is. */
export function isTapWater(name: string | null | undefined): boolean {
  const words = (name ?? '').toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean)
  return words.includes('water') && words.every(word => WATER_WORDS.has(word))
}

export function aggregateIngredients(
  slots: ResolvedSlot[],
  cookedRecipeIds: Set<string>
): AggregatedIngredient[] {
  // Key: food_id ?? food_name.toLowerCase()
  const map = new Map<string, AggregatedIngredient>()

  function collectFromIngredients(ingredients: RecipeIngredientNode[], depth: number, scale: number): void {
    if (depth > MAX_RECIPE_DEPTH) {
      console.warn('[groceryGeneration] Max recipe nesting depth reached, stopping traversal')
      return
    }

    for (const ing of ingredients) {
      if (ing.ingredient_type === 'food') {
        const key = ing.ingredient_id ?? (ing.ingredient_name ?? '').toLowerCase()
        if (!key || isTapWater(ing.ingredient_name)) continue
        const existing = map.get(key)
        const unit = shoppingUnitOf(ing)
        if (existing) {
          existing.total_grams += ing.quantity_grams * scale
          if (unit !== null && existing.shop_unit === unit) {
            existing.shop_amount = (existing.shop_amount ?? 0) + ing.display_amount! * scale
          } else {
            existing.shop_unit = null
          }
        } else {
          map.set(key, {
            food_id: ing.ingredient_id || null,
            food_name: ing.ingredient_name ?? ing.ingredient_id,
            total_grams: ing.quantity_grams * scale,
            shop_unit: unit,
            shop_amount: unit !== null ? ing.display_amount! * scale : undefined,
          })
        }
      } else if (ing.ingredient_type === 'recipe') {
        if (ing.recipe_ingredients && ing.recipe_ingredients.length > 0) {
          collectFromIngredients(ing.recipe_ingredients, depth + 1, scale)
        }
      }
    }
  }

  for (const slot of slots) {
    if (slot.meal_id === null) continue
    const scale = slot.scale ?? 1
    if (scale <= 0) continue

    for (const item of slot.meal_items) {
      if (item.item_type === 'food') {
        // Ready meals (item_id "ready:<inventory id>") are already in the house.
        if (item.item_id?.startsWith('ready:')) continue
        const key = item.item_id ?? (item.item_name ?? '').toLowerCase()
        if (!key) continue
        const existing = map.get(key)
        if (existing) {
          existing.total_grams += item.quantity_grams * scale
          existing.shop_unit = null
        } else {
          map.set(key, {
            food_id: item.item_id || null,
            food_name: item.item_name ?? item.item_id,
            total_grams: item.quantity_grams * scale,
          })
        }
      } else if (item.item_type === 'recipe') {
        if (cookedRecipeIds.has(item.item_id)) continue

        if (item.recipe_ingredients && item.recipe_ingredients.length > 0) {
          collectFromIngredients(item.recipe_ingredients, 1, scale)
        }
      }
    }
  }

  return Array.from(map.values())
}

/** The key aggregateIngredients files a food under: its id, or its name in lower case. */
export function ingredientKey(foodId: string | null, foodName: string): string {
  return foodId ?? foodName.toLowerCase()
}

/**
 * The recipes each ingredient of the week is for, by ingredientKey: the names
 * of the planned recipes (and recipes inside them) that use it, each once, in
 * the order of the plan. Skips what aggregateIngredients skips.
 */
export function ingredientSources(slots: ResolvedSlot[], cookedRecipeIds: Set<string>): Map<string, string[]> {
  const sources = new Map<string, string[]>()

  function collect(ingredients: RecipeIngredientNode[], depth: number, recipeName: string): void {
    if (depth > MAX_RECIPE_DEPTH) return
    for (const ing of ingredients) {
      if (ing.ingredient_type === 'food') {
        const key = ing.ingredient_id ?? (ing.ingredient_name ?? '').toLowerCase()
        if (!key) continue
        const names = sources.get(key) ?? []
        if (!names.includes(recipeName)) names.push(recipeName)
        sources.set(key, names)
      } else if (ing.recipe_ingredients && ing.recipe_ingredients.length > 0) {
        collect(ing.recipe_ingredients, depth + 1, recipeName)
      }
    }
  }

  for (const slot of slots) {
    if (slot.meal_id === null || (slot.scale ?? 1) <= 0) continue
    for (const item of slot.meal_items) {
      if (item.item_type !== 'recipe' || cookedRecipeIds.has(item.item_id)) continue
      const recipeName = (item.item_name ?? '').trim()
      if (recipeName && item.recipe_ingredients) collect(item.recipe_ingredients, 1, recipeName)
    }
  }
  return sources
}

// ─── subtractInventory ───────────────────────────────────────────────────────

// Name matching lives in _shared so the planner agrees with the list
export { stockName, isListedProductOf }
// Foods a recipe can ask for by their plain name to mean any kind in the house
const ANY_KIND = new Set(['bread', 'tortilla', 'mix pancake'])

/**
 * Splits aggregated ingredients into needToBuy and alreadyHave lists
 * based on available inventory quantities.
 */
export function subtractInventory(
  ingredients: AggregatedIngredient[],
  inventoryItems: InventoryItem[],
  /** The weight of one item for foods kept by count, so 30 eggs count as stock. */
  gramsEach?: GramsEach,
  /** The basics the household always has (salt, the spice jars): one switched on is in the house, whatever the stock says. */
  basics: { name: string; on_hand: boolean }[] = [],
): { needToBuy: GroceryItemDraft[]; alreadyHave: GroceryItemDraft[] } {
  const needToBuy: GroceryItemDraft[] = []
  const alreadyHave: GroceryItemDraft[] = []

  // Grams left in each inventory item as ingredients claim it. Two recipes
  // naming the same food arrive as separate lines (AI recipes mint their own
  // ids), and each used to count the whole stock.
  const remaining = new Map<InventoryItem, number>()
  for (const item of inventoryItems) {
    if (item.removed_at !== null) continue
    const grams = itemGrams(item, gramsEach)
    if (grams !== null && grams > 0) remaining.set(item, grams)
  }
  const stockOf = (items: InventoryItem[]) =>
    items.reduce((sum, item) => sum + (remaining.get(item) ?? 0), 0)

  for (const ingredient of ingredients) {
    if (basicCovering(basics, ingredient.food_name)) {
      alreadyHave.push({
        food_id: ingredient.food_id,
        food_name: ingredient.food_name,
        quantity_grams: ingredient.total_grams,
        covered_grams: ingredient.total_grams,
        total_needed_grams: ingredient.total_grams,
        ...(ingredient.shop_unit != null && ingredient.shop_amount ? { shop_unit: ingredient.shop_unit, shop_amount: ingredient.shop_amount } : {}),
      })
      continue
    }
    // Match by food_id first; fall back to case-insensitive name so AI-imported
    // recipe ingredients (random UUIDs, never in inventory) still see the pantry.
    let matched = ingredient.food_id
      ? inventoryItems.filter(item => item.food_id === ingredient.food_id)
      : []
    if (stockOf(matched) === 0) {
      const nameLower = ingredient.food_name.toLowerCase()
      matched = inventoryItems.filter(item => item.food_name.toLowerCase() === nameLower)
    }
    // Then the same food under another wording ("whole milk", "3.25% Homogenized Milk")
    // Brackets only describe the pack: "Trail Mix (peanuts, almonds)" is the trail mix
    if (matched.length === 0) {
      const lessBrackets = (name: string) => stockName(name.replace(/\(.*?\)/g, ' '))
      const plain = stockName(ingredient.food_name)
      if (plain) matched = inventoryItems.filter(item => item.removed_at === null && (stockName(item.food_name) === plain || lessBrackets(item.food_name) === lessBrackets(ingredient.food_name)))
    }
    // A recipe that asks for any kind ("bread") uses whatever kind is in the house
    if (matched.length === 0 && ANY_KIND.has(stockName(ingredient.food_name))) {
      matched = inventoryItems.filter(item => item.removed_at === null &&
        (isListedProductOf(ingredient.food_name, item.food_name) || isListedProductOf(ingredient.food_name, item.food_name.split(',')[0])))
    }
    // The same food under a brand name ("lemon juice" is ReaLemon Lemon Juice), as the planner matches it
    // Also when what matched by name is not enough: 2 medium eggs left, and a tray of Gray Ridge Large Eggs
    const hasUnweighed = matched.some(item => item.removed_at === null && item.quantity_remaining > 0 && itemGrams(item, gramsEach) === null)
    if (stockOf(matched) < ingredient.total_grams && !hasUnweighed) {
      const branded = inventoryItems.filter(item => item.removed_at === null && !matched.includes(item) && isSameProduct(ingredient.food_name, item.food_name))
      if (branded.length > 0) matched = [...matched, ...branded]
      // Sugar free syrup for maple syrup, a dip pouch for the sauce: last, so the real one is used up first
      if (stockOf(matched) < ingredient.total_grams) {
        const standIns = standInsAmong(inventoryItems.filter(item => item.removed_at === null && !matched.includes(item)), ingredient.food_name)
        if (standIns.length > 0) matched = [...matched, ...standIns]
      }
    }
    // A jar or bag kept by count with no weight entered cannot be weighed
    // against a recipe. When the recipes ask by count too (4 cans), the counts
    // are compared; otherwise it is in the house and is taken to cover the need.
    const unweighed = matched.filter(item => item.removed_at === null && item.quantity_remaining > 0 && itemGrams(item, gramsEach) === null)
    let available = stockOf(matched)
    if (unweighed.length > 0) {
      const count = unweighed.reduce((sum, item) => sum + item.quantity_remaining, 0)
      // A weight of meat is not taken on trust from a count: 5 sausages may not be 900 g
      const byCount = ingredient.shop_unit != null && !!ingredient.shop_amount
      const share = byCount ? Math.min(1, count / ingredient.shop_amount!) : categorizeFoodName(ingredient.food_name) === 'Meat & Seafood' ? 0 : 1
      available = Math.min(ingredient.total_grams, available + ingredient.total_grams * share)
    }
    let toClaim = Math.min(available, ingredient.total_grams)
    for (const item of matched) {
      const left = remaining.get(item) ?? 0
      const take = Math.min(left, toClaim)
      remaining.set(item, left - take)
      toClaim -= take
    }

    // Bouillon makes broth, as the planner counts it: what the broth in the
    // house does not cover is made from the cubes or sachets of that kind,
    // each counted as the broth it makes with water
    const broth = brothKind(ingredient.food_name)
    if (broth && available < ingredient.total_grams) {
      for (const item of inventoryItems) {
        const kind = bouillonKind(item.food_name)
        if (item.removed_at !== null || kind === null || !takesBroth(ingredient.food_name, kind)) continue
        const left = remaining.get(item) ?? 0
        const makes = brothPerBouillonGram(gramsOfOne(item, gramsEach), item.food_name)
        const made = Math.min(left * makes, ingredient.total_grams - available)
        remaining.set(item, left - made / makes)
        available += made
      }
      // Nobody measures a cube to the gram: within a tenth of the broth is enough
      if (available >= ingredient.total_grams * 0.9) available = ingredient.total_grams
    }

    // Count-unit amount for a share of the grams (rounded up at display time).
    const shopShare = (grams: number) =>
      ingredient.shop_unit != null && ingredient.shop_amount
        ? { shop_unit: ingredient.shop_unit, shop_amount: ingredient.shop_amount * (grams / ingredient.total_grams) }
        : {}

    if (available === 0) {
      needToBuy.push({
        food_id: ingredient.food_id,
        food_name: ingredient.food_name,
        quantity_grams: ingredient.total_grams,
        ...shopShare(ingredient.total_grams),
      })
    } else if (available >= ingredient.total_grams) {
      alreadyHave.push({
        food_id: ingredient.food_id,
        food_name: ingredient.food_name,
        quantity_grams: ingredient.total_grams,
        covered_grams: ingredient.total_grams,
        total_needed_grams: ingredient.total_grams,
        ...shopShare(ingredient.total_grams),
      })
    } else {
      // Some in the house, not enough: one line to buy for what is short, which
      // says how much is in the house. A bag of berries is not bought as 34 g
      // beside a "have 200 g" line: the food is one thing to buy.
      const remainder = ingredient.total_grams - available
      needToBuy.push({
        food_id: ingredient.food_id,
        food_name: ingredient.food_name,
        quantity_grams: remainder,
        covered_grams: available,
        total_needed_grams: ingredient.total_grams,
        ...shopShare(remainder),
      })
    }
  }

  return { needToBuy, alreadyHave }
}

// ─── assignCategories ────────────────────────────────────────────────────────

/**
 * Classify a single food name against CATEGORY_KEYWORDS.
 * Returns 'Other' on no match. Used by manual-add flows that
 * don't go through the full assignCategories batch.
 */
const SNACKS_BEFORE_FOODS = ['cheese string', 'string cheese', 'granola bar', 'protein bar', 'fruit snack', 'fruit leather', 'rice cake', 'rice cracker', 'saltine', 'pickle chip', 'applesauce pouch']

// Names whose words would file them under the wrong food: 'garlic powder' is a
// spice and not produce, 'black beans' are dry goods, 'allspice' is not ice.
const SPECIFIC_BEFORE_FOODS: [string, string[]][] = [
  ['Condiments & Spices', [
    'seasoning', 'allspice', 'pie spice', 'masala', "za'atar", 'sumac', 'saffron', 'nutmeg', 'cardamom', 'whole cloves', 'ground cloves',
    'star anise', 'bay leaves', 'bay leaf', 'dill weed', 'fennel seed', 'herbes de provence', 'msg', 'dried basil', 'dried parsley',
    'garlic powder', 'onion powder', 'chili powder', 'chipotle powder', 'amchur', 'garlic, dried', 'ground ginger', 'ground pepper',
    'black pepper', 'white pepper', 'cayenne', 'szechuan pepper', 'lemon pepper', 'ground coriander', 'coriander seed', 'cumin seed',
    'mustard seed', 'curry paste', 'peanut butter', 'pickles', 'olives', 'butter chicken sauce',
  ]],
  ['Pantry/Dry Goods', [
    'noodle', 'couscous', 'spaghetti', 'rotini', 'macaroni', 'hominy', 'kraft dinner', 'popcorn', 'dried fruit', 'dried shiitake',
    'black bean', 'kidney bean', 'red beans', 'chickpea', 'diced tomatoes', 'evaporated milk', 'condensed', 'dates',
  ]],
  ['Beverages', ['almond milk', 'oat milk', 'soy milk']],
  ['Produce', ['brussels sprout', 'french fries']],
]

export function categorizeFoodName(name: string): string {
  const nameLower = name.toLowerCase()
  if (nameLower.trim() === 'egg') return 'Dairy'
  // Snacks named after a food (cheese strings, granola bars) are snacks first
  if (SNACKS_BEFORE_FOODS.some(kw => nameLower.includes(kw))) return 'Snacks'
  for (const [category, phrases] of SPECIFIC_BEFORE_FOODS) {
    if (phrases.some(phrase => nameLower.includes(phrase))) return category
  }
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => nameLower.includes(kw))) {
      return category
    }
  }
  return 'Other'
}

/**
 * Assigns a store category to each grocery item draft.
 * First checks previousItems for user overrides (category_source='user').
 * Falls back to keyword matching against CATEGORY_KEYWORDS.
 * Defaults to 'Other' with source='auto'.
 */
export function assignCategories(
  items: GroceryItemDraft[],
  previousItems: { food_id: string | null; food_name: string; category: string; category_source: string }[]
): (GroceryItemDraft & { category: string; category_source: 'auto' | 'user' })[] {
  return items.map(item => {
    // Check for user override in previousItems
    const userOverride = previousItems.find(
      p =>
        p.category_source === 'user' &&
        ((item.food_id !== null && p.food_id === item.food_id) ||
          p.food_name.toLowerCase() === item.food_name.toLowerCase())
    )

    if (userOverride) {
      return { ...item, category: userOverride.category, category_source: 'user' as const }
    }

    // Keyword matching
    const nameLower = item.food_name.toLowerCase()
    for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
      if (keywords.some(kw => nameLower.includes(kw))) {
        return { ...item, category, category_source: 'auto' as const }
      }
    }

    return { ...item, category: 'Other', category_source: 'auto' as const }
  })
}

// ─── formatDisplayQuantity ───────────────────────────────────────────────────

/**
 * Converts a gram/ml quantity to a human-readable display quantity and unit.
 * Quantities >= 1000 are converted to kg (or L for liquids).
 * Rounds to 1 decimal place when converting.
 */
export function formatDisplayQuantity(
  quantity_grams: number,
  isLiquid = false
): { display_quantity: number; display_unit: string } {
  if (quantity_grams >= 1000) {
    // Rounded up, as grams are: 1,245 g to buy is 1.3 kg, never 1.2
    const converted = Math.ceil(quantity_grams / 100 - 1e-6) / 10
    return {
      display_quantity: converted,
      display_unit: isLiquid ? 'L' : 'kg',
    }
  }
  // Scaling a recipe to the table leaves fractions; buy whole grams, rounded up.
  return {
    display_quantity: Math.ceil(quantity_grams - 1e-6),
    display_unit: isLiquid ? 'ml' : 'g',
  }
}

/**
 * Grocery list quantity and unit: whole cans/eggs when the recipes use a
 * buy-by-count unit (unit 'units' for a plain count), else g/kg.
 */
export function groceryQuantity(item: { quantity_grams: number; shop_unit?: string | null; shop_amount?: number }): { quantity: number; unit: string } {
  if (item.shop_unit != null && item.shop_amount && item.shop_amount > 0) {
    return { quantity: Math.ceil(item.shop_amount - 1e-6), unit: item.shop_unit === '' ? 'units' : item.shop_unit }
  }
  const { display_quantity, display_unit } = formatDisplayQuantity(item.quantity_grams)
  return { quantity: display_quantity, unit: display_unit }
}

/** A line of the list by what it is and how much: a "We have it" mark, or a line about to be written. */
export interface ListedAmount {
  food_id: string | null
  food_name: string
  quantity: number | null
  unit: string | null
}

/** An amount in grams or millilitres when its unit is one of those or their thousands; otherwise as it stands. */
function inSmallUnit(quantity: number, unit: string | null): { amount: number; unit: string } {
  const plain = (unit ?? '').trim().toLowerCase()
  if (plain === 'kg') return { amount: quantity * 1000, unit: 'g' }
  if (plain === 'l') return { amount: quantity * 1000, unit: 'ml' }
  return { amount: quantity, unit: plain }
}

/**
 * Whether a line to buy keeps the household's "We have it" when the list is
 * made again: the list it replaces had the same food marked, for at least as
 * much. A week that now needs more of it than was marked lists it to buy
 * again, since the mark was about the smaller amount.
 */
export function keepsHaveMark(line: ListedAmount, marks: ListedAmount[]): boolean {
  const name = line.food_name.trim().toLowerCase()
  return marks.some(mark => {
    const sameFood = (line.food_id != null && line.food_id === mark.food_id) || mark.food_name.trim().toLowerCase() === name
    if (!sameFood) return false
    if (line.quantity == null || mark.quantity == null) return line.quantity == null && mark.quantity == null
    const needed = inSmallUnit(line.quantity, line.unit)
    const had = inSmallUnit(mark.quantity, mark.unit)
    // A rounding step apart is the same amount
    return needed.unit === had.unit && needed.amount <= had.amount * 1.01
  })
}

/** "200 g in the house of 234 g": on a line to buy when some of it is in the house; null when none is. */
export function inHouseNote(item: Pick<GroceryItemDraft, 'quantity_grams' | 'covered_grams' | 'total_needed_grams' | 'shop_unit' | 'shop_amount'>): string | null {
  const covered = item.covered_grams ?? 0
  const total = item.total_needed_grams ?? 0
  if (covered <= 0 || total <= covered) return null
  if (item.shop_unit != null && item.shop_amount && item.shop_amount > 0 && item.quantity_grams > 0) {
    const perGram = item.shop_amount / item.quantity_grams
    const unit = item.shop_unit === '' ? '' : ` ${item.shop_unit}`
    const count = (grams: number) => Math.round(grams * perGram * 10) / 10
    return `${count(covered)}${unit} in the house of ${count(total)}${unit}`
  }
  const shown = (grams: number) => {
    const { display_quantity, display_unit } = formatDisplayQuantity(grams)
    return `${display_quantity} ${display_unit}`
  }
  return `${shown(covered)} in the house of ${shown(total)}`
}

// ─── addRestockStaples ───────────────────────────────────────────────────────

/**
 * Returns low-stock staple items as GroceryItemDraft entries for restock.
 * Filters out staples whose food_id is already in existingFoodIds.
 */
export function addRestockStaples(
  existingFoodIds: Set<string>,
  inventoryItems: InventoryItem[]
): GroceryItemDraft[] {
  const lowStockStaples = getLowStockStaples(inventoryItems, 100)

  return lowStockStaples
    .filter(item => item.food_id === null || !existingFoodIds.has(item.food_id))
    .map(item => ({
      food_id: item.food_id,
      food_name: item.food_name,
      quantity_grams: 0,
      is_staple_restock: true,
    }))
}

// ─── computeItemCost ─────────────────────────────────────────────────────────

/**
 * Computes estimated cost for a grocery item based on food_prices.
 * Matches by food_id first, then by name — AI-generated recipes mint a new
 * ingredient_id every generation, so a saved price would otherwise never
 * match again (mirrors the subtractInventory name fallback).
 * Returns null if no price found.
 */
/**
 * What buying an amount costs at a store: whole packs, as a 312 g bag of
 * spinach is bought whole for 210 g (one lemon for the juice of part of one).
 * Food sold by weight ("per kg") and prices with no pack cost by the gram.
 */
export function wholePacksCost(grams: number, price: Pick<FoodPrice, 'cost_per_100g' | 'pack_price' | 'pack_size'>): number {
  const perGram = Number(price.cost_per_100g) / 100
  const packPrice = price.pack_price != null ? Number(price.pack_price) : null
  if (!packPrice || !(perGram > 0) || /^per\s/i.test((price.pack_size ?? '').trim())) return grams * perGram
  const packGrams = packPrice / perGram
  // A hair over a pack (rounding in the recipe) is still one pack
  const packs = Math.max(1, Math.ceil(grams / packGrams - 0.02))
  return packs * packPrice
}

/** A name without what only describes the pack: its milk fat ("2% M.F.") and "Club Size". */
function lessPackWords(name: string): string {
  return name.replace(/\d+(\.\d+)?\s*%\s*m\.?\s*f\.?/gi, ' ').replace(/\bclub\s+size\b/gi, ' ').replace(/\s+/g, ' ').trim()
}

export function computeItemCost(
  quantity_grams: number,
  food_id: string | null,
  foodPrices: FoodPrice[],
  food_name?: string | null,
  referencePrices?: ReferenceFoodPrice[]
): number | null {
  let price = food_id !== null ? foodPrices.find(p => p.food_id === food_id) : undefined
  if (!price && food_name) {
    const nameLower = food_name.toLowerCase()
    price = foodPrices.find(p => p.food_name.toLowerCase() === nameLower)
  }
  // The same product in the store's other wording: "President’s Choice Plain Greek
  // Yogurt 2% M.F" is the saved "PRESIDENT'S CHOICE 2% M.F. Plain Greek Yogurt Club Size"
  if (!price && food_name) {
    const asked = lessPackWords(food_name)
    price = foodPrices.find(p => p.pack_price != null && (stockName(lessPackWords(p.food_name)) === stockName(asked) || isSameProduct(asked, lessPackWords(p.food_name))))
  }
  if (price) return wholePacksCost(quantity_grams, price)

  // Fall back to official reference prices (StatCan) by name.
  const refCost = getReferencePriceForIngredient(referencePrices, food_name)
  if (refCost != null) return (quantity_grams / 100) * refCost
  return null
}

/**
 * Estimated cost of an item someone added to the list themselves, from the
 * amount they gave it: priced like any other row (their saved price, else the
 * Statistics Canada average), for amounts in g, kg, ml or L. Null when the
 * amount has no weight (a count, "ea") or the food has no known price.
 */
export function estimateOwnItemCost(
  food_name: string,
  quantity: number | null,
  unit: string | null,
  foodPrices: FoodPrice[],
  referencePrices?: ReferenceFoodPrice[],
): number | null {
  if (quantity == null || !(quantity > 0) || !unit) return null
  const normalised = unit.trim().toLowerCase() === 'l' ? 'L' : unit.trim().toLowerCase()
  if (!['g', 'kg', 'ml', 'L'].includes(normalised)) return null
  const grams = convertToGrams(quantity, normalised as 'g' | 'kg' | 'ml' | 'L')
  if (grams === null) return null
  const cost = computeItemCost(grams, null, foodPrices, food_name, referencePrices)
  return cost === null ? null : Math.round(cost * 100) / 100
}

/**
 * Where an item's price comes from, in words, using the same order as
 * computeItemCost: the household's own saved price (with the store and the
 * product it was read from, when recorded), else the Statistics Canada
 * average, else nothing.
 */
export function priceSource(
  food_id: string | null,
  food_name: string,
  foodPrices: FoodPrice[],
  referencePrices?: ReferenceFoodPrice[],
): { kind: 'household' | 'reference' | 'none'; text: string } {
  const nameLower = food_name.toLowerCase()
  const own = (food_id !== null ? foodPrices.find(p => p.food_id === food_id) : undefined)
    ?? foodPrices.find(p => p.food_name.toLowerCase() === nameLower)
  if (own) {
    const where = own.store ? own.store : 'Your saved price'
    const read = own.source_date
      ? `, read ${new Date(own.source_date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`
      : ''
    return { kind: 'household', text: own.source_note ? `${where}: ${own.source_note}${read}` : `${where}${own.store ? '' : ', entered by hand'}${read}` }
  }
  if (getReferencePriceForIngredient(referencePrices, food_name) != null) {
    const period = (referencePrices ?? []).map(r => r.ref_period).filter((p): p is string => !!p).sort().pop()
    const month = period
      ? ` (${new Date(period + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })})`
      : ''
    return { kind: 'reference', text: `Statistics Canada average for Ontario${month}, not a store price` }
  }
  if (isFreeIngredient(food_name)) return { kind: 'none', text: 'From the tap. Not counted in the budget.' }
  const typical = typicalCostPer100g((referencePrices ?? []).map(r => r.cost_per_100g))
  return {
    kind: 'none',
    text: typical > 0
      ? `No price known. Estimated at $${typical.toFixed(2)} per 100 g, a typical grocery price.`
      : 'No price known. Counted as $0 in the budget.',
  }
}

/**
 * The cost of a grocery row: its known price, else the typical price for a
 * food nobody has a price for (nothing is free except water). The planner
 * costs meals the same way, so the list total equals its estimate.
 */
export function estimateItemCost(
  quantity_grams: number,
  food_id: string | null,
  foodPrices: FoodPrice[],
  food_name: string,
  referencePrices: ReferenceFoodPrice[],
): number {
  const known = computeItemCost(quantity_grams, food_id, foodPrices, food_name, referencePrices)
  if (known !== null) return known
  const typical = typicalCostPer100g(referencePrices.map(r => r.cost_per_100g))
  return (quantity_grams / 100) * fallbackCostPer100g(food_name, typical)
}
