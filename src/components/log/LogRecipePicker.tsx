import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useRecipes } from '../../hooks/useRecipes'
import { useGetOrCreateMealForRecipe, useMeal } from '../../hooks/useMeals'
import { DEFAULT_SLOTS } from '../../utils/mealPlan'
import { LogMealModal } from './LogMealModal'
import { matchesSearch } from '../../utils/search'

interface LogRecipePickerProps {
  logDate: string
  memberId: string
  memberType: 'user' | 'profile'
  planId?: string
  /** The meal it is logged in, when one was chosen already. */
  slotName?: string
  /** Meals planned earlier this week, offered first: the leftovers that may be in the fridge. */
  earlier?: { mealId: string; name: string; servings?: number }[]
  onClose: () => void
}

function slotForNow(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Breakfast'
  if (hour < 15) return 'Lunch'
  if (hour < 21) return 'Dinner'
  return 'Snacks'
}

// A recipe eaten that the plan did not have in that meal: pick the recipe and
// the meal, then the amount as for a planned meal.
export function LogRecipePicker({ logDate, memberId, memberType, planId, slotName: chosenSlot, earlier = [], onClose }: LogRecipePickerProps) {
  const { data: recipes = [], isLoading } = useRecipes()
  const getMeal = useGetOrCreateMealForRecipe()
  const [search, setSearch] = useState('')
  const [slotName, setSlotName] = useState(() => chosenSlot ?? slotForNow())
  const [mealId, setMealId] = useState<string | null>(null)
  // The portion the plan gave this person of a meal picked from earlier in the week
  const [servings, setServings] = useState<number | undefined>(undefined)
  const { data: meal } = useMeal(mealId ?? '')

  if (mealId && meal) {
    return (
      <LogMealModal
        isOpen
        onClose={onClose}
        meal={meal}
        slotName={slotName}
        logDate={logDate}
        memberId={memberId}
        memberType={memberType}
        planId={planId}
        suggestedServings={servings}
      />
    )
  }

  const shown = recipes.filter(recipe => matchesSearch(recipe.name, search))

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md p-5 max-h-[85vh] flex flex-col" role="dialog" aria-label="Log a recipe" data-testid="log-recipe-picker">
        <div className="flex items-start justify-between mb-3">
          <h2 className="font-bold text-lg text-primary">Log a recipe</h2>
          <button onClick={onClose} className="text-text/40 hover:text-text transition-colors p-1" aria-label="Close">×</button>
        </div>
        <div className="flex gap-1.5 flex-wrap mb-3" role="group" aria-label="Which meal">
          {DEFAULT_SLOTS.map(slot => (
            <button
              key={slot}
              type="button"
              onClick={() => setSlotName(slot)}
              aria-pressed={slotName === slot}
              className={`rounded-full px-3 py-1 text-xs border transition-colors ${slotName === slot ? 'bg-primary text-white border-primary' : 'border-secondary text-text/70'}`}
            >
              {slot}
            </button>
          ))}
        </div>
        {earlier.length > 0 && (
          <div className="mb-3" data-testid="log-recipe-earlier">
            <p className="text-xs text-text/50 mb-1">From earlier this week (leftovers)</p>
            <ul>
              {earlier.map(meal => (
                <li key={meal.mealId}>
                  <button type="button" onClick={() => { setServings(meal.servings); setMealId(meal.mealId) }} className="w-full text-left px-2 py-1.5 text-sm text-text rounded hover:bg-secondary/30">
                    {meal.name}
                    {meal.servings != null && <span className="text-xs text-text/40 ml-2">your portion {meal.servings}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Find a recipe…"
          aria-label="Find a recipe"
          autoFocus
          className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary mb-2"
        />
        <ul className="overflow-y-auto flex-1 -mx-1">
          {isLoading && <li className="text-sm text-text/50 px-1 py-2">Loading…</li>}
          {!isLoading && shown.length === 0 && <li className="text-sm text-text/50 px-1 py-2">No recipe by that name.</li>}
          {shown.map(recipe => (
            <li key={recipe.id}>
              <button
                type="button"
                disabled={getMeal.isPending}
                onClick={() => getMeal.mutate(recipe.id, { onSuccess: id => setMealId(id) })}
                className="w-full text-left px-2 py-2 text-sm text-text rounded hover:bg-secondary/30 disabled:opacity-50"
                data-testid="log-recipe-option"
              >
                {recipe.name}
                <span className="text-xs text-text/40 ml-2">makes {recipe.servings}</span>
              </button>
            </li>
          ))}
        </ul>
        {getMeal.isError && <p className="text-sm text-red-500 mt-2">Could not open that recipe. Try again.</p>}
      </div>
    </div>,
    document.body,
  )
}
