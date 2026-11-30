import { createPortal } from 'react-dom'
import { useRecipe, useRecipeIngredients } from '../../hooks/useRecipes'
import { formatIngredientQuantity } from '../../utils/ingredientDisplay'

interface RecipePeekProps {
  recipeId: string
  onOpenFull: () => void
  onClose: () => void
}

/**
 * A planned meal's recipe shown over the Plan page: what it is made of, what a
 * serving gives, and the steps when it has them. Read-only; "Open full recipe"
 * goes to the recipe page for editing. Portaled to body (L-054).
 */
export function RecipePeek({ recipeId, onOpenFull, onClose }: RecipePeekProps) {
  const { data: recipe, isPending: recipeLoading } = useRecipe(recipeId)
  const { data: ingredients = [], isPending: ingredientsLoading } = useRecipeIngredients(recipeId)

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
                {total.calories > 0 && ` · per serving ${Math.round(total.calories / servings)} kcal · P ${Math.round(total.protein / servings)}g · C ${Math.round(total.carbs / servings)}g · F ${Math.round(total.fat / servings)}g`}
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
          <h4 className="text-xs font-semibold text-text/60 font-sans uppercase tracking-wide">Ingredients</h4>
          {ingredientsLoading ? (
            <p className="text-sm text-text/50 font-sans py-2">Loading…</p>
          ) : ingredients.length === 0 ? (
            <p className="text-sm text-text/50 font-sans py-2">This recipe has no ingredients yet.</p>
          ) : (
            <ul className="mt-1 divide-y divide-accent/10" data-testid="recipe-peek-ingredients">
              {ingredients.map(ing => {
                const amount = formatIngredientQuantity(ing)
                return (
                  <li key={ing.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm font-sans">
                    <span className="text-text">{ing.ingredient_name ?? 'Ingredient'}</span>
                    <span className="text-text/60 text-right shrink-0">
                      {amount.text}
                      {amount.grams && <span className="text-text/40"> {amount.grams}</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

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
