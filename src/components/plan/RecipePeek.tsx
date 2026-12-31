import { useState } from 'react'
import { stockName } from '../../../supabase/functions/_shared/foodNames'
import { createPortal } from 'react-dom'
import { useRecipe, useRecipeIngredients, useRecipes } from '../../hooks/useRecipes'
import { useInventoryItems } from '../../hooks/useInventory'
import { useCustomFoods } from '../../hooks/useCustomFoods'
import { homeFoods } from '../../lib/savedFoods'
import { useUpdatePlanIngredientAmount, useAddPlanIngredient, useIngredientSwaps, useRemoveIngredientSwap, useSetIngredientSwap } from '../../hooks/useIngredientSwaps'
import { swapFor, swappedServing, swapsForCook } from '../../utils/ingredientSwaps'
import { planWeekday } from '../../utils/prepAhead'
import { formatIngredientQuantity } from '../../utils/ingredientDisplay'
import { roundsWhole, sandwichSlices } from '../../utils/cookScale'
import type { PortionGroup } from '../../utils/cookBreakdown'
import { cookedIngredient, dishTable, evenShares, familyServingsText, isPlatePiece, pieceCount, piecesPerServing, portionWords, rebalanceShares, servingPiece, shareChoices } from '../../utils/portionShares'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { SwapUnit } from '../../utils/ingredientSwaps'
import { scratchLinesFor, scratchRecipeFor } from '../../utils/scratchRecipes'
import { useAddSwapRule, useSkipSwapRule, useSwapRules, useSwapRuleSkips, useUnskipSwapRule } from '../../hooks/useSwapRules'
import { ruleFor } from '../../../supabase/functions/_shared/foodSwaps'

interface RecipePeekProps {
  recipeId: string
  /** The week's plan: with it, an ingredient can be swapped or left out for this week. */
  planId?: string
  /** How many times the plan makes this recipe (2.1 when it also feeds the leftovers): amounts typed here are for that whole cook. */
  cookScale?: number
  /** Who the cook feeds: the meal it is cooked at, then each meal eating its leftovers. */
  portionGroups?: PortionGroup[]
  /** What the plan itself works out to make, before servings set by hand on this card. */
  plannedCookScale?: number
  /** The planned meal the card was opened from: with it, the meal can be set to be made the day before, and its servings set by hand. */
  slot?: { id: string; day_index?: number; make_day_before?: boolean; make_on_day?: number | null; meal_id?: string | null; cook_servings?: number | null; cook_servings_meal_id?: string | null } | null
  /** A course of a meal, opened from the plan: when it is made is kept on the course. */
  course?: { id: string; day_index: number; make_day_before?: boolean; make_on_day?: number | null } | null
  /** The plan's first day, to name the days a meal can be made on. */
  weekStart?: string
  onOpenFull: () => void
  onClose: () => void
}

const linkStyle = { background: 'none', border: 0, padding: 0, cursor: 'pointer', textDecoration: 'underline' } as const

/** "1 batch", "1.5 batches" */
function batchText(batches: number): string {
  // To a tenth, and a whole number when it is that within rounding of the portions
  const rounded = Math.abs(batches - Math.round(batches)) < 0.05 ? Math.round(batches) : Math.round(batches * 10) / 10
  return `${rounded} batch${rounded === 1 ? '' : 'es'}`
}

