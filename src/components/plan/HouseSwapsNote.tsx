import { useState } from 'react'
import { useIngredientSwaps, useSetIngredientSwap } from '../../hooks/useIngredientSwaps'
import { useAddSwapRule } from '../../hooks/useSwapRules'

// Under a generated plan: the always-on-hand basics the meals take as in the house, the close swaps the planner made from what is in the
// house, and the bigger ones it could make, each with a button to make it.

interface MadeSwap { from: string; to: string; recipes: string[] }
interface SuggestedSwap { from: string; to: string[]; recipeIds: string[]; recipes: string[] }

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function readHouseSwaps(snapshot: Record<string, unknown> | null | undefined): { made: MadeSwap[]; suggested: SuggestedSwap[]; basics: string[] } {
  const basics = list(snapshot?.basicsUsed).flatMap(b => b && typeof (b as { name?: unknown }).name === 'string' ? [(b as { name: string }).name] : [])
  const made = list(snapshot?.houseSwaps).filter((s): s is MadeSwap =>
    !!s && typeof (s as MadeSwap).from === 'string' && typeof (s as MadeSwap).to === 'string')
  const suggested = list(snapshot?.suggestedSwaps).filter((s): s is SuggestedSwap =>
    !!s && typeof (s as SuggestedSwap).from === 'string' && Array.isArray((s as SuggestedSwap).to) && Array.isArray((s as SuggestedSwap).recipeIds))
  return { made, suggested, basics }
}

export function HouseSwapsNote({ planId, snapshot }: { planId: string; snapshot: Record<string, unknown> | null | undefined }) {
  const { made, suggested, basics } = readHouseSwaps(snapshot)
  const { data: swaps = [] } = useIngredientSwaps(planId)
  const setSwap = useSetIngredientSwap()
  const addRule = useAddSwapRule()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A suggestion already acted on (a swap on that ingredient in each recipe) is not offered again
  const open = suggested.filter(s => s.recipeIds.some(recipeId =>
    !swaps.some(swap => swap.recipe_id === recipeId && swap.ingredient_name.toLowerCase() === s.from.toLowerCase())))
  if (made.length === 0 && open.length === 0 && basics.length === 0) return null

  async function use(s: SuggestedSwap, to: string) {
    setBusy(`${s.from}|${to}`)
    setError(null)
    try {
      for (const recipeId of s.recipeIds) {
        await setSwap.mutateAsync({ planId, recipeId, ingredientName: s.from, withName: to })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The swap could not be saved')
    } finally {
      setBusy(null)
    }
  }

  const forRecipes = (recipes: string[]) => recipes.length > 0 ? ` (${recipes.join(', ')})` : ''

  return (
    <div className="text-xs font-sans text-text/60 flex flex-col gap-1" data-testid="house-swaps-note">
      {basics.length > 0 && (
        <p data-testid="basics-used">
          Taken as in the house because you always have them: {basics.join(', ')}.
          {' '}Check you have them, or switch one off under Inventory, Always on hand.
        </p>
      )}
      {made.length > 0 && (
        <p>
          Swapped from the house: {made.map(s => `${s.to} for ${s.from}${forRecipes(s.recipes)}`).join('; ')}.
          {' '}Each recipe card shows it, and "as written" puts the original back.
        </p>
      )}
      {open.length > 0 && (
        <div>
          <p>Bigger swaps the house could make, if you want them:</p>
          <ul className="pl-0 flex flex-col gap-1 mt-1">
            {open.map(s => (
              <li key={s.from} className="flex flex-wrap items-center gap-2">
                <span>{s.from}{forRecipes(s.recipes)}:</span>
                {s.to.map(to => (
                  <button
                    key={to}
                    type="button"
                    className="btn btn-sm"
                    disabled={busy !== null}
                    onClick={() => use(s, to)}
                    aria-label={`Use ${to} for ${s.from}`}
                  >
                    {busy === `${s.from}|${to}` ? 'Saving…' : `Use ${to}`}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null || addRule.isPending}
                  onClick={() => addRule.mutate({ fromName: s.from, toName: s.to[0] })}
                  aria-label={`Always use ${s.to[0]} for ${s.from}`}
                  title={`Every week, ${s.to[0]} wherever a recipe says ${s.from}`}
                >
                  Always use {s.to[0]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="text-red-700">{error}</p>}
    </div>
  )
}
