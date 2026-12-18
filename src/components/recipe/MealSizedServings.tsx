import { useHousehold } from '../../hooks/useHousehold'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'
import { useUpdateRecipe } from '../../hooks/useRecipes'
import { fullPortionCalories, mealSizedServings, servingCalories, servingPiece } from '../../../supabase/functions/_shared/recipeServings'
import type { Recipe } from '../../types/database'

interface MealSizedServingsProps {
  recipe: Pick<Recipe, 'id' | 'name' | 'servings' | 'written_servings' | 'meal_types' | 'needs_side'>
  /** All the recipe's calories, every serving together, from its ingredients' saved values. */
  totalCalories: number
}

const halves = (servings: number) => String(Math.round(servings * 100) / 100)

/**
 * Under a recipe's servings, for a household served set shares of a full portion (a parent 1, a
 * child ½): how one serving compares with a full portion's meal, and a button to count the
 * servings that way when they are not. Nothing for a side, a dessert or a sauce.
 */
export function MealSizedServings({ recipe, totalCalories }: MealSizedServingsProps) {
  const { data: membership } = useHousehold()
  const { data: targets = [] } = useNutritionTargets(membership?.household_id)
  const updateRecipe = useUpdateRecipe()

  const full = fullPortionCalories(targets.map(target => ({ calories: target.calories, fraction: target.portion_fraction != null ? Number(target.portion_fraction) : null })))
  if (full === null || !(totalCalories > 0) || !(recipe.servings > 0)) return null
  const caloriesPerServing = totalCalories / recipe.servings
  const meal = servingCalories(recipe.meal_types, recipe.needs_side, full)
  if (meal === null) return null
  const written = recipe.written_servings ?? recipe.servings
  const sized = mealSizedServings({ name: recipe.name, writtenServings: written, totalCalories, mealTypes: recipe.meal_types, needsSide: recipe.needs_side }, full)
  if (sized === null) return null

  const percent = Math.round((caloriesPerServing / meal) * 100)
  const pieces = servingPiece(recipe.name) && recipe.written_servings && recipe.written_servings !== recipe.servings
    ? ` (${halves(recipe.written_servings / recipe.servings)} ${servingPiece(recipe.name)!.many} each)`
    : ''
  const matches = Math.abs(sized - recipe.servings) < 0.01
  return (
    <p className="serif-italic" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
      One serving{pieces} is {percent}% of a full portion’s meal (about {Math.round(meal)} kcal).
      {recipe.written_servings != null && recipe.written_servings !== recipe.servings && ` Written to make ${halves(recipe.written_servings)}.`}
      {!matches && (
        <>
          {' '}
          <button
            type="button"
            className="underline"
            style={{ color: 'var(--ink)' }}
            disabled={updateRecipe.isPending}
            onClick={() => updateRecipe.mutate({ id: recipe.id, updates: { servings: sized, written_servings: written } })}
          >
            Count it as {halves(sized)} meal-sized serving{sized === 1 ? '' : 's'}
          </button>
        </>
      )}
    </p>
  )
}
