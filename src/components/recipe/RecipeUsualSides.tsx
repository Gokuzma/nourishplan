import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useRecipes, useRecipeMacros } from '../../hooks/useRecipes'
import { useInventoryItems } from '../../hooks/useInventory'
import { useCustomFoods } from '../../hooks/useCustomFoods'
import { homeFoods } from '../../lib/savedFoods'
import { useChangeRecipeSides, useRecipeSides, type NewRecipeSide, type RecipeSide } from '../../hooks/useRecipeSides'
import { matchesSearch } from '../../utils/search'
import { isNotAMeal } from '../../utils/recipeSupply'

interface RecipeUsualSidesProps {
  recipeId: string
  mealTypes: string[]
}

const MAX_SHOWN = 6
const AMOUNTS = [0.5, 1, 1.5, 2, 3]
// Things eaten whole, one each, whatever the appetite: a child has a whole bun, not half of one
const EATEN_WHOLE = /\b(buns?|rolls?|tortillas?|wraps?|naans?|pitas?|bagels?|shells?|english muffins?|biscuits?)\b/i
const inputClass = 'w-full px-2 py-1.5 text-sm rounded-lg border border-accent/30 bg-transparent text-text font-sans'
const round = (value: number) => Math.round(value * 100) / 100

interface Choice extends NewRecipeSide {
  key: string
  /** "recipe", "freezer", "my food" */
  where: string
}

/**
 * A main recipe's usual sides (the bun with the pulled pork, the rice with the
 * curry). They are put on the plan with the recipe whenever it is planned,
 * and one serving of the recipe is sized to leave room for them. Each person
 * has their share of a side (a child's half of the rice), except one eaten
 * whole (a bun), which everyone has whole.
 */
