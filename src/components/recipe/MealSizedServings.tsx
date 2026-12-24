import { useHousehold } from '../../hooks/useHousehold'
import { useNutritionTargets } from '../../hooks/useNutritionTargets'
import { useUpdateRecipe } from '../../hooks/useRecipes'
import { useRecipeMacros } from '../../hooks/useRecipes'
import { useRecipeSides, usualSideCalories } from '../../hooks/useRecipeSides'
import { LIGHT_MEAL } from '../../utils/planPortions'
import { fullPortionCalories, mealCalories, mealSizedServings, servingPiece } from '../../../supabase/functions/_shared/recipeServings'
import type { Recipe } from '../../types/database'

interface MealSizedServingsProps {
  recipe: Pick<Recipe, 'id' | 'name' | 'servings' | 'written_servings' | 'meal_types'>
  /** All the recipe's calories, every serving together, from its ingredients' saved values. */
  totalCalories: number
  /** The grams of it that are eaten, every serving together (see eatenGrams). */
  totalGrams: number
}

const halves = (servings: number) => String(Math.round(servings * 100) / 100)

/**
 * Under a recipe's servings, for a household served set shares of a full portion (a parent 1, a
 * child ½): how one serving, with the recipe's usual sides, compares with a full portion's
 * meal, and a button to count the servings that way when they are not. Nothing for a side, a
 * dessert or a sauce.
 */
export function MealSizedServings({ recipe, totalCalories, totalGrams }: MealSizedServingsProps) {
  const { data: membership } = useHousehold()
  const { data: targets = [] } = useNutritionTargets(membership?.household_id)
  const updateRecipe = useUpdateRecipe()
  const { data: sides = [] } = useRecipeSides(recipe.id)
  const { data: macrosById } = useRecipeMacros()

  const full = fullPortionCalories(targets.map(target => ({ calories: target.calories, fraction: target.portion_fraction != null ? Number(target.portion_fraction) : null })))
  if (full === null || !(totalCalories > 0) || !(recipe.servings > 0)) return null
  const caloriesPerServing = totalCalories / recipe.servings
  const meal = mealCalories(recipe.meal_types, full)
  if (meal === null) return null
  const sideCalories = usualSideCalories(sides, macrosById)
  const written = recipe.written_servings ?? recipe.servings
  const sized = mealSizedServings({ name: recipe.name, writtenServings: written, totalCalories, totalGrams, mealTypes: recipe.meal_types, sideCalories }, full)
  if (sized === null) return null

  const percent = Math.round(((caloriesPerServing + sideCalories) / meal) * 100)
  const pieces = servingPiece(recipe.name) && recipe.written_servings && recipe.written_servings !== recipe.servings
    ? ` (${halves(recipe.written_servings / recipe.servings)} ${servingPiece(recipe.name)!.many} each)`
    : ''
  // Held to a normal portion, so it falls short of the meal's calories: say what makes up the rest
  const light = (totalCalories / sized + sideCalories) / meal < LIGHT_MEAL
  const matches = Math.abs(sized - recipe.servings) < 0.01
  return (
    <p className="serif-italic" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
      One serving{pieces}{sides.length > 0 ? ` with its usual side${sides.length === 1 ? '' : 's'}` : ''} is {percent}% of a full portion’s meal (about {Math.round(meal)} kcal).
      {recipe.written_servings != null && recipe.written_servings !== recipe.servings && ` Written to make ${halves(recipe.written_servings)}.`}
      {matches && light && ' That is a normal portion, so it is a light meal: a side or a snack makes up the rest.'}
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
            Count it as {halves(sized)} {light ? 'normal' : 'meal-sized'} serving{sized === 1 ? '' : 's'}
          </button>
        </>
      )}
    </p>
  )
}