/** The steps of a homemade ingredient made from scratch this week, to do before the recipe's own. */
function ScratchSteps({ recipeId, batches }: { recipeId: string; batches: number }) {
  const { data: homemade } = useRecipe(recipeId)
  const homemadeSteps = homemade?.instructions ?? []
  if (!homemade) return null
  return (
    <div data-testid="peek-scratch-steps">
      <h4 className="text-xs font-semibold text-text/60 font-sans uppercase tracking-wide mt-4">First, make the {homemade.name} ({batchText(batches)})</h4>
      {homemadeSteps.length > 0 ? (
        <ol className="mt-1 list-decimal pl-5 space-y-1.5">
          {homemadeSteps.map(step => (
            <li key={step.id} className="text-sm text-text font-sans">{step.text}</li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-text/50 font-sans mt-1">That recipe has no steps written yet.</p>
      )}
    </div>
  )
}

/**
 * A planned meal's recipe shown over the Plan page: what it is made of, what a
 * serving gives, and the steps when it has them. With the week's plan, each
 * ingredient can be swapped for something else or left out for this week; the
 * recipe itself is not changed. "Open full recipe" goes to the recipe page for
 * editing. Portaled to body (L-054).
 */
export function RecipePeek({ recipeId, planId, cookScale, plannedCookScale, portionGroups = [], slot, course, weekStart, onOpenFull, onClose }: RecipePeekProps) {
  // Amounts are typed and shown for the whole cook; a swap stores them for the recipe as written
  const scale = cookScale != null && cookScale > 0 && Math.abs(cookScale - 1) >= 0.05 ? cookScale : 1
  const scaleText = `×${Math.round(scale * 10) / 10}`
  // An amount typed for this cook comes back as typed while the cook is about the size it was
  // then: the plan's sizes move a little whenever anyone's portions change (L-123). Once the cook
  // is more than 5% bigger or smaller, the amount follows it
  const cookAmount = (swap: { with_amount?: number | null; at_scale?: number | null }): number | null => {
    if (swap.with_amount == null) return null
    const typedAt = swap.at_scale != null && swap.at_scale > 0 ? swap.at_scale : null
    return typedAt != null && Math.abs(scale - typedAt) <= typedAt * 0.05 ? swap.with_amount * typedAt : swap.with_amount * scale
  }
  const wholeCook = (swap: { with_amount?: number | null; with_unit?: string | null; at_scale?: number | null }): string => {
    const amount = cookAmount(swap)
    if (amount == null || !swap.with_unit) return ''
    // Counted things (slices, eggs) to the nearest half
    if (swap.with_unit === 'each') return `${Math.max(0.5, Math.round(amount * 2) / 2)}`
    if (swap.with_unit === 'serving' || swap.with_unit === 'package') return `${Math.round(amount * 100) / 100} ${swap.with_unit}${Math.abs(amount - 1) < 0.005 ? '' : 's'}`
    return `${Math.round(amount)} ${swap.with_unit}`
  }
  const { data: recipe, isPending: recipeLoading } = useRecipe(recipeId)
  const { data: ingredients = [], isPending: ingredientsLoading } = useRecipeIngredients(recipeId)
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const { data: inventory = [] } = useInventoryItems()
  const { data: savedFoods = [] } = useCustomFoods()
  const customFoods = homeFoods(savedFoods)
  const setSwap = useSetIngredientSwap()
  const removeSwap = useRemoveIngredientSwap()
  const addIngredient = useAddPlanIngredient()
  const updateAddition = useUpdatePlanIngredientAmount()
  // Adding an ingredient for this week: open or not, and what is typed
  const [adding, setAdding] = useState(false)
  // Which amounts the list shows: the whole cook (what to take out and weigh), or the recipe made once
  const [asCooked, setAsCooked] = useState(true)
  // The ingredient being changed, and what is typed to use in its place
  const [changingId, setChangingId] = useState<string | null>(null)
  // Changing only how much of the same ingredient, not what it is
  const [amountOnly, setAmountOnly] = useState(false)
  // The very package to use, when the house has more than one by the name (two spaghettis)
  const [pickedItemId, setPickedItemId] = useState<string | null>(null)
  const [withText, setWithText] = useState('')
  // How much of it; blank keeps the recipe's weight
  const [amountText, setAmountText] = useState('')
  const [amountUnit, setAmountUnit] = useState<SwapUnit>('each')
  // The recipe's own amount, put in the box with one tap: it stays a weight whatever food is then picked
  const [sameAmount, setSameAmount] = useState(false)
  // Something added this week whose amount is being changed, in the add form
  const [editingAdditionId, setEditingAdditionId] = useState<string | null>(null)
  // The ingredient being made from scratch this week: which homemade recipe, and how many batches for the cook
  const { data: allRecipes = [] } = useRecipes()
  const homemadeRecipes = allRecipes.filter(candidate => candidate.id !== recipeId && (candidate.meal_types ?? []).includes('Ingredient'))
  const [scratchId, setScratchId] = useState<string | null>(null)
  const [scratchRecipeId, setScratchRecipeId] = useState('')
  const [scratchBatchesText, setScratchBatchesText] = useState('1')
  const [scratchSaving, setScratchSaving] = useState(false)
  const [scratchFailed, setScratchFailed] = useState(false)

  const servings = recipe?.servings && recipe.servings > 0 ? recipe.servings : 1
  const total = { calories: 0, protein: 0, carbs: 0, fat: 0 }
  for (const ing of ingredients) {
    const factor = ing.quantity_grams / 100
    total.calories += (ing.calories_per_100g ?? 0) * factor
    total.protein += (ing.protein_per_100g ?? 0) * factor
    total.carbs += (ing.carbs_per_100g ?? 0) * factor
    total.fat += (ing.fat_per_100g ?? 0) * factor
  }
  const steps = recipe?.instructions ?? []
  // Everything the cook makes, in servings: the recipe as written, times how often the plan makes it
  const madeServings = servings * (cookScale != null && cookScale > 0 ? cookScale : 1)
  // A sandwich: two slices of bread each, one for a child, for everyone the cook feeds
  const breadSlices = sandwichSlices(recipe?.name, portionGroups.flatMap(group => group.people), { scale: cookScale, plannedScale: plannedCookScale })
  const spokenFor = portionGroups.reduce((sum, group) => sum + group.people.reduce((groupSum, person) => groupSum + person.servings, 0), 0)
  const spareShare = Math.round((1 - spokenFor / madeServings) * 100)
  // A recipe made as pieces (protein balls, muffins) is shared out in pieces: a serving is one
  const servedAsPieces = servingPiece(recipe?.name ?? '')
  // A recipe made as pieces and sized by the meal has more than one in a serving: 2 balls
  const piecesEach = recipe ? piecesPerServing(recipe) : 1
  // Everyone the cook feeds: a dish handed out by the piece is made to what they get between them
  const everyoneFed = portionGroups.flatMap(group => group.people)
  const table = dishTable(recipe?.name, ingredients ?? [], everyoneFed, madeServings)
  // Things counted whole are rounded, so the cook is a little more or less than planned
  const rounded = (ingredients ?? []).flatMap(ingredient => {
    const times = cookScale != null && cookScale > 0 ? cookScale : 1
    if (!roundsWhole(ingredient)) return []
    // Sandwich bread is counted per person, not rounded
    if (breadSlices != null && /bread|sourdough|loaf/i.test(ingredient.ingredient_name ?? '')) return []
    const exact = ingredient.display_amount! * times
    const whole = cookedIngredient(ingredient, times, null, table).display_amount!
    // Counted out person by person: the shares are exact
    if (table && isPlatePiece(ingredient, table.recipeName)) return []
    return Math.abs(whole - exact) / exact > 0.03 ? [`${ingredient.ingredient_name ?? 'an ingredient'} (${whole}, where the plan works out to ${Math.round(exact * 10) / 10})`] : []
  })
  // An amount typed for the whole cook stays what was typed, however the plan's portions have moved since
  const changes = swapsForCook(swaps.filter(swap => swap.recipe_id === recipeId), scale)
  const recipeSwaps = changes.filter(swap => swap.action !== 'add')
  // What is put on each plate counted (eggs, slices of toast, tortillas), as made for the whole cook:
  // a person's share is also said in these. Sandwich bread is said on its own line. One left out this
  // week is not counted; one swapped for the house's own keeps the recipe's name and count
  const platePieces = (ingredients ?? [])
    .filter(ingredient => isPlatePiece(ingredient, recipe?.name ?? ''))
    .filter(ingredient => !(breadSlices != null && /bread|sourdough|loaf/i.test(ingredient.ingredient_name ?? '')))
    .filter(ingredient => swapFor(recipeSwaps, recipeId, ingredient.ingredient_name)?.action !== 'omit')
    .map(ingredient => ({ ingredient, made: (ingredient.display_amount ?? 0) * (cookScale != null && cookScale > 0 ? cookScale : 1) }))
  // With this week's changes the nutrition is that of what is actually cooked, as on the plan
  const changedServing = swappedServing(ingredients as Parameters<typeof swappedServing>[0], changes, servings, (foodName, itemId) => {
    const name = foodName.trim().toLowerCase()
    const labelled = (candidate: (typeof inventory)[number]) => candidate.serving_calories != null && (candidate.serving_grams ?? 0) > 0
    const item = (itemId ? inventory.find(candidate => candidate.id === itemId && labelled(candidate)) : undefined)
      ?? inventory.find(candidate => candidate.removed_at === null && candidate.food_name.trim().toLowerCase() === name && labelled(candidate))
    if (!item) {
      // One of the house's own foods, by its label
      const food = customFoods.find(candidate => candidate.name.trim().toLowerCase() === name)
      if (!food) return null
      return { calories: Number(food.calories_per_100g ?? 0), protein: Number(food.protein_per_100g ?? 0), fat: Number(food.fat_per_100g ?? 0), carbs: Number(food.carbs_per_100g ?? 0) }
    }
    const per100 = (value: number | null | undefined) => ((value ?? 0) / Number(item.serving_grams)) * 100
    return { calories: per100(item.serving_calories), protein: per100(item.serving_protein_g), fat: per100(item.serving_fat_g), carbs: per100(item.serving_carbs_g) }
  })
  const perServing = changedServing ?? { calories: total.calories / servings, protein: total.protein / servings, carbs: total.carbs / servings, fat: total.fat / servings }
  const additions = changes.filter(swap => swap.action === 'add')
  const stockNames = [...new Set(inventory.filter(item => item.quantity_remaining > 0 && !item.is_leftover).map(item => item.food_name))].sort()
  // The house's own foods not in the stock just now, offered after it
  const ownFoodNames = customFoods.map(food => food.name).filter(name => !stockNames.some(stockName => stockName.toLowerCase() === name.toLowerCase()))
  const busy = setSwap.isPending || removeSwap.isPending || addIngredient.isPending || updateAddition.isPending

  // What one piece of a food weighs: a slice of the loaf, or the whole unit when no piece is given
  const pieceGramsOf = (item: (typeof inventory)[number] | undefined): number | null =>
    item?.piece_grams != null && item.piece_grams > 0 ? Number(item.piece_grams) : item?.unit_size != null && item.unit_size > 0 ? Number(item.unit_size) : null
  // The units offered follow the food being used, not the ingredient it replaces
  const chosen = inventory.find(item => item.removed_at === null && item.food_name.trim().toLowerCase() === withText.trim().toLowerCase())
  const chosenIsLiquid = chosen ? chosen.unit === 'ml' || chosen.unit === 'L' || chosen.unit_size_unit === 'ml' : false
  // What one of it is called: slices of a loaf, eggs, tortillas; "whole ones" when there is no word for it
  const countWord = (() => {
    const name = withText.trim().toLowerCase()
    if (/bread|sourdough|loaf|toast/.test(name)) return 'slices'
    const piece = name.match(/\b(egg|tortilla|wrap|bun|bagel|pita|naan|muffin|waffle|sausage|patty|fillet|clove)s?\b/)
    return piece ? (piece[1] === 'patty' ? 'patties' : `${piece[1]}s`) : 'whole ones'
  })()
  // Only units that come to a real weight are offered, from what the house knows of the food:
  // one piece of it ("slices (57 g)"), a serving and a package as its label gives them, and
  // millilitres for a liquid or grams for anything else
  const pieceWeight = pieceGramsOf(chosen)
  const counted = countWord !== 'whole ones'
  const measureWord = chosenIsLiquid ? 'ml' : 'g'
  const sizeText = (grams: number) => `${Math.round(grams * 10) / 10} ${measureWord}`
  const servingWeight = chosen?.serving_grams != null && Number(chosen.serving_grams) > 0 ? Number(chosen.serving_grams) : null
  const packageWeight = chosen?.unit === 'units' && chosen.unit_size != null && Number(chosen.unit_size) > 0 ? Number(chosen.unit_size) : null
  const countOption = pieceWeight != null ? [{ value: 'each' as const, label: `${counted ? countWord : 'pieces'} (${sizeText(pieceWeight)})` }] : []
  const servingOption = servingWeight != null && servingWeight !== pieceWeight ? [{ value: 'serving' as const, label: `servings (${chosen?.serving_description ? `${chosen.serving_description}, ` : ''}${sizeText(servingWeight)})` }] : []
  const packageOption = packageWeight != null && packageWeight !== pieceWeight ? [{ value: 'package' as const, label: `packages (${sizeText(packageWeight)})` }] : []
  const measure = chosenIsLiquid ? { value: 'ml' as const, label: 'ml' } : { value: 'g' as const, label: 'g' }
  // A food with a word for one of it (slices, eggs) is counted first; anything else goes by its serving, then its weight
  const unitOptions: { value: SwapUnit; label: string }[] = counted
    ? [...countOption, ...servingOption, ...packageOption, measure]
    : [...servingOption, measure, ...countOption, ...packageOption]
  // The unit in force: the one picked, or the first offered when the pick is not on offer for this food
  const unitInForce = sameAmount ? measure.value : unitOptions.some(option => option.value === amountUnit) ? amountUnit : unitOptions[0].value
  // Grams (or ml) in one of a unit, for this food
  const gramsPerUnit = (unit: SwapUnit): number | null =>
    unit === 'each' ? pieceWeight : unit === 'serving' ? servingWeight : unit === 'package' ? packageWeight : 1
  // What is typed, put in plain terms as it is typed: its weight, in servings, and its calories when the label is known
  const typedValue = Number(amountText)
  const typedGrams = amountText.trim() !== '' && typedValue > 0 && gramsPerUnit(unitInForce) != null ? typedValue * gramsPerUnit(unitInForce)! : null
  const amountInWords = (() => {
    if (typedGrams == null) return ''
    const parts = [sizeText(typedGrams)]
    if (servingWeight != null && unitInForce !== 'serving') parts.push(`${Math.round((typedGrams / servingWeight) * 100) / 100} servings`)
    if (packageWeight != null && unitInForce !== 'package') parts.push(`${Math.round((typedGrams / packageWeight) * 100) / 100} of a package`)
    if (servingWeight != null && chosen?.serving_calories != null) {
      const share = typedGrams / servingWeight
      parts.push(`${Math.round(Number(chosen.serving_calories) * share)} kcal`)
      if (chosen.serving_protein_g != null) parts.push(`P ${Math.round(Number(chosen.serving_protein_g) * share * 10) / 10} g`)
    }
    return parts.join(' · ')
  })()
  const amountLine = amountInWords ? <p className="basis-full text-xs text-text/60 font-sans" data-testid="peek-amount-in-words">= {amountInWords}{scale !== 1 ? ' for the whole cook' : ''}</p> : null
  // Picking a food goes back to its first unit; it can still be changed
  const typeWith = (text: string) => {
    setWithText(text)
    setAmountUnit('each')
    setPickedItemId(null)
  }
  // "Spaghetti (Antonio Amato)": a swap's food with the package it names
  const withBrand = (name: string, itemId?: string | null) => {
    const brand = itemId ? inventory.find(item => item.id === itemId)?.brand : null
    return brand ? `${name} (${brand})` : name
  }
  // The same food, under the recipe's name or the inventory's
  const sameFood = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() || (!!stockName(a) && stockName(a) === stockName(b))
  /** Opens the amount for this ingredient as it is: the inventory's own item when the house has it, for its units and what is left. */
  function openAmount(ingredientId: string, ingredientName: string) {
    const held = inventory.find(item => item.removed_at === null && !item.is_leftover && item.quantity_remaining > 0 && sameFood(item.food_name, ingredientName))
    setChangingId(ingredientId)
    setAmountOnly(true)
    setScratchId(null)
    setAdding(false)
    typeWith(held?.food_name ?? ingredientName)
    setAmountText('')
    setSameAmount(false)
    // An amount changed before keeps the package it named
    const earlier = swapFor(recipeSwaps, recipeId, ingredientName)
    if (earlier?.with_item_id) setPickedItemId(earlier.with_item_id)
  }

  /** Opens the amount of a swap already made, as it stands: its food, its package, and the amount and unit it was given. */
  function openSwapAmount(ingredientId: string, swap: (typeof recipeSwaps)[number]) {
    setChangingId(ingredientId)
    setAmountOnly(true)
    setScratchId(null)
    setAdding(false)
    setWithText(swap.with_name ?? '')
    setPickedItemId(swap.with_item_id ?? null)
    setSameAmount(false)
    setAmountUnit(swap.with_unit ?? 'each')
    const amount = cookAmount(swap)
    setAmountText(amount != null ? String(Math.round(amount * 100) / 100) : '')
  }

  // The meal made the day before it is eaten: kept on its place in the plan
  const queryClient = useQueryClient()
  const addRule = useAddSwapRule()
  // Always-swaps, and the ones this week's recipe is made without ("sour cream this time")
  const { data: swapRules = [] } = useSwapRules()
  const { data: ruleSkips = [] } = useSwapRuleSkips(planId)
  const skipRule = useSkipSwapRule()
  const unskipRule = useUnskipSwapRule()
  // When it is made: 'same' (its own day), 'before' (the day before), or a day of the plan chosen earlier ("0" for Monday)
  const makeValueOf = (row: typeof slot) => row?.make_on_day != null && row.day_index != null && row.make_on_day < row.day_index - 1
    ? String(row.make_on_day)
    : row?.make_day_before ? 'before' : 'same'
  // A course has its own day to be made on; the meal it goes with keeps the slot's
  const makeRow = course ?? slot
  const [makeOn, setMakeOn] = useState(makeValueOf(makeRow))
  const [savingMakeOn, setSavingMakeOn] = useState(false)
  async function saveMakeOn(next: string) {
    if (!makeRow) return
    const before = makeOn
    // Shown at once; put back if it could not be saved
    setMakeOn(next)
    setSavingMakeOn(true)
    const updates = next === 'same' ? { make_day_before: false, make_on_day: null }
      : next === 'before' ? { make_day_before: true, make_on_day: null }
      : { make_day_before: true, make_on_day: Number(next) }
    const { error } = course
      ? await supabase.from('slot_sides').update(updates).eq('id', course.id)
      : await supabase.from('meal_plan_slots').update(updates).eq('id', slot!.id)
    setSavingMakeOn(false)
    if (error) {
      setMakeOn(before)
      return
    }
    if (course) {
      queryClient.invalidateQueries({ queryKey: ['slot-sides'] })
      return
    }
    showSaved(slot!.id, updates)
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
  }
  // The days earlier in the week it can be made on, before the day before: nearest first (Wednesday, Tuesday, Monday for Friday's)
  const earlierDays = makeRow?.day_index != null && weekStart
    ? Array.from({ length: Math.max(0, makeRow.day_index - 1) }, (_, back) => makeRow.day_index! - 2 - back).map(day => ({ day, name: planWeekday(weekStart, day) }))
    : []

  // A saved change shows at once: the plan's copy of the slot is updated before it is read again
  // from the server, which can take a few seconds
  function showSaved(slotId: string, updates: Record<string, unknown>) {
    queryClient.setQueriesData<{ id: string }[]>({ queryKey: ['meal-plan-slots'] }, rows =>
      Array.isArray(rows) ? rows.map(row => (row.id === slotId ? { ...row, ...updates } : row)) : rows,
    )
  }

  // Servings to make, set by hand for this meal only: kept while the slot has this meal
  const servingsSet = slot && Number(slot.cook_servings) > 0 && !!slot.meal_id && slot.cook_servings_meal_id === slot.meal_id ? Number(slot.cook_servings) : null
  const [servingsText, setServingsText] = useState('')
  const [editingServings, setEditingServings] = useState(false)
  const [savingServings, setSavingServings] = useState(false)
  const [servingsError, setServingsError] = useState<string | null>(null)
  async function saveServings(next: number | null) {
    if (!slot) return
    setSavingServings(true)
    setServingsError(null)
    const updates = next === null ? { cook_servings: null, cook_servings_meal_id: null } : { cook_servings: next, cook_servings_meal_id: slot.meal_id ?? null }
    const { error } = await supabase
      .from('meal_plan_slots')
      .update(updates)
      .eq('id', slot.id)
    setSavingServings(false)
    if (error) {
      setServingsError('That could not be saved. Try again.')
      return
    }
    showSaved(slot.id, updates)
    setEditingServings(false)
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
    queryClient.invalidateQueries({ queryKey: ['grocery'] })
  }

  // Each person's share of what is made, changed by hand. Kept as servings on the slot each person
  // eats at while it has this meal. Changing one person's share makes up the rest from the others,
  // so the shares always come to what is made; what is made and the grocery list stay the same.
  const [editingPerson, setEditingPerson] = useState<string | null>(null)
  const [savingPerson, setSavingPerson] = useState(false)
  const [personError, setPersonError] = useState<string | null>(null)
  const shareKey = (group: PortionGroup, memberId: string) => `${group.slotId}:${memberId}`
  const changeableGroups = portionGroups.filter(group => !!group.slotId && !!group.mealId)
  const changeable = changeableGroups.flatMap(group => group.people.filter(person => !!person.memberId).map(person => ({ id: shareKey(group, person.memberId!), servings: person.servings })))
  const changeableTotal = changeable.reduce((sum, person) => sum + person.servings, 0)
  // What the people who can be changed may have together: no more than is made, and any spare
  // (extra or freezer portions) stays spare
  const shareRoom = Math.max(0, Math.min(changeableTotal, madeServings - (spokenFor - changeableTotal)))
  const sharesChanged = portionGroups.some(group => group.people.some(person => person.plannedServings !== undefined))
  async function saveShares(next: Map<string, number> | null) {
    setSavingPerson(true)
    setPersonError(null)
    const saves = changeableGroups.map(async group => {
      const kept: Record<string, number> = {}
      for (const person of group.people) {
        if (person.memberId) kept[person.memberId] = next?.get(shareKey(group, person.memberId)) ?? person.servings
      }
      const updates = next === null ? { member_servings: null, member_servings_meal_id: null } : { member_servings: kept, member_servings_meal_id: group.mealId ?? null }
      const { error } = await supabase.from('meal_plan_slots').update(updates).eq('id', group.slotId!)
      if (!error) showSaved(group.slotId!, updates)
      return error
    })
    const failed = (await Promise.all(saves)).some(Boolean)
    setSavingPerson(false)
    if (failed) {
      setPersonError('That could not be saved. Try again.')
      return
    }
    setEditingPerson(null)
    queryClient.invalidateQueries({ queryKey: ['meal-plan-slots'] })
  }
  // An exact number of servings for one person, on this day or on every day this cook feeds.
  // Nobody else changes: anything not handed out stays spare (extra or freezer portions)
  const [personText, setPersonText] = useState('')
  function saveExactServings(key: string, memberId: string, servings: number, everyDay: boolean) {
    const isThem = (id: string) => (everyDay ? id.endsWith(`:${memberId}`) : id === key)
    saveShares(new Map(changeable.map(person => [person.id, isThem(person.id) ? servings : person.servings])))
  }

  // What in the house matches what is being typed, to tap: shown by the page itself, as a
  // phone does not show a text box's own list of suggestions. And whether what is typed is
  // something the house has, or a food it does not know
  const typedName = withText.trim().toLowerCase()
  // Each typed word is found in the name, spaces and dashes aside ("multigrain" finds "Multi-grain")
  const bare = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const typedWords = typedName.split(/\s+/).map(bare).filter(Boolean)
  const chosenOwn = chosen ? undefined : customFoods.find(food => food.name.trim().toLowerCase() === typedName)
  const found = (names: string[]) => names.filter(name => name.toLowerCase() !== typedName && typedWords.every(word => bare(name).includes(word)))
  const matches = typedName === '' || chosen || chosenOwn ? [] : [...found(stockNames), ...found(ownFoodNames)].slice(0, 8)
  // How much of the chosen food the house has, all its packages together, to see or to use up
  const inHouse = chosen
    ? inventory.filter(item => item.removed_at === null && !item.is_leftover && item.food_name.trim().toLowerCase() === typedName)
    : []
  const inHouseGrams = inHouse.length === 0 ? null : inHouse.reduce<number | null>((sum, item) => {
    const left = Number(item.quantity_remaining)
    const grams = item.unit === 'kg' || item.unit === 'L' ? left * 1000
      : item.unit === 'g' || item.unit === 'ml' ? left
        : item.unit_size != null && Number(item.unit_size) > 0 ? left * Number(item.unit_size) : null
    return sum == null || grams == null ? null : sum + grams
  }, 0)
  const inHouseText = inHouse.length === 0 ? '' : inHouse.every(item => item.unit === inHouse[0].unit)
    ? `${Math.round(inHouse.reduce((sum, item) => sum + Number(item.quantity_remaining), 0) * 100) / 100} ${inHouse[0].unit}`
    : inHouseGrams != null ? sizeText(inHouseGrams) : ''
  // Each package of the chosen food on its own, with its brand: two spaghettis by name are two foods to the cook
  const gramsLeftOf = (item: (typeof inventory)[number]): number | null => {
    const left = Number(item.quantity_remaining)
    return item.unit === 'kg' || item.unit === 'L' ? left * 1000
      : item.unit === 'g' || item.unit === 'ml' ? left
        : item.unit_size != null && Number(item.unit_size) > 0 ? left * Number(item.unit_size) : null
  }
  const leftText = (item: (typeof inventory)[number]) => {
    const grams = gramsLeftOf(item)
    const liquid = item.unit === 'ml' || item.unit === 'L' || item.unit_size_unit === 'ml'
    if (grams == null) return `${Math.round(Number(item.quantity_remaining) * 100) / 100} ${item.unit} left`
    return grams >= 1000 ? `${Math.round(grams / 100) / 10} ${liquid ? 'L' : 'kg'} left` : `${Math.round(grams)} ${liquid ? 'ml' : 'g'} left`
  }
  const labelText = (item: (typeof inventory)[number]) =>
    item.serving_calories != null && item.serving_grams != null && Number(item.serving_grams) > 0
      ? `${Math.round(Number(item.serving_calories))} kcal · P ${Math.round(Number(item.serving_protein_g ?? 0) * 10) / 10} g per ${Math.round(Number(item.serving_grams))} g`
      : null
  const packages = inHouse.filter(item => Number(item.quantity_remaining) > 0)
  const showPackages = packages.length > 1 || packages.some(item => item.brand)
  // The brands the house has under a name, for the chips to tell them apart
  const brandsOf = (name: string) => [...new Set(inventory
    .filter(item => item.removed_at === null && !item.is_leftover && Number(item.quantity_remaining) > 0 && item.food_name === name && item.brand)
    .map(item => item.brand as string))]
  function useItAll() {
    if (inHouseGrams == null) return
    setSameAmount(false)
    setAmountUnit(measure.value)
    setAmountText(String(Math.round(inHouseGrams)))
  }
  const stockMatches = typedName === '' ? null : (
    <div className="basis-full" data-testid="peek-stock-matches">
      <p className="text-xs font-sans" style={{ color: chosen ? 'var(--color-primary)' : 'var(--ink-soft)' }}>
        {chosen
          ? `✓ ${chosen.food_name} is in your inventory${inHouseText ? `: you have ${inHouseText}${inHouseGrams != null && !/^[\d.]+ (g|ml)$/.test(inHouseText) ? ` (${sizeText(inHouseGrams)})` : ''}` : ''}`
          : chosenOwn
            ? `✓ ${chosenOwn.name} is one of your foods`
            : matches.length > 0 ? 'Not in your inventory or your foods as typed. Tap the one you mean:' : 'Not in your inventory or your foods: it is kept as typed, with the nutrition of the ingredient it replaces.'}
        {chosen && inHouseGrams != null && inHouseGrams > 0 && (
          <>
            {' '}
            <button type="button" onClick={useItAll} className="underline" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }} data-testid="peek-use-it-all">
              use it all
            </button>
          </>
        )}
      </p>
      {chosen && showPackages && (
        <ul className="mt-1 text-xs font-sans text-text/70" data-testid="peek-stock-packages">
          {packages.length > 1 && <li className="text-text/50">Tap the one to use:</li>}
          {packages.map(item => {
            const text = (
              <>
                <span className="font-medium text-text/80">{item.brand ?? 'No brand'}</span>
                {`: ${leftText(item)}`}
                {labelText(item) && <span className="text-text/50">{` · ${labelText(item)}`}</span>}
              </>
            )
            return (
              <li key={item.id}>
                {packages.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setPickedItemId(pickedItemId === item.id ? null : item.id)}
                    aria-pressed={pickedItemId === item.id}
                    aria-label={`Use the ${item.brand ?? 'unbranded'} ${item.food_name}`}
                    className="text-left"
                    style={{ background: 'none', border: 0, padding: '2px 0', font: 'inherit', cursor: 'pointer', color: 'inherit' }}
                  >
                    {pickedItemId === item.id ? '● ' : '○ '}{text}
                  </button>
                ) : text}
              </li>
            )
          })}
        </ul>
      )}
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1">
          {matches.map(stockName => (
            <button key={stockName} type="button" onClick={() => typeWith(stockName)} className="text-xs border border-accent/40 rounded-full px-2 py-1 text-text/80 hover:border-primary">
              {stockName}
              {brandsOf(stockName).length > 0 && <span className="text-text/50">{` · ${brandsOf(stockName).join(' / ')}`}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  /** The amount typed, for a food by this name: a count is turned into grams when the house knows what one weighs. */
  function typedAmount(foodName: string): { value: number; unit: SwapUnit; grams: number | null; atScale: number } | undefined {
    const value = Number(amountText)
    if (amountText.trim() === '' || !Number.isFinite(value) || value <= 0) return undefined
    // The units offered are those of the food chosen: its weight of one follows
    const sameFood = chosen && chosen.food_name.trim().toLowerCase() === foodName.trim().toLowerCase()
    const weightOfOne = sameFood ? gramsPerUnit(unitInForce) : unitInForce === 'g' || unitInForce === 'ml' ? 1 : null
    // What was typed is for the whole cook: kept as the amount for one making of the recipe
    const perRecipe = value / scale
    return { value: perRecipe, unit: unitInForce, grams: weightOfOne != null ? perRecipe * weightOfOne : null, atScale: scale }
  }

  /** Puts the weight the recipe uses of the ingredient, for the whole cook, in the amount box. */
  function fillSameAmount(grams: number) {
    setSameAmount(true)
    setAmountText(String(Math.round(grams * 10) / 10))
  }

  function add() {
    if (!planId || withText.trim() === '') return
    // An addition whose amount is being changed keeps its place
    if (editingAdditionId) {
      const amount = typedAmount(withText)
      if (!amount) return
      updateAddition.mutate({ id: editingAdditionId, amount }, { onSuccess: () => { setAdding(false); setEditingAdditionId(null); setWithText(''); setAmountText('') } })
      return
    }
    addIngredient.mutate(
      { planId, recipeId, name: withText, amount: typedAmount(withText) },
      { onSuccess: () => { setAdding(false); setWithText(''); setAmountText('') } },
    )
  }

  function openScratch(ingredientId: string, ingredientName: string) {
    setScratchId(ingredientId)
    setChangingId(null)
    setAdding(false)
    setScratchFailed(false)
    setScratchRecipeId(scratchRecipeFor(ingredientName, homemadeRecipes)?.id ?? homemadeRecipes[0]?.id ?? '')
    setScratchBatchesText('1')
  }

  /** Makes the ingredient from the house's own recipe this week: its lines for the batches are copied onto the swap. */
  async function saveScratch(ingredientName: string) {
    const homemade = homemadeRecipes.find(candidate => candidate.id === scratchRecipeId)
    const batches = Number(scratchBatchesText)
    if (!planId || !homemade || !Number.isFinite(batches) || batches <= 0) return
    setScratchSaving(true)
    setScratchFailed(false)
    const { data: lines, error } = await supabase
      .from('recipe_ingredients')
      .select('ingredient_type, ingredient_id, ingredient_name, quantity_grams, display_amount, display_unit, calories_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g')
      .eq('recipe_id', homemade.id)
      .order('sort_order')
    if (error || !lines || lines.length === 0) {
      setScratchSaving(false)
      setScratchFailed(true)
      return
    }
    // The batches typed are for the whole cook: kept for one making of the recipe
    const perMaking = batches / scale
    setSwap.mutate(
      {
        planId,
        recipeId,
        ingredientName,
        withName: homemade.name,
        scratch: { recipeId: homemade.id, batches: perMaking, lines: scratchLinesFor(lines as Parameters<typeof scratchLinesFor>[0], perMaking), atScale: scale },
      },
      {
        onSuccess: () => { setScratchSaving(false); setScratchId(null) },
        onError: () => { setScratchSaving(false); setScratchFailed(true) },
      },
    )
  }

  function save(ingredientName: string, withName: string | null) {
    if (!planId) return
    const amount = withName ? typedAmount(withName) : undefined
    // The package picked, when it is one of those by this name
    const itemId = withName && pickedItemId && inventory.some(item => item.id === pickedItemId && item.food_name.trim().toLowerCase() === withName.trim().toLowerCase()) ? pickedItemId : null
    setSwap.mutate({ planId, recipeId, ingredientName, withName, amount, itemId }, { onSuccess: () => { setChangingId(null); setWithText(''); setAmountText('') } })
  }

  /** A new amount for a swap already made: its food stays, and so does whether it is an always-swap or the house's own. */
  function saveSwapAmount(swapId: string) {
    const amount = typedAmount(withText)
    if (!amount) return
    const itemId = pickedItemId && inventory.some(item => item.id === pickedItemId && item.food_name.trim().toLowerCase() === withText.trim().toLowerCase()) ? pickedItemId : null
    updateAddition.mutate({ id: swapId, amount, itemId }, { onSuccess: () => { setChangingId(null); setWithText(''); setAmountText('') } })
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-label={recipe?.name ?? 'Recipe'}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-start justify-between gap-3 p-4 border-b border-accent/20">
          <div className="min-w-0">
            <h3 className="font-semibold text-text font-sans">{recipe?.name ?? (recipeLoading ? 'Loading…' : 'Recipe not found')}</h3>
            {recipe && (
              <p className="text-xs text-text/60 font-sans mt-0.5">
                Serves {recipe.servings}
                {perServing.calories > 0 && ` · per serving ${Math.round(perServing.calories)} kcal · P ${Math.round(perServing.protein)}g · C ${Math.round(perServing.carbs)}g · F ${Math.round(perServing.fat)}g${changedServing ? ', with this week’s changes' : ''}`}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close recipe"
            className="text-text/40 hover:text-text transition-colors text-xl leading-none"
          >
            &times;
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-4">
          {portionGroups.length > 0 && recipe && (
            <div className="mb-3" data-testid="recipe-peek-portions">
              <h4 className="text-xs font-semibold text-text/60 font-sans uppercase tracking-wide">Who gets how much</h4>
              {portionGroups.map((group, index) => (
                <div key={`${group.heading ?? ''}${group.label}`} className="mt-1">
                  <p className="text-xs text-text/60 font-sans">{group.heading ?? (index === 0 ? `Cooked for ${group.label}` : `Leftovers to pack for ${group.label}`)}</p>
                  <ul className="text-sm font-sans">
                    {group.people.map(person => {
                      // Whole eggs and slices, shared out among everyone this cook feeds
                      const said = portionWords(person.servings, madeServings, recipe.name ?? '', platePieces, { eaters: everyoneFed, me: everyoneFed.indexOf(person) }, piecesEach)
                      const key = person.memberId ? shareKey(group, person.memberId) : `${group.label}:${person.name}`
                      const canChange = !!group.slotId && !!group.mealId && !!person.memberId && changeable.length > 1
                      const tenth = Math.round(person.servings * 10) / 10
                      return (
                        <li key={person.name} className="py-0.5" data-testid="recipe-peek-person">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-text">{person.name}</span>
                            <span className="text-text/60 text-right">
                              {said}
                              {(!servedAsPieces || person.plannedServings !== undefined) && (
                                <>
                                  {' '}<span className="text-text/40">({[
                                    servedAsPieces ? '' : familyServingsText(person.servings, person.familyServing),
                                    person.plannedServings !== undefined ? `plan: ${portionWords(person.plannedServings, madeServings, recipe.name ?? '', platePieces, { eaters: everyoneFed, me: everyoneFed.indexOf(person) }, piecesEach)}` : '',
                                  ].filter(Boolean).join('; ')})</span>
                                </>
                              )}
                              {canChange && editingPerson !== key && (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    style={linkStyle}
                                    onClick={() => { setEditingPerson(key); setPersonError(null); setPersonText(String(tenth)) }}
                                    aria-label={`Change ${person.name}'s share at ${group.label}`}
                                  >
                                    change
                                  </button>
                                </>
                              )}
                            </span>
                          </div>
                          {editingPerson === key && (
                            <div className="flex flex-wrap items-center justify-end gap-1 mt-1" data-testid="recipe-peek-share-choices">
                              <span className="text-xs text-text/60">{person.name} gets</span>
                              {!servedAsPieces && shareChoices(shareRoom / madeServings).map(choice => (
                                <button
                                  key={choice.words}
                                  type="button"
                                  className="text-xs border border-accent/40 rounded-full px-2 py-0.5 text-text/80 hover:border-primary"
                                  disabled={savingPerson}
                                  onClick={() => saveShares(rebalanceShares(changeable, key, choice.fraction * madeServings, shareRoom))}
                                >
                                  {choice.words}
                                </button>
                              ))}
                              <button type="button" style={linkStyle} className="text-xs" onClick={() => setEditingPerson(null)}>cancel</button>
                            </div>
                          )}
                          {editingPerson === key && person.memberId && (() => {
                            const typed = Number(personText)
                            const ok = personText.trim() !== '' && typed >= 0 && typed < 1000
                            const exact = Math.round(typed * 100) / 100
                            return (
                              <div className="flex flex-wrap items-center justify-end gap-1 mt-1" data-testid="recipe-peek-exact-servings">
                                <span className="text-xs text-text/60">{servedAsPieces ? 'exactly' : 'or exactly'}</span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step={0.5}
                                  value={personText}
                                  onChange={event => setPersonText(event.target.value)}
                                  aria-label={`Servings for ${person.name}`}
                                  className="w-16 px-2 py-0.5 text-xs rounded border border-accent/20 bg-transparent text-text"
                                />
                                <span className="text-xs text-text/60">{servedAsPieces ? (exact === 1 ? servedAsPieces.one : servedAsPieces.many) : `serving${exact === 1 ? '' : 's'}`}</span>
                                <button type="button" className="btn btn-sm" disabled={savingPerson || !ok} onClick={() => saveExactServings(key, person.memberId!, exact, false)}>
                                  {changeableGroups.length > 1 ? 'this day' : 'Save'}
                                </button>
                                {changeableGroups.length > 1 && (
                                  <button type="button" className="btn btn-sm" disabled={savingPerson || !ok} onClick={() => saveExactServings(key, person.memberId!, exact, true)}>
                                    every day
                                  </button>
                                )}
                              </div>
                            )
                          })()}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
              {(sharesChanged || changeable.length > 1) && (
                <p className="text-xs font-sans mt-1">
                  {changeable.length > 1 && (
                    <button type="button" style={linkStyle} disabled={savingPerson} onClick={() => saveShares(evenShares(changeable, shareRoom))}>
                      share it evenly
                    </button>
                  )}
                  {sharesChanged && (
                    <>
                      {changeable.length > 1 && ' · '}
                      <button type="button" style={linkStyle} disabled={savingPerson} onClick={() => saveShares(null)}>
                        back to the plan's shares
                      </button>
                    </>
                  )}
                  {savingPerson && <span className="text-text/50"> Saving…</span>}
                </p>
              )}
              {spokenFor > madeServings * 1.02 && (
                <p className="text-xs font-sans mt-1" style={{ color: 'var(--tomato)' }} data-testid="recipe-peek-over">
                  These portions come to more than you are making. Change someone's share, or "change servings" below to make more.
                </p>
              )}
              {personError && <p className="text-xs font-sans mt-1" style={{ color: 'var(--tomato)' }}>{personError}</p>}
              <p className="text-xs text-text/50 font-sans mt-1">
                {spareShare >= 5 && (servedAsPieces
                  ? `${pieceCount(madeServings - spokenFor, servedAsPieces, piecesEach)} spare (guests, extra or freezer portions). `
                  : `About ${spareShare}% is spare (guests, extra or freezer portions). `)}
                Shares come from each person's targets. Picking a share for one person changes the others' to make up the rest; typing an exact number of servings changes only that person, and anything left over stays spare. What you make and the grocery list stay the same.
              </p>
              {breadSlices != null && (
                <p className="text-xs text-text/50 font-sans mt-1" data-testid="recipe-peek-sandwich">
                  Bread for sandwiches: 2 slices each, 1 for a child (cut in half){spareShare >= 5 ? ', and the spare ones' : ''}: {breadSlices} in all.
                </p>
              )}
              {rounded.length > 0 && (
                <p className="text-xs font-sans mt-1" style={{ color: 'var(--tomato)' }} data-testid="recipe-peek-rough">
                  Rough: {rounded.join(', ')} rounded to whole ones, so the batch is not exactly the planned size. Treat the shares as a guide.
                </p>
              )}
            </div>
          )}
          {makeRow && (
            <div className="mb-3 text-sm font-sans" data-testid="recipe-peek-day-before">
              <label className="flex items-center gap-2 flex-wrap">
                <span className="text-text">Make it</span>
                <select
                  value={makeOn}
                  disabled={savingMakeOn}
                  onChange={event => saveMakeOn(event.target.value)}
                  aria-label="Day to make it"
                  className="rounded border border-text/20 bg-surface px-2 py-1 text-sm"
                >
                  <option value="same">{`the day it's eaten${makeRow.day_index != null && weekStart ? ` (${planWeekday(weekStart, makeRow.day_index)})` : ''}`}</option>
                  <option value="before">{`the day before${makeRow.day_index != null && weekStart ? ` (${planWeekday(weekStart, makeRow.day_index - 1)})` : ''}`}</option>
                  {earlierDays.map(({ day, name }) => <option key={day} value={String(day)}>{name}</option>)}
                </select>
              </label>
              <span className="block text-xs text-text/50 mt-1">
                {course ? 'For this course only.' : 'For this meal only.'} On that day (the evening before, for the day before) the Today page offers to make it; that is its cook, and what it needs from the freezer is asked for in time.
              </span>
            </div>
          )}
          {slot && recipe && slot.meal_id && (() => {
            const plannedServings = Math.round(servings * (plannedCookScale != null && plannedCookScale > 0 ? plannedCookScale : 1) * 100) / 100
            // What is made: a total set by hand, else what each person gets (some may be set by hand)
            const making = servingsSet ?? Math.round(madeServings * 100) / 100
            const typed = Number(servingsText)
            return (
              <div className="mb-3 text-sm font-sans" data-testid="recipe-peek-servings">
                <p className="text-text">
                  Making {making} serving{making === 1 ? '' : 's'}
                  {servingsSet !== null && (
                    <span className="text-xs ml-1" style={{ color: 'var(--tomato)' }} data-testid="servings-set-note">
                      set by hand (the plan worked out {plannedServings})
                    </span>
                  )}
                </p>
                {editingServings ? (
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0.5}
                      step={0.5}
                      value={servingsText}
                      onChange={event => setServingsText(event.target.value)}
                      aria-label="Servings to make"
                      className="w-20 px-2 py-1 text-sm rounded border border-accent/20 bg-transparent text-text"
                    />
                    <span className="text-xs text-text/60">servings</span>
                    <button type="button" className="btn btn-sm" disabled={savingServings || !(typed > 0 && typed < 1000)} onClick={() => saveServings(Math.round(typed * 100) / 100)}>Save</button>
                    <button type="button" style={linkStyle} className="text-xs" onClick={() => setEditingServings(false)}>cancel</button>
                  </div>
                ) : (
                  <p className="text-xs text-text/50 mt-0.5">
                    <button type="button" style={linkStyle} onClick={() => { setServingsText(String(servingsSet ?? Math.round(plannedServings))); setEditingServings(true) }}>
                      change servings
                    </button>
                    {servingsSet !== null && (
                      <>
                        {' · '}
                        <button type="button" style={linkStyle} disabled={savingServings} onClick={() => saveServings(null)}>
                          back to the plan's {plannedServings}
                        </button>
                      </>
                    )}
                    {' '}For this meal only; the amounts below and the grocery list follow it.
                  </p>
                )}
                {servingsError && <p role="alert" className="text-xs text-red-600 mt-1">{servingsError}</p>}
              </div>
            )
          })()}
          <h4 className="text-xs font-semibold text-text/60 font-sans uppercase tracking-wide">Ingredients</h4>
          {planId && scale !== 1 && (
            <p className="text-xs text-text/60 font-sans mt-1" data-testid="cook-scale-note">
              The plan makes this recipe {scaleText}, for everyone eating it and the leftovers planned from it. An amount you type for a change is for the whole cook.
              <span className="block mt-1" role="group" aria-label="Which amounts to show">
                Showing{' '}
                <button type="button" aria-pressed={asCooked} onClick={() => setAsCooked(true)} style={{ ...linkStyle, fontWeight: asCooked ? 700 : 400, textDecoration: asCooked ? 'none' : 'underline' }}>
                  as cooked ({scaleText})
                </button>
                {' · '}
                <button type="button" aria-pressed={!asCooked} onClick={() => setAsCooked(false)} style={{ ...linkStyle, fontWeight: asCooked ? 400 : 700, textDecoration: asCooked ? 'underline' : 'none' }}>
                  as written
                </button>
              </span>
            </p>
          )}
          {ingredientsLoading ? (
            <p className="text-sm text-text/50 font-sans py-2">Loading…</p>
          ) : ingredients.length === 0 ? (
            <p className="text-sm text-text/50 font-sans py-2">This recipe has no ingredients yet.</p>
          ) : (
            <ul className="mt-1 divide-y divide-accent/10" data-testid="recipe-peek-ingredients">
              {ingredients.map(ing => {
                const shownScale = asCooked ? scale : 1
                // Eggs and other things counted whole come out as whole numbers
                const amount = formatIngredientQuantity(cookedIngredient(ing, shownScale, asCooked ? breadSlices : null, asCooked ? table : null))
                const name = ing.ingredient_name ?? 'Ingredient'
                // What the whole cook uses of it by weight: an amount typed for a change is for the whole cook
                const cookGrams = cookedIngredient(ing, scale, breadSlices, table).quantity_grams
                const swap = swapFor(recipeSwaps, recipeId, ing.ingredient_name)
                const amountChanged = !!swap && swap.action === 'swap' && !swap.with_recipe_id && !!swap.with_name && sameFood(swap.with_name, name)
                const skippedRule = swap ? undefined : ruleFor(swapRules.filter(rule => ruleSkips.some(skip => skip.recipe_id === recipeId && skip.rule_id === rule.id)), ing.ingredient_name)
                const skip = skippedRule ? ruleSkips.find(candidate => candidate.recipe_id === recipeId && candidate.rule_id === skippedRule.id) : undefined
                const canChange = !!planId && ing.ingredient_type === 'food' && !!ing.ingredient_name
                // A swap for another food, whose amount can be changed where it stands
                const otherFood = !!swap && swap.action === 'swap' && !!swap.with_name && !swap.with_recipe_id && !amountChanged
                const swapAmount = amountOnly && otherFood
                return (
                  <li key={ing.id} className="py-1.5 text-sm font-sans">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-text min-w-0">
                        <span style={swap && !amountChanged ? { textDecoration: 'line-through', opacity: 0.55 } : undefined}>{name}</span>
                        {amountChanged ? (
                          <span className="ml-2" data-testid="ingredient-amount-changed">
                            now {wholeCook(swap) || 'as written'}{swap?.with_item_id && inventory.find(item => item.id === swap.with_item_id)?.brand ? ` of the ${inventory.find(item => item.id === swap.with_item_id)?.brand}` : ''} this week
                          </span>
                        ) : swap && (
                          <span className="ml-2" data-testid="ingredient-swap">
                            {swap.action === 'omit'
                              ? 'left out'
                              : swap.with_recipe_id
                                ? `made from scratch: ${swap.with_name} (${batchText((swap.scratch_batches ?? 1) * scale)})`
                                : `using ${wholeCook(swap) ? `${wholeCook(swap)} ` : ''}${withBrand(swap.with_name ?? '', swap.with_item_id)}${swap.rule_id ? ' (always)' : swap.auto ? ' (from the house)' : ''}`}
                          </span>
                        )}
                      </span>
                      <span className="text-text/60 text-right shrink-0">
                        {amount.text}
                        {amount.grams && <span className="text-text/40"> {amount.grams}</span>}
                      </span>
                    </div>
                    {canChange && changingId !== ing.id && scratchId !== ing.id && (
                      <div className="text-xs text-text/50 mt-0.5">
                        {swap ? (
                          <>
                            <button
                              type="button"
                              style={linkStyle}
                              disabled={busy || skipRule.isPending}
                              onClick={() => swap.rule_id && planId
                                ? skipRule.mutate({ planId, recipeId, ruleId: swap.rule_id, swapId: swap.id })
                                : removeSwap.mutate(swap.id)}
                              aria-label={`Use ${name} as the recipe says${swap.rule_id ? ' this week' : ''}`}
                            >
                              as written{swap.rule_id ? ' this week' : ''}
                            </button>
                            {amountChanged && (
                              <>
                                {' · '}
                                <button type="button" style={linkStyle} onClick={() => openAmount(ing.id, name)} aria-label={`Change how much ${name} this week`}>
                                  change amount
                                </button>
                              </>
                            )}
                            {otherFood && (
                              <>
                                {' · '}
                                <button type="button" style={linkStyle} onClick={() => openSwapAmount(ing.id, swap)} aria-label={`Change how much ${swap.with_name} this week`}>
                                  change amount
                                </button>
                              </>
                            )}
                            {swap.action === 'swap' && swap.with_name && !swap.rule_id && !swap.with_recipe_id && !amountChanged && (
                              <>
                                {' · '}
                                <button type="button" style={linkStyle} disabled={addRule.isPending} onClick={() => addRule.mutate({ fromName: name, toName: swap.with_name! })} aria-label={`Always use ${swap.with_name} for ${name}`}>
                                  always do this
                                </button>
                              </>
                            )}
                            {swap.rule_id && <span>{' · '}an always-swap: change it under Settings, Always swaps</span>}
                          </>
                        ) : (
                          <>
                            {skippedRule && skip && planId && (
                              <span data-testid="rule-skipped">
                                as written this week, not your usual {skippedRule.to_name}{' · '}
                                <button type="button" style={linkStyle} disabled={unskipRule.isPending} onClick={() => unskipRule.mutate({ planId, skipId: skip.id })} aria-label={`Use ${skippedRule.to_name} for ${name} this week`}>
                                  use {skippedRule.to_name}
                                </button>
                                {' · '}
                              </span>
                            )}
                            <button type="button" style={linkStyle} onClick={() => openAmount(ing.id, name)} aria-label={`Change how much ${name} this week`}>
                              change amount
                            </button>
                            {' · '}
                            <button type="button" style={linkStyle} onClick={() => { setChangingId(ing.id); setAmountOnly(false); setScratchId(null); setAdding(false); setWithText(''); setAmountText(''); setSameAmount(false) }} aria-label={`Change ${name} for this week`}>
                              use something else
                            </button>
                            {' · '}
                            <button type="button" style={linkStyle} disabled={busy} onClick={() => save(ing.ingredient_name!, null)} aria-label={`Leave ${name} out this week`}>
                              leave out
                            </button>
                            {scratchRecipeFor(name, homemadeRecipes) && (
                              <>
                                {' · '}
                                <button type="button" style={linkStyle} onClick={() => openScratch(ing.id, name)} aria-label={`Make ${name} from scratch this week`}>
                                  make from scratch
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {canChange && scratchId === ing.id && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2" data-testid="peek-scratch-form">
                        <select
                          value={scratchRecipeId}
                          onChange={event => setScratchRecipeId(event.target.value)}
                          aria-label={`Homemade recipe to use for ${name}`}
                          className="flex-1 min-w-[140px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-1 py-1 text-sm"
                        >
                          {homemadeRecipes.map(homemade => <option key={homemade.id} value={homemade.id}>{homemade.name}</option>)}
                        </select>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={scratchBatchesText}
                          onChange={event => setScratchBatchesText(event.target.value)}
                          aria-label="How many batches"
                          className="w-[64px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                        />
                        <span className="text-sm text-text/70">batch{Number(scratchBatchesText) === 1 ? '' : 'es'}</span>
                        <p className="basis-full text-xs text-text/60 font-sans">
                          {(() => {
                            const homemade = homemadeRecipes.find(candidate => candidate.id === scratchRecipeId)
                            return `The ${scale === 1 ? 'recipe' : 'cook'} uses ${amount.text}${amount.grams ? ` ${amount.grams}` : ''} of ${name}.${homemade ? ` One batch of ${homemade.name} makes ${homemade.servings} serving${homemade.servings === 1 ? '' : 's'}.` : ''} Its ingredients go on the grocery list and its steps come first, this week only.`
                          })()}
                        </p>
                        <button type="button" className="btn btn-sm" disabled={busy || scratchSaving || !scratchRecipeId || !(Number(scratchBatchesText) > 0)} onClick={() => saveScratch(name)}>Make from scratch</button>
                        <button type="button" className="text-xs text-text/60" style={linkStyle} onClick={() => setScratchId(null)}>cancel</button>
                        {scratchFailed && <p role="alert" className="basis-full text-xs text-red-600">That could not be saved. Try again.</p>}
                      </div>
                    )}
                    {canChange && changingId === ing.id && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {swapAmount ? (
                          <p className="basis-full text-xs text-text/60 font-sans" data-testid="peek-swap-amount">
                            How much {swap.with_name} in place of the {name}{scale === 1 ? '' : ', in all for this cook'}, this week only{wholeCook(swap) ? ` (now ${wholeCook(swap)})` : ''}.
                          </p>
                        ) : amountOnly ? (
                          <p className="basis-full text-xs text-text/60 font-sans" data-testid="peek-amount-only">
                            How much {name} {scale === 1 ? 'the recipe uses' : 'in all for this cook'}, this week only (now {amount.text}{amount.grams ? ` ${amount.grams}` : ''}).
                          </p>
                        ) : (
                          <input
                            type="text"
                            value={withText}
                            onChange={event => typeWith(event.target.value)}
                            maxLength={200}
                            placeholder="Use instead…"
                            aria-label={`Use instead of ${name}`}
                            className="flex-1 min-w-[140px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                          />
                        )}
                        {(!amountOnly || chosen) && stockMatches}
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={amountText}
                          onChange={event => { setAmountText(event.target.value); setSameAmount(false) }}
                          placeholder={scale === 1 ? 'How much' : 'How much in all'}
                          aria-label={swapAmount ? `How much ${swap.with_name}` : amountOnly ? `How much ${name}` : `How much to use instead of ${name}`}
                          className="w-[92px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                        />
                        <select
                          value={unitInForce}
                          onChange={event => { setAmountUnit(event.target.value as SwapUnit); setSameAmount(false) }}
                          aria-label="Unit of the amount"
                          className="bg-transparent border border-accent/30 rounded-[--radius-btn] px-1 py-1 text-sm"
                        >
                          {unitOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                        {(!amountOnly || swapAmount) && cookGrams > 0 && (
                          <button type="button" className="text-xs" style={linkStyle} onClick={() => fillSameAmount(cookGrams)} aria-label={`Use the same amount as the ${name}`} data-testid="peek-same-amount">
                            same amount ({sizeText(cookGrams)})
                          </button>
                        )}
                        {amountLine}
                        <button type="button" className="btn btn-sm" disabled={busy || withText.trim() === '' || (amountOnly && amountText.trim() === '')} onClick={() => swapAmount ? saveSwapAmount(swap.id) : save(ing.ingredient_name!, withText)}>{amountOnly ? 'Save amount' : 'Use this'}</button>
                        {!amountOnly && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => save(ing.ingredient_name!, null)}>Leave out</button>}
                        {homemadeRecipes.length > 0 && (
                          <button type="button" className="text-xs text-text/60" style={linkStyle} onClick={() => openScratch(ing.id, name)}>make from scratch</button>
                        )}
                        <button type="button" className="text-xs text-text/60" style={linkStyle} onClick={() => setChangingId(null)}>cancel</button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {planId && additions.length > 0 && (
            <ul className="divide-y divide-accent/10" data-testid="recipe-peek-additions">
              {additions.map(addition => (
                <li key={addition.id} className="py-1.5 text-sm font-sans flex items-baseline justify-between gap-3">
                  <span className="text-text min-w-0">
                    {addition.ingredient_name}
                    <span className="ml-2 text-xs text-text/50">added this week</span>
                    <button
                      type="button"
                      className="ml-2 text-xs text-text/50"
                      style={linkStyle}
                      disabled={busy}
                      onClick={() => {
                        setAdding(true)
                        setChangingId(null)
                        setEditingAdditionId(addition.id)
                        setSameAmount(false)
                        setWithText(addition.ingredient_name)
                        setAmountUnit(addition.with_unit ?? 'g')
                        setAmountText(addition.with_amount != null ? String(Math.round(cookAmount(addition)! * 100) / 100) : '')
                      }}
                      aria-label={`Change how much ${addition.ingredient_name}`}
                    >
                      change amount
                    </button>
                    <button type="button" className="ml-2 text-xs text-text/50" style={linkStyle} disabled={busy} onClick={() => removeSwap.mutate(addition.id)} aria-label={`Take ${addition.ingredient_name} out again`}>
                      remove
                    </button>
                  </span>
                  <span className="text-text/60 text-right shrink-0">{wholeCook(addition) || '1'}</span>
                </li>
              ))}
            </ul>
          )}
          {planId && !ingredientsLoading && (
            adding ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={withText}
                  onChange={event => typeWith(event.target.value)}
                  maxLength={200}
                  placeholder="What to add…"
                  aria-label="Ingredient to add for this week"
                  readOnly={!!editingAdditionId}
                  className="flex-1 min-w-[140px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                />
                {stockMatches}
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={amountText}
                  onChange={event => setAmountText(event.target.value)}
                  placeholder={scale === 1 ? 'How much' : 'How much in all'}
                  aria-label="How much to add"
                  className="w-[92px] bg-transparent border border-accent/30 rounded-[--radius-btn] px-2 py-1 text-sm"
                />
                <select
                  value={unitInForce}
                  onChange={event => setAmountUnit(event.target.value as SwapUnit)}
                  aria-label="Unit of the amount to add"
                  className="bg-transparent border border-accent/30 rounded-[--radius-btn] px-1 py-1 text-sm"
                >
                  {unitOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                {amountLine}
                <button type="button" className="btn btn-sm" disabled={busy || withText.trim() === '' || (!!editingAdditionId && typedGrams == null && amountText.trim() === '')} onClick={add}>{editingAdditionId ? 'Save amount' : 'Add'}</button>
                <button type="button" className="text-xs text-text/60" style={linkStyle} onClick={() => { setAdding(false); setEditingAdditionId(null) }}>cancel</button>
              </div>
            ) : (
              <button
                type="button"
                className="text-xs text-text/60 mt-2"
                style={linkStyle}
                onClick={() => { setAdding(true); setChangingId(null); setEditingAdditionId(null); setWithText(''); setAmountText(''); setSameAmount(false) }}
              >
                + add an ingredient for this week
              </button>
            )
          )}
          {(setSwap.isError || removeSwap.isError || addIngredient.isError || updateAddition.isError) && (
            <p role="alert" className="mt-2 text-xs text-red-600">That change could not be saved. Try again.</p>
          )}
          {planId && changes.length > 0 && (
            <p className="text-xs text-text/60 font-sans mt-2" data-testid="swap-note">
              Changes are for this week only; the recipe is not changed. Leave the amount blank to use the recipe's own. Regenerate the grocery list to bring it up to date. The calories shown are still the recipe as written.
            </p>
          )}

          {recipeSwaps.filter(swap => swap.with_recipe_id).map(swap => (
            <ScratchSteps key={swap.id} recipeId={swap.with_recipe_id!} batches={(swap.scratch_batches ?? 1) * scale} />
          ))}
          {steps.length > 0 && (
            <>
              <h4 className="text-xs font-semibold text-text/60 font-sans uppercase tracking-wide mt-4">Steps</h4>
              <ol className="mt-1 list-decimal pl-5 space-y-1.5">
                {steps.map(step => (
                  <li key={step.id} className="text-sm text-text font-sans">{step.text}</li>
                ))}
              </ol>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 p-3 border-t border-accent/20">
          <button onClick={onClose} className="rounded-[--radius-btn] px-4 py-2 text-sm text-text/60 hover:text-text transition-colors">
            Close
          </button>
          <button onClick={onOpenFull} className="btn btn-sm">
            Open full recipe
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
