import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'
import { containsBannedIngredient } from '../../../supabase/functions/_shared/planFocus'
import { isCurrentlyPregnant, isPregnancyUnsafe, pregnancyAllowedFor } from '../../../supabase/functions/_shared/pregnancySafety'
import { useAssignSlot, useMealPlanSlots } from '../../hooks/useMealPlan'
import { useGetOrCreateMealForRecipe } from '../../hooks/useMeals'
import { useRecipeMacros, useRecipes } from '../../hooks/useRecipes'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { slotLabel, slotRecipeId } from '../../utils/slotStates'
import { useFoodPrices, useReferencePrices, getPriceForIngredient } from '../../hooks/useFoodPrices'
import { computeRecipeCostWithEstimates, formatCost } from '../../utils/cost'
import { buildStock, gramsEachByName, shortOf, typicalCostPer100g } from '../../../supabase/functions/_shared/planBudget'
import { useInventoryItems } from '../../hooks/useInventory'
import { useAlwaysOnHand } from '../../hooks/useAlwaysOnHand'
import { swapCandidates, swapTargetFor } from '../../utils/swapCandidates'
import { useLatestGeneration } from '../../hooks/usePlanGeneration'
import { useAssignInventoryItem } from '../../hooks/useAssignInventoryItem'
import { houseFoods } from '../../../supabase/functions/_shared/houseFood'
import { matchesSearch } from '../../utils/search'
import type { SlotWithMeal } from '../../hooks/useMealPlan'

interface SwapSuggestionsProps {
  planId: string
  weekStart: string
  /** The repeated meal (meal id, as the repeat warning carries it); none for an empty slot. */
  mealId?: string | null
  /** Replace the meal in this slot, instead of the meal's last unpinned appearance. */
  slotId?: string
  /** An empty slot with no row yet: where a suggestion goes. */
  emptySlot?: { dayIndex: number; slotName: string }
  /** Called once a replacement has been saved. */
  onDone?: () => void
}

/**
 * For a meal that repeats too often: two or three recipes that could take its
 * place at one of its slots, closest in calories and protein so the week's
 * nutrition holds. Nothing changes until one is chosen. The text box narrows
 * the suggestions to recipes with those words in their name.
 *
 * Suggestions are screened the way the planner screens its own candidates: no
 * recipe containing a food someone in the household will not or cannot eat,
 * and none that is unsafe in pregnancy while someone is pregnant. Nothing is
 * offered until the ingredients needed for that check have loaded.
 */
