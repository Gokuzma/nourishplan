import { useState } from 'react'
import { PortionStepper } from './PortionStepper'
import { useRecipe } from '../../hooks/useRecipes'
import { mealUnits } from '../../utils/portionUnits'

interface MealAmountStepperProps {
  recipeId: string
  /** How many times the plan makes the recipe for this cook. */
  cookScale?: number
  /** The amount in servings: what the log entry stores. */
  servings: number
  onChange: (servings: number) => void
}

/**
 * How much of a cooked recipe someone ate, counted the way it was served:
 * in servings, as a share of the whole batch ("about a third of the pan"),
 * or in grams of the finished dish once a batch has been weighed.
 */
export function MealAmountStepper({ recipeId, cookScale, servings, onChange }: MealAmountStepperProps) {
  const { data: recipe } = useRecipe(recipeId)
  const units = mealUnits(recipe?.servings ?? 0, cookScale, recipe?.cooked_grams_per_serving)
  const [unitName, setUnitName] = useState(units[0].description)
  const unit = units.find(candidate => candidate.description === unitName) ?? units[0]

  return (
    <>
      <PortionStepper
        value={Math.round((servings / unit.grams) * 100) / 100}
        onChange={value => onChange(value * unit.grams)}
        units={units}
        selectedUnit={unit}
        onUnitChange={next => setUnitName(next.description)}
        step={unit.description === 'servings' ? 0.25 : unit.description === 'g cooked' ? 10 : 5}
      />
      {unit.description !== 'servings' && (
        <p className="text-xs text-text/50 mt-1" data-testid="meal-amount-servings">
          That is {Math.round(servings * 100) / 100} servings.
        </p>
      )}
    </>
  )
}