export function RecipeUsualSides({ recipeId, mealTypes }: RecipeUsualSidesProps) {
  const { data: sides = [] } = useRecipeSides(recipeId)
  const { data: macrosById } = useRecipeMacros()
  const { add, change, remove } = useChangeRecipeSides(recipeId)
  const [open, setOpen] = useState(false)
  const busy = add.isPending || change.isPending || remove.isPending
  const failed = add.isError || change.isError || remove.isError

  // A side, a dessert, a drink or a sauce is not a meal: nothing goes with it
  if (isNotAMeal(mealTypes)) return null

  const caloriesOf = (side: RecipeSide) => side.side_recipe_id
    ? macrosById?.get(side.side_recipe_id)?.calories ?? side.calories
    : side.calories * side.servings_each

  return (
    <div className="flex flex-col gap-1 py-3 border-t border-accent/20" data-testid="recipe-usual-sides">
      <span className="text-sm font-medium text-text font-sans">Usual sides</span>
      <span className="text-xs text-text/50 font-sans">
        {sides.length === 0
          ? 'What this is usually eaten with. It goes on the plan with the recipe, and a serving leaves room for it.'
          : 'These go on the plan with the recipe, and a serving leaves room for them.'}
        {failed && <span role="alert" className="text-red-600"> · could not save, try again</span>}
      </span>
      {sides.map(side => (
        <div key={side.id} className="flex items-center gap-2 flex-wrap text-sm text-text font-sans" data-testid="recipe-usual-side">
          <span className="flex-1 min-w-[8rem]">
            {side.side_recipe_id
              ? <Link to={`/recipes/${side.side_recipe_id}`} className="underline">{side.name}</Link>
              : side.name}
            <span className="text-text/50"> · {Math.round(caloriesOf(side))} kcal</span>
          </span>
          {!side.side_recipe_id && (
            <select
              value={side.servings_each}
              disabled={busy}
              onChange={event => change.mutate({ id: side.id, updates: { servings_each: Number(event.target.value) } })}
              aria-label={`Servings of ${side.name} with a full portion`}
              className="rounded-[--radius-btn] border border-secondary bg-background px-1 py-1 text-xs text-text"
            >
              {[...new Set([...AMOUNTS, side.servings_each])].sort((a, b) => a - b).map(amount => (
                <option key={amount} value={amount}>{round(amount)} serving{amount === 1 ? '' : 's'}</option>
              ))}
            </select>
          )}
          <label className="text-xs text-text/70 inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={side.whole}
              disabled={busy}
              onChange={event => change.mutate({ id: side.id, updates: { whole: event.target.checked } })}
              aria-label={`Everyone has ${side.name} whole`}
            />
            same for everyone
          </label>
          <button
            type="button"
            onClick={() => remove.mutate(side.id)}
            disabled={busy}
            aria-label={`Remove ${side.name} from the usual sides`}
            className="text-text/40 hover:text-text text-base leading-none"
          >
            &times;
          </button>
        </div>
      ))}
      {open ? (
        <UsualSidePicker
          recipeId={recipeId}
          taken={sides}
          saving={add.isPending}
          onPick={async choice => {
            await add.mutateAsync({ ...choice, sortOrder: sides.length })
            setOpen(false)
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="text-xs text-primary underline text-left font-sans">
          + add a usual side
        </button>
      )}
    </div>
  )
}

interface UsualSidePickerProps {
  recipeId: string
  taken: RecipeSide[]
  saving: boolean
  onPick: (choice: NewRecipeSide) => Promise<void>
  onCancel: () => void
}

/** Finds a side by name among the household's recipes (sides first), the food in the house and its own foods. */
function UsualSidePicker({ recipeId, taken, saving, onPick, onCancel }: UsualSidePickerProps) {
  const { data: recipes = [] } = useRecipes()
  const { data: macrosById } = useRecipeMacros()
  const { data: inventory = [] } = useInventoryItems()
  const { data: savedFoods = [] } = useCustomFoods()
  const customFoods = homeFoods(savedFoods)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const takenRecipes = new Set(taken.map(side => side.side_recipe_id))
  const takenNames = new Set(taken.map(side => side.name.toLowerCase()))
  const isSide = (types: string[] | null | undefined) => (types ?? []).includes('Side')
  const recipeChoices: Choice[] = recipes
    .filter(recipe => recipe.id !== recipeId && !takenRecipes.has(recipe.id) && !(recipe.meal_types ?? []).some(type => type === 'Dessert' || type === 'Beverage' || type === 'Ingredient'))
    .sort((a, b) => Number(isSide(b.meal_types)) - Number(isSide(a.meal_types)))
    .map(recipe => {
      const one = macrosById?.get(recipe.id)
      return {
        key: `recipe:${recipe.id}`, where: isSide(recipe.meal_types) ? 'side recipe' : 'recipe', name: recipe.name, sideRecipeId: recipe.id,
        calories: one?.calories ?? 0, protein_g: one?.protein ?? 0, carbs_g: one?.carbs ?? 0, fat_g: one?.fat ?? 0,
        servingsEach: 1, whole: EATEN_WHOLE.test(recipe.name),
      }
    })
  const inStock: Choice[] = inventory
    .filter(item => item.removed_at === null && Number(item.quantity_remaining) > 0 && !item.is_leftover && item.serving_calories != null)
    .map(item => ({
      key: `stock:${item.id}`, where: item.storage_location, name: item.food_name, inventoryItemId: item.id,
      calories: Number(item.serving_calories ?? 0), protein_g: Number(item.serving_protein_g ?? 0), carbs_g: Number(item.serving_carbs_g ?? 0), fat_g: Number(item.serving_fat_g ?? 0),
      servingsEach: 1, whole: EATEN_WHOLE.test(item.food_name),
    }))
  const stockNames = new Set(inStock.map(food => food.name.toLowerCase()))
  const ownFoods: Choice[] = customFoods
    .filter(food => !stockNames.has(food.name.toLowerCase()))
    .map(food => {
      const grams = Number(food.serving_grams) > 0 ? Number(food.serving_grams) : 100
      const per = (value: number | null | undefined) => (Number(value ?? 0) * grams) / 100
      return {
        key: `own:${food.id}`, where: 'my food', name: food.name,
        calories: per(food.calories_per_100g), protein_g: per(food.protein_per_100g), carbs_g: per(food.carbs_per_100g), fat_g: per(food.fat_per_100g),
        servingsEach: 1, whole: EATEN_WHOLE.test(food.name),
      }
    })
  const all = [...recipeChoices, ...inStock, ...ownFoods].filter(choice => !takenNames.has(choice.name.toLowerCase()))
  // With nothing typed: the side recipes, the likeliest picks
  const matches = search.trim() === '' ? all.filter(choice => choice.where === 'side recipe') : all.filter(choice => matchesSearch(choice.name, search))

  async function pick(choice: Choice) {
    setError(null)
    if (choice.sideRecipeId && !macrosById?.has(choice.sideRecipeId)) {
      setError('Could not read the nutrition of that recipe. Try again.')
      return
    }
    try {
      await onPick({
        name: choice.name, sideRecipeId: choice.sideRecipeId, inventoryItemId: choice.inventoryItemId,
        calories: round(choice.calories), protein_g: round(choice.protein_g), carbs_g: round(choice.carbs_g), fat_g: round(choice.fat_g),
        servingsEach: choice.servingsEach, whole: choice.whole,
      })
    } catch {
      setError('Could not save. Try again.')
    }
  }

  return (
    <div className="mt-1 flex flex-col gap-2 rounded-lg border border-accent/30 p-2 font-sans" data-testid="usual-side-picker">
      <input
        type="text"
        value={search}
        onChange={event => setSearch(event.target.value)}
        placeholder="Search recipes and the food you have"
        aria-label="Usual side to add"
        className={inputClass}
        autoFocus
      />
      <div className="flex flex-col">
        {matches.slice(0, MAX_SHOWN).map(choice => (
          <button
            key={choice.key}
            type="button"
            onClick={() => pick(choice)}
            disabled={saving}
            className="text-sm text-text text-left py-1 hover:text-primary disabled:opacity-60"
          >
            {choice.name} <span className="text-text/50">({choice.where}) · {Math.round(choice.calories)} kcal a serving</span>
          </button>
        ))}
        {matches.length === 0 && <p className="text-xs text-text/50">{search.trim() === '' ? 'Type to search.' : 'Nothing by that name.'}</p>}
        {matches.length > MAX_SHOWN && <p className="text-[11px] text-text/50">Keep typing to narrow {matches.length} matches.</p>}
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <button type="button" onClick={onCancel} className="text-xs text-primary underline text-left">Cancel</button>
    </div>
  )
}