export function SwapSuggestions({ planId, weekStart, mealId, slotId, emptySlot, onDone }: SwapSuggestionsProps) {
  const { data: slots = [] } = useMealPlanSlots(planId)
  const { data: recipes = [] } = useRecipes()
  const { data: macrosById } = useRecipeMacros()
  const assignSlot = useAssignSlot()
  const mealForRecipe = useGetOrCreateMealForRecipe()
  const [query, setQuery] = useState('')
  const [cheaperOnly, setCheaperOnly] = useState(false)
  const { data: foodPrices } = useFoodPrices()
  const { data: referencePrices } = useReferencePrices()
  const [failed, setFailed] = useState(false)

  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: targets } = useNutritionTargets(householdId)
  const { data: wontEat } = useQuery({
    queryKey: ['wont-eat', householdId],
    queryFn: async () => {
      const { data, error } = await supabase.from('wont_eat_entries').select('*').eq('household_id', householdId!)
      if (error) throw error
      return data ?? []
    },
    enabled: !!householdId,
  })

  const target = useMemo((): SlotWithMeal | null => {
    if (slotId) return slots.find(slot => slot.id === slotId) ?? null
    if (mealId) return swapTargetFor(slots, mealId)
    if (!emptySlot) return null
    // An empty slot: the row there, or one standing for it
    return slots.find(slot => slot.day_index === emptySlot.dayIndex && slot.slot_name === emptySlot.slotName)
      ?? ({ id: '', day_index: emptySlot.dayIndex, slot_name: emptySlot.slotName, meal_id: null, is_locked: false, fill_source: null, leftover_of_day: null, meals: null } as unknown as SlotWithMeal)
  }, [slots, mealId, slotId, emptySlot])
  // A meal from the house (a snack, a ready meal) has its values a serving on its one item
  const currentHouseItem = target?.meals?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  const { data: inventory } = useInventoryItems()
  // A serving of something in the house: its label's values, or for a leftover pack, a serving
  // of the recipe it was cooked from
  const houseValues = useMemo(() => {
    const byId = new Map<string, { calories: number; protein: number; fat: number; carbs: number }>()
    for (const item of inventory ?? []) {
      const calories = Number(item.serving_calories)
      if (calories > 0) byId.set(item.id, { calories, protein: Number(item.serving_protein_g ?? 0), fat: Number(item.serving_fat_g ?? 0), carbs: Number(item.serving_carbs_g ?? 0) })
      else if (item.leftover_from_recipe_id && macrosById?.get(item.leftover_from_recipe_id)) byId.set(item.id, macrosById.get(item.leftover_from_recipe_id)!)
    }
    return byId
  }, [inventory, macrosById])
  const currentMacros = useMemo(
    () => !currentHouseItem ? undefined
      : currentHouseItem.calories_per_100g > 0
        ? { calories: currentHouseItem.calories_per_100g, protein: currentHouseItem.protein_per_100g, fat: currentHouseItem.fat_per_100g, carbs: currentHouseItem.carbs_per_100g }
        : houseValues.get(currentHouseItem.item_id.replace('ready:', '')),
    [currentHouseItem, houseValues],
  )
  // "Only what we have": keep to recipes the house covers now, each judged on
  // its own against the inventory and the always-on-hand basics, as the
  // planner judges them. Ticked to start with on a week planned that way.
  const { data: latestGeneration } = useLatestGeneration(planId)
  const plannedOnlyWhatWeHave = !!(latestGeneration?.constraint_snapshot as { onlyWhatWeHave?: unknown } | null | undefined)?.onlyWhatWeHave
  const [onlyWhatWeHaveChoice, setOnlyWhatWeHave] = useState<boolean | null>(null)
  const keepToHouse = onlyWhatWeHaveChoice ?? plannedOnlyWhatWeHave
  const { data: basics } = useAlwaysOnHand()
  const slotRecipeIds = useMemo(() => {
    if (!keepToHouse || !target) return []
    return recipes.filter(recipe => (recipe.meal_types ?? []).includes(target.slot_name)).map(recipe => recipe.id).sort()
  }, [keepToHouse, target, recipes])
  // Every recipe of the slot's ingredients, read in pages (a read returns at most 1000 rows)
  const { data: slotIngredients } = useQuery({
    queryKey: ['house-cover-ingredients', slotRecipeIds.join(',')],
    queryFn: async () => {
      const rows: { recipe_id: string; ingredient_id: string | null; ingredient_name: string | null; quantity_grams: number }[] = []
      for (let start = 0; ; start += 1000) {
        const { data, error } = await supabase
          .from('recipe_ingredients')
          .select('recipe_id, ingredient_id, ingredient_name, quantity_grams')
          .in('recipe_id', slotRecipeIds)
          .range(start, start + 999)
        if (error) throw error
        rows.push(...(data ?? []))
        if (!data || data.length < 1000) break
      }
      return rows
    },
    enabled: keepToHouse && slotRecipeIds.length > 0,
  })
  const houseCoveredIds = useMemo(() => {
    if (!keepToHouse || !slotIngredients || !inventory || !basics) return null
    const stock = buildStock(
      inventory.filter(item => !item.removed_at && !item.is_leftover && !item.is_ready_meal && item.eat_as_is !== true),
      basics,
      gramsEachByName(foodPrices ?? []),
    )
    const byRecipe = new Map<string, typeof slotIngredients>()
    for (const row of slotIngredients) byRecipe.set(row.recipe_id, [...(byRecipe.get(row.recipe_id) ?? []), row])
    const covered = new Set<string>()
    for (const [recipeId, rows] of byRecipe) {
      const meal = { ingredients: rows.map(row => ({ ...row, quantity_grams: Number(row.quantity_grams), cost_per_100g: null })), scale: 1 }
      if (shortOf([meal], stock).length === 0) covered.add(recipeId)
    }
    return covered
  }, [keepToHouse, slotIngredients, inventory, basics, foodPrices])
  // A wider pool than is shown, so screening can drop some and still leave three
  const pool = useMemo(
    // "Cheaper only" looks through every recipe that fits, not just the closest in nutrition
    () => {
      if (!target) return []
      // Not the recipe a planned leftover pack was cooked from: that is the same food
      const packRecipeId = currentHouseItem ? (inventory ?? []).find(item => item.id === currentHouseItem.item_id.replace('ready:', ''))?.leftover_from_recipe_id : null
      const from = (keepToHouse ? recipes.filter(recipe => houseCoveredIds?.has(recipe.id)) : recipes).filter(recipe => recipe.id !== packRecipeId)
      return swapCandidates(from, macrosById, slots, target, query, cheaperOnly ? from.length : 15, currentMacros)
    },
    [recipes, macrosById, slots, target, query, cheaperOnly, keepToHouse, houseCoveredIds, currentMacros, currentHouseItem, inventory],
  )
  const currentRecipeId = target ? slotRecipeId(target) : null
  const poolIds = [...pool.map(recipe => recipe.id), ...(currentRecipeId ? [currentRecipeId] : [])].sort()
  const { data: ingredientsByRecipe } = useQuery({
    queryKey: ['swap-ingredients', poolIds.join(',')],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select('recipe_id, ingredient_id, ingredient_name, quantity_grams')
        .in('recipe_id', poolIds)
      if (error) throw error
      const byRecipe = new Map<string, { ingredient_id: string; ingredient_name: string | null; quantity_grams: number }[]>()
      for (const row of data ?? []) byRecipe.set(row.recipe_id, [...(byRecipe.get(row.recipe_id) ?? []), row])
      return byRecipe
    },
    enabled: poolIds.length > 0,
  })
  // What a serving costs to make, unpriced ingredients at the typical price
  const costPerServing = useMemo(() => {
    const costs = new Map<string, number>()
    if (!ingredientsByRecipe || !foodPrices) return costs
    const typical = typicalCostPer100g((referencePrices ?? []).map(r => r.cost_per_100g))
    const servingsById = new Map(recipes.map(recipe => [recipe.id, recipe.servings ?? 1]))
    for (const [recipeId, rows] of ingredientsByRecipe) {
      const { costPerServing: cost } = computeRecipeCostWithEstimates(
        rows.map(row => ({
          quantity_grams: row.quantity_grams,
          cost_per_100g: getPriceForIngredient(foodPrices, row.ingredient_id, undefined, row.ingredient_name, referencePrices),
          name: row.ingredient_name,
        })),
        servingsById.get(recipeId) ?? 1,
        typical,
      )
      costs.set(recipeId, cost)
    }
    return costs
  }, [ingredientsByRecipe, foodPrices, referencePrices, recipes])
  const currentCost = currentRecipeId ? costPerServing.get(currentRecipeId) : undefined

  // Nothing is shown until the nutrition the suggestions are matched on has loaded, or they come out in name order
  const screening = !macrosById || (keepToHouse && !houseCoveredIds) || (!!target && pool.length > 0 && (!ingredientsByRecipe || !wontEat || !targets))
  const candidates = useMemo(() => {
    if (!ingredientsByRecipe || !wontEat || !targets) return []
    const banned = wontEat.map(entry => entry.food_name)
    const anyonePregnant = targets.some(row => isCurrentlyPregnant(row, new Date()))
    const safe = pool.filter(recipe => {
      const names = (ingredientsByRecipe.get(recipe.id) ?? []).map(row => row.ingredient_name ?? '')
      if (containsBannedIngredient([recipe.name, ...names], banned)) return false
      return !(anyonePregnant && isPregnancyUnsafe(recipe.name, names, pregnancyAllowedFor(targets, new Date())))
    })
    if (!cheaperOnly || currentCost == null) return safe.slice(0, 3)
    const costOf = (id: string) => costPerServing.get(id) ?? Number.POSITIVE_INFINITY
    return safe
      .filter(recipe => costOf(recipe.id) > 0 && costOf(recipe.id) < currentCost)
      .sort((a, b) => costOf(a.id) - costOf(b.id))
      .slice(0, 3)
  }, [pool, ingredientsByRecipe, wontEat, targets, cheaperOnly, currentCost, costPerServing])
  // From the house: snacks or ready meals that suit the slot, closest in calories and protein,
  // screened by name for what someone will not or cannot eat. Nothing to buy
  const assignHouseFood = useAssignInventoryItem(weekStart)
  const houseOptions = useMemo(() => {
    if (!target || !inventory || !wontEat || !targets || !macrosById) return []
    const banned = wontEat.map(entry => entry.food_name)
    const anyonePregnant = targets.some(row => isCurrentlyPregnant(row, new Date()))
    const currentItemId = currentHouseItem?.item_id.replace('ready:', '')
    const reference = currentMacros ?? macrosById?.get(slotRecipeId(target) ?? '')
    const distance = (values: { calories: number; protein: number } | undefined) => {
      if (!values || !(values.calories > 0)) return Number.POSITIVE_INFINITY
      if (!reference || !(reference.calories > 0)) return 0
      return Math.abs(values.calories - reference.calories) / reference.calories + Math.abs(values.protein - reference.protein) / Math.max(reference.protein, 1)
    }
    // A leftover pack suits what its recipe is for (protein balls are a snack)
    const recipeOfItem = new Map((inventory ?? []).map(item => [item.id, item.leftover_from_recipe_id ?? null]))
    const suits = (food: { id: string; kind: string; slots: string[] }) => {
      const recipe = food.kind === 'leftover' ? recipes.find(candidate => candidate.id === recipeOfItem.get(food.id)) : undefined
      return recipe && (recipe.meal_types ?? []).length > 0 ? (recipe.meal_types ?? []).includes(target.slot_name) : food.slots.includes(target.slot_name)
    }
    // For a snack, snacks come before a ready meal that could also be one
    const later = (kind: string) => (target.slot_name === 'Snacks' && kind === 'ready meal' ? 1 : 0)
    return houseFoods(inventory as Parameters<typeof houseFoods>[0], new Date().toISOString().slice(0, 10))
      .filter(food => food.id !== currentItemId && suits(food))
      .filter(food => query.trim() === '' || matchesSearch(food.name, query))
      .filter(food => !containsBannedIngredient([food.name], banned) && !(anyonePregnant && isPregnancyUnsafe(food.name, [], pregnancyAllowedFor(targets, new Date()))))
      .map(food => ({ food: { ...food, values: houseValues.get(food.id) }, d: distance(houseValues.get(food.id)) }))
      .sort((a, b) => (later(a.food.kind) - later(b.food.kind)) || (a.d - b.d) || a.food.name.localeCompare(b.food.name))
      .slice(0, 3)
      .map(entry => entry.food)
  }, [target, inventory, wontEat, targets, currentHouseItem, currentMacros, macrosById, query, recipes, houseValues])
  const busy = assignSlot.isPending || mealForRecipe.isPending || assignHouseFood.isPending

  async function chooseHouseFood(inventoryItemId: string) {
    if (!target) return
    setFailed(false)
    try {
      const slotOrder = DEFAULT_SLOTS.indexOf(target.slot_name as typeof DEFAULT_SLOTS[number])
      await assignHouseFood.mutateAsync({
        planId,
        dayIndex: target.day_index,
        slotName: target.slot_name,
        slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
        inventoryItemId,
        isOverride: true,
      })
      onDone?.()
    } catch {
      setFailed(true)
    }
  }

  if (!target) {
    return (
      <p className="text-xs text-text/60 font-sans mt-1">
        Every place this meal appears this week is locked or leftovers. Unlock one to swap it.
      </p>
    )
  }

  async function choose(recipeId: string) {
    if (!target) return
    setFailed(false)
    try {
      const newMealId = await mealForRecipe.mutateAsync(recipeId)
      const slotOrder = DEFAULT_SLOTS.indexOf(target.slot_name as typeof DEFAULT_SLOTS[number])
      await assignSlot.mutateAsync({
        planId,
        dayIndex: target.day_index,
        slotName: target.slot_name,
        slotOrder: slotOrder >= 0 ? slotOrder : DEFAULT_SLOTS.length,
        mealId: newMealId,
        isOverride: true,
      })
      onDone?.()
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-1.5" data-testid="swap-suggestions">
      <p className="text-xs text-text/60 font-sans">
        {target.meal_id ? 'Replace it on' : 'For'} {slotLabel(weekStart, target.day_index, target.slot_name)}{target.meal_id ? ' with' : ''}:
      </p>
      <label className="flex items-center gap-2 text-xs text-text/70 font-sans cursor-pointer">
        <input type="checkbox" checked={cheaperOnly} onChange={e => setCheaperOnly(e.target.checked)} />
        Cheaper only
        {currentCost != null && currentCost > 0 && <span className="text-text/50">(this meal: about {formatCost(currentCost)} a serving)</span>}
      </label>
      <label className="flex items-center gap-2 text-xs text-text/70 font-sans cursor-pointer">
        <input type="checkbox" checked={keepToHouse} onChange={e => setOnlyWhatWeHave(e.target.checked)} data-testid="swap-only-what-we-have" />
        Only what we have
        <span className="text-text/50">(nothing to buy)</span>
      </label>
      {screening ? (
        <p className="text-xs text-text/60 font-sans">Checking recipes against your household's restrictions…</p>
      ) : candidates.length === 0 ? (
        <p className="text-xs text-text/60 font-sans">
          {keepToHouse && !query.trim()
            ? 'Nothing else the house covers fits this meal. Untick "Only what we have" to see recipes with something to buy.'
            : cheaperOnly
            ? 'No recipe that fits this meal costs less.'
            : query.trim() ? 'No recipe with those words fits this meal.' : 'No other recipe in your cookbook fits this meal.'}
        </p>
      ) : (
        candidates.map(recipe => {
          const macros = macrosById?.get(recipe.id)
          const cost = costPerServing.get(recipe.id)
          return (
            <button
              key={recipe.id}
              type="button"
              disabled={busy}
              onClick={() => choose(recipe.id)}
              className="w-full text-left px-3 py-2 rounded-lg border border-accent/30 bg-surface hover:bg-primary/5 text-sm text-text font-sans transition-colors disabled:opacity-60"
            >
              <span className="block">{recipe.name}</span>
              <span className="block text-xs text-text/50">
                {macros && macros.calories > 0
                  ? `${Math.round(macros.calories)} kcal · P ${Math.round(macros.protein)}g per serving`
                  : 'No nutrition data'}
                {cost != null && cost > 0 && ` · about ${formatCost(cost)}`}
                {cost != null && cost > 0 && currentCost != null && cost < currentCost && ` (saves ${formatCost(currentCost - cost)} a serving)`}
              </span>
            </button>
          )
        })
      )}
      {houseOptions.length > 0 && (
        <div className="flex flex-col gap-1.5" data-testid="swap-house-foods">
          <p className="text-xs text-text/60 font-sans">From the house, nothing to buy:</p>
          {houseOptions.map(food => (
            <button
              key={food.id}
              type="button"
              disabled={busy}
              onClick={() => chooseHouseFood(food.id)}
              className="w-full text-left px-3 py-2 rounded-lg border border-accent/30 bg-surface hover:bg-primary/5 text-sm text-text font-sans transition-colors disabled:opacity-60"
            >
              <span className="block">{food.name}</span>
              <span className="block text-xs text-text/50">
                {food.values
                  ? `${Math.round(food.values.calories)} kcal · P ${Math.round(food.values.protein)}g a serving`
                  : 'No nutrition data'}
                {` · ${food.kind === 'leftover' ? `leftover, ${food.left}` : food.left}`}
              </span>
            </button>
          ))}
        </div>
      )}
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Want something else? Type a word, e.g. chicken, soup"
        aria-label="Narrow the suggestions"
        className="w-full px-3 py-2 text-sm rounded-lg border border-accent/20 bg-transparent text-text font-sans"
      />
      {failed && <p role="alert" className="text-xs text-red-600 font-sans">The swap could not be saved. Try again.</p>}
    </div>
  )
}
