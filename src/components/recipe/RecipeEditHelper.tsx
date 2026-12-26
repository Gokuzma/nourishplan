import { guestCount, guestsText } from '../../utils/guests'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { queryKeys } from '../../lib/queryKeys'
import { useHousehold } from '../../hooks/useHousehold'
import { useInventoryItems } from '../../hooks/useInventory'
import { useCustomFoods } from '../../hooks/useCustomFoods'
import { homeFoods } from '../../lib/savedFoods'
import type { RecipeIngredient, RecipeStep } from '../../types/database'
import { useMealPlan, useMealPlanSlots, usePlanWeekStart } from '../../hooks/useMealPlan'
import { useNutritionGaps } from '../../hooks/useNutritionGaps'
import { useUpdateRecipeSteps } from '../../hooks/useRecipeSteps'
import { slotRecipeId } from '../../utils/slotStates'

interface Per100 {
  calories: number
  protein: number
  carbs: number
  fat: number
}

interface Change {
  op: 'amount' | 'swap' | 'add' | 'remove' | 'step'
  ingredient: string
  name: string
  grams: number
  why: string
  estimate: Per100 | null
  /** For a reworded step: its number from 1, and the new wording. Absent from an older helper. */
  step?: number
  text?: string
}

interface Turn {
  role: 'user' | 'assistant'
  text: string
  changes?: Change[]
}

/** Where a new ingredient's nutrition comes from: one of the household's own foods, or the helper's estimate. */
interface Source {
  key: string
  label: string
  per100: Per100
  foodId?: string
}

interface RecipeEditHelperProps {
  recipeId: string
  recipeName: string
  servings: number
  ingredients: RecipeIngredient[]
  /** Said first, when the helper is opened from what people thought of the recipe. */
  opening?: string
  onClose: () => void
  /** The recipe's steps as written: the helper can reword one. */
  steps?: RecipeStep[]
  /** Told after changes are made to the recipe: whether its ingredients, its steps or both changed. */
  onApplied: (made: { ingredients: boolean; steps: boolean }) => void
}

/** Where a recipe is on the plan this week and next, for the helper to answer questions about it. */
function usePlanFor(recipeId: string) {
  const weekStart = usePlanWeekStart()
  const nextStart = (() => {
    const date = new Date(weekStart + 'T00:00:00Z')
    date.setUTCDate(date.getUTCDate() + 7)
    return date.toISOString().slice(0, 10)
  })()
  const { data: plan, isFetched: planRead } = useMealPlan(weekStart)
  const { data: nextPlan, isFetched: nextPlanRead } = useMealPlan(nextStart)
  const { data: slots = [], isFetched: slotsRead } = useMealPlanSlots(plan?.id)
  const { data: nextSlots = [], isFetched: nextSlotsRead } = useMealPlanSlots(nextPlan?.id)
  const thisWeek = useNutritionGaps(plan?.id, weekStart)
  const nextWeek = useNutritionGaps(nextPlan?.id, nextStart)
  const entries = (start: string, weekSlots: typeof slots, gaps: typeof thisWeek) => weekSlots
    .filter(slot => slotRecipeId(slot) === recipeId)
    .sort((a, b) => a.day_index - b.day_index)
    .map(slot => {
      const date = new Date(start + 'T00:00:00Z')
      date.setUTCDate(date.getUTCDate() + slot.day_index)
      const eaters = gaps.eatersBySlotId.get(slot.id) ?? []
      const guests = gaps.guestsBySlotId?.get(slot.id)
      return {
        day: date.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }),
        meal: slot.slot_name,
        eaters: eaters.length + guestCount(guests),
        servings: Math.round(eaters.reduce((sum, eater) => sum + eater.servings, guests?.servings ?? 0) * 10) / 10,
        makeTimes: gaps.cookScaleBySlotId.has(slot.id) ? Math.round(gaps.cookScaleBySlotId.get(slot.id)! * 100) / 100 : null,
        portions: [
          ...eaters.map(eater => ({ name: eater.memberName, servings: Math.round(eater.servings * 10) / 10 })),
          ...(guests ? [{ name: `Guests (${guestsText(guests)})`, servings: Math.round(guests.servings * 10) / 10 }] : []),
        ],
      }
    })
  // Not known until both weeks are read: a message sent sooner goes without it
  const read = planRead && nextPlanRead && (!plan || slotsRead) && (!nextPlan || nextSlotsRead)
  return read ? [...entries(weekStart, slots, thisWeek), ...entries(nextStart, nextSlots, nextWeek)] : undefined
}

const sameWords = (a: string, b: string) => {
  const left = a.trim().toLowerCase()
  const right = b.trim().toLowerCase()
  return left !== '' && right !== '' && (left === right || left.includes(right) || right.includes(left))
}

function changeText(change: Change, current: RecipeIngredient | undefined): string {
  const was = current ? `${Math.round(current.quantity_grams)} g` : ''
  if (change.op === 'amount') return `${change.ingredient}: ${was} → ${change.grams} g`
  if (change.op === 'remove') return `Take out ${change.ingredient}`
  if (change.op === 'swap') return `${change.ingredient} → ${change.name}, ${change.grams} g`
  if (change.op === 'step') return `Step ${change.step}: ${change.text}`
  return `Add ${change.name}, ${change.grams} g`
}

/**
 * A conversation with the recipe helper about one recipe the household
 * already has. It proposes changes to the ingredients; the ones ticked are
 * made to this recipe, and nothing else about it is touched. A new ingredient
 * needs its nutrition: one of the household's own foods when one matches, or
 * the helper's estimate, used only when chosen and kept on this recipe only.
 * Portaled to body (L-054).
 */
export function RecipeEditHelper({ recipeId, recipeName, servings, ingredients, steps = [], opening, onClose, onApplied }: RecipeEditHelperProps) {
  const onPlan = usePlanFor(recipeId)
  const updateSteps = useUpdateRecipeSteps()
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: inventory = [] } = useInventoryItems()
  const { data: savedFoods = [] } = useCustomFoods()
  const customFoods = homeFoods(savedFoods)
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ticked, setTicked] = useState<number[]>([])
  // The suggestions already made to the recipe: shown as done, not offered again
  const [madeIndexes, setMadeIndexes] = useState<number[]>([])
  // Each made suggestion as it read before the recipe changed ("Onion: 100 g → 60 g")
  const [madeTexts, setMadeTexts] = useState<Record<number, string>>({})
  const suggestionText = (change: Change) => changeText(change, ingredients.find(ing => (ing.ingredient_name ?? '').trim().toLowerCase() === change.ingredient.trim().toLowerCase()))
  const [sources, setSources] = useState<Record<number, string>>({})
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState<string | null>(null)
  // The last look: the updated recipe is on show, waiting to be confirmed
  const [reviewing, setReviewing] = useState(false)
  const openedWith = useRef(false)
  const foot = useRef<HTMLDivElement>(null)

  const latest = [...turns].reverse().find(turn => turn.role === 'assistant')
  const changes = latest?.changes ?? []

  // "Try again" sends the conversation as it stands; a new message after one
  // that got no answer is added to it, so nothing said is lost
  async function send(text: string, again = false) {
    const said = text.trim()
    if ((!said && !again) || !householdId || busy) return
    const last = turns[turns.length - 1]
    const unanswered = last?.role === 'user'
    if (again && !unanswered) return
    const next: Turn[] = again
      ? turns
      : unanswered
        ? [...turns.slice(0, -1), { role: 'user', text: `${last.text}
${said}` }]
        : [...turns, { role: 'user', text: said }]
    setTurns(next)
    setDraft('')
    setBusy(true)
    setError(null)
    setApplied(null)
    setMadeIndexes([])
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('recipe-edit', {
        body: {
          householdId,
          recipeName,
          servings,
          ingredients: ingredients.map(ing => ({ name: ing.ingredient_name ?? '', grams: ing.quantity_grams })),
          messages: next.map(turn => ({ role: turn.role, text: turn.text })),
          // What is in the house: it suggests from there first. Snacks eaten as they are and leftovers are not ingredients
          inventory: [...new Set(inventory.filter(item => item.removed_at === null && item.quantity_remaining > 0 && !item.eat_as_is && !item.is_leftover).map(item => item.food_name))],
          // The steps, to fix or clarify one, and where it is on the plan, to answer questions about that
          steps: steps.map(step => step.text),
          plan: onPlan,
        },
      })
      if (invokeError) throw invokeError
      if (!data?.success) throw new Error(data?.error || 'The helper failed. Try again.')
      const proposed = (data.changes ?? []) as Change[]
      setTurns([...next, { role: 'assistant', text: data.reply || (proposed.length > 0 ? 'Here is what I would change.' : 'I have no change to suggest for that.'), changes: proposed }])
      setTicked(proposed.map((_, index) => index))
      setReviewing(false)
      setSources({})
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The helper failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  // Opened from feedback: that is said first, once
  useEffect(() => {
    if (openedWith.current || !opening || !householdId) return
    openedWith.current = true
    send(opening)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening, householdId])

  useEffect(() => {
    foot.current?.scrollIntoView({ block: 'end' })
  }, [turns, busy])

  // While the helper is open the page behind does not scroll. On an iPhone the keyboard otherwise drags the
  // page up and can leave its tab bar stranded mid-screen; on closing, the page is put back where it was
  useEffect(() => {
    const top = window.scrollY
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      window.scrollTo(0, top)
    }
  }, [])

  // The household's own foods that could be the new ingredient: what is in the house comes first (stock that
  // carries a label, with what is still left ahead of what has run out), then saved foods, then the estimate
  function sourcesFor(change: Change): Source[] {
    const saved: Source[] = []
    for (const food of customFoods) {
      if (sameWords(food.name, change.name)) {
        saved.push({ key: `food:${food.id}`, label: `${food.name} (your saved food)`, foodId: food.id, per100: { calories: food.calories_per_100g, protein: food.protein_per_100g, carbs: food.carbs_per_100g, fat: food.fat_per_100g } })
      }
    }
    const stock: Source[] = []
    const labelled = inventory
      .filter(item => item.removed_at === null && sameWords(item.food_name, change.name) && Number(item.serving_grams) > 0 && item.serving_calories != null)
      .sort((a, b) => Number(Number(b.quantity_remaining) > 0) - Number(Number(a.quantity_remaining) > 0))
    for (const item of labelled) {
      const per = 100 / Number(item.serving_grams)
      stock.push({
        key: `stock:${item.id}`,
        label: `${item.food_name}${item.brand ? `, ${item.brand}` : ''} (from its label, in your stock)`,
        foodId: item.food_id ?? undefined,
        per100: { calories: Number(item.serving_calories) * per, protein: Number(item.serving_protein_g ?? 0) * per, carbs: Number(item.serving_carbs_g ?? 0) * per, fat: Number(item.serving_fat_g ?? 0) * per },
      })
    }
    const found = [...stock, ...saved]
    if (change.estimate) found.push({ key: 'estimate', label: `The helper's estimate, for this recipe only (${Math.round(change.estimate.calories)} kcal per 100 g)`, per100: change.estimate })
    return found.slice(0, 6)
  }

  const needsSource = (change: Change) => change.op === 'swap' || change.op === 'add'
  const chosen = ticked.filter(index => changes[index])
  const missingSource = chosen.some(index => needsSource(changes[index]) && !sources[index])

  // The recipe as it would be with the ticked changes made: shown for a last look before anything is changed
  const sameName = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()
  const kcalOf = (grams: number, per100: number | null | undefined) => (grams * Number(per100 ?? 0)) / 100
  function preview() {
    const picked = chosen.map(index => ({ change: changes[index], source: needsSource(changes[index]) ? sourcesFor(changes[index]).find(candidate => candidate.key === sources[index]) : undefined }))
    const rows: { name: string; grams: number; note: string; gone?: boolean; kcal: number }[] = ingredients.map(ing => {
      const hit = picked.find(entry => entry.change.op !== 'add' && sameName(ing.ingredient_name, entry.change.ingredient))
      const name = ing.ingredient_name ?? 'Ingredient'
      const was = Math.round(ing.quantity_grams)
      if (!hit) return { name, grams: ing.quantity_grams, note: '', kcal: kcalOf(ing.quantity_grams, ing.calories_per_100g) }
      if (hit.change.op === 'remove') return { name, grams: 0, note: 'taken out', gone: true, kcal: 0 }
      if (hit.change.op === 'amount') return { name, grams: hit.change.grams, note: `was ${was} g`, kcal: kcalOf(hit.change.grams, ing.calories_per_100g) }
      return { name: hit.change.name, grams: hit.change.grams, note: `in place of ${name}`, kcal: kcalOf(hit.change.grams, hit.source?.per100.calories) }
    })
    for (const entry of picked) {
      if (entry.change.op === 'add') rows.push({ name: entry.change.name, grams: entry.change.grams, note: 'new', kcal: kcalOf(entry.change.grams, entry.source?.per100.calories) })
    }
    const perServing = (total: number) => Math.round(total / (servings > 0 ? servings : 1))
    return {
      rows,
      before: perServing(ingredients.reduce((sum, ing) => sum + kcalOf(ing.quantity_grams, ing.calories_per_100g), 0)),
      after: perServing(rows.reduce((sum, row) => sum + row.kcal, 0)),
    }
  }

  async function apply() {
    if (chosen.length === 0 || missingSource || applying) return
    setApplying(true)
    setError(null)
    const textsBefore = Object.fromEntries(chosen.map(index => [index, suggestionText(changes[index])]))
    let failed = false
    let made = 0
    // A reworded step keeps its place, timing and ingredients: only its words change
    const stepEdits = chosen.map(index => changes[index]).filter(change => change.op === 'step' && change.step != null && change.text && steps[change.step - 1])
    if (stepEdits.length > 0) {
      const next = steps.map((step, position) => {
        const edit = stepEdits.find(change => change.step === position + 1)
        return edit ? { ...step, text: edit.text! } : step
      })
      try {
        await updateSteps.mutateAsync({ recipeId, steps: next })
        made += stepEdits.length
      } catch {
        failed = true
      }
    }
    const ingredientsBefore = made
    const byName = (name: string) => ingredients.find(ing => (ing.ingredient_name ?? '').trim().toLowerCase() === name.trim().toLowerCase())
    let order = Math.max(0, ...ingredients.map(ing => ing.sort_order ?? 0))
    for (const index of chosen) {
      const change = changes[index]
      const current = change.op === 'add' ? undefined : byName(change.ingredient)
      const source = needsSource(change) ? sourcesFor(change).find(candidate => candidate.key === sources[index]) : undefined
      const nutrition = source ? {
        calories_per_100g: Math.round(source.per100.calories * 10) / 10,
        protein_per_100g: Math.round(source.per100.protein * 10) / 10,
        carbs_per_100g: Math.round(source.per100.carbs * 10) / 10,
        fat_per_100g: Math.round(source.per100.fat * 10) / 10,
        micronutrients: null,
      } : null
      let result: { error: unknown } = { error: null }
      if (change.op === 'amount' && current) {
        // The amount as the recipe words it ("2 tbsp") keeps its proportion to the weight
        const ratio = current.quantity_grams > 0 ? change.grams / current.quantity_grams : 1
        result = await supabase.from('recipe_ingredients').update({
          quantity_grams: change.grams,
          display_amount: current.display_amount != null ? Math.round(current.display_amount * ratio * 100) / 100 : current.display_amount ?? null,
        }).eq('id', current.id)
      } else if (change.op === 'remove' && current) {
        result = await supabase.from('recipe_ingredients').delete().eq('id', current.id)
      } else if (change.op === 'swap' && current && nutrition) {
        result = await supabase.from('recipe_ingredients').update({
          ingredient_name: change.name,
          ingredient_id: source?.foodId ?? crypto.randomUUID(),
          quantity_grams: change.grams,
          display_amount: change.grams,
          display_unit: 'g',
          ...nutrition,
        }).eq('id', current.id)
      } else if (change.op === 'add' && nutrition) {
        order += 1
        result = await supabase.from('recipe_ingredients').insert({
          recipe_id: recipeId,
          ingredient_type: 'food',
          ingredient_id: source?.foodId ?? crypto.randomUUID(),
          ingredient_name: change.name,
          quantity_grams: change.grams,
          weight_state: 'raw',
          sort_order: order,
          display_amount: change.grams,
          display_unit: 'g',
          ...nutrition,
        })
      } else {
        continue
      }
      if (result.error) failed = true
      else made += 1
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.recipes.ingredients(recipeId) })
    queryClient.invalidateQueries({ queryKey: ['recipes'] })
    setApplying(false)
    if (failed) setError('Some of the changes could not be saved. Check the recipe, then try the rest again.')
    if (made > 0) {
      // The steps are written again only when ingredients changed and none were reworded by hand
      const rewriting = made > ingredientsBefore && ingredientsBefore === 0
      setApplied(`${made} change${made === 1 ? '' : 's'} made to ${recipeName}.${rewriting ? ' The steps are being rewritten to match.' : ''}`)
      if (!failed) {
        setMadeIndexes(current => [...current, ...chosen])
        setMadeTexts(current => ({ ...current, ...textsBefore }))
      }
      setTicked([])
      onApplied({ ingredients: made > ingredientsBefore, steps: ingredientsBefore > 0 })
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Change ${recipeName}`}
        className="bg-background w-full sm:max-w-xl max-h-[92dvh] flex flex-col font-sans"
        style={{ border: '1px solid var(--rule-c)' }}
        onClick={event => event.stopPropagation()}
        data-testid="recipe-edit-helper"
      >
        <div className="flex items-start justify-between gap-3 p-4" style={{ borderBottom: '1px solid var(--rule-soft)' }}>
          <div className="min-w-0">
            <div className="eyebrow">Recipe helper</div>
            <h3 className="serif" style={{ fontSize: 20, lineHeight: 1.1 }}>Change {recipeName}</h3>
            <p style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 2 }}>It suggests; you tick what to keep. Only what you tick is changed, in this recipe.</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-0 p-4 flex flex-col gap-3">
          {turns.length === 0 && !busy && (
            <p className="serif-italic" style={{ fontSize: 14, color: 'var(--ink-dim)' }}>Say what you would change: “make it creamier”, “less garlic”, “we used Old Bay and liked it”.</p>
          )}
          {turns.map((turn, index) => (
            <div key={index} style={turn.role === 'user' ? { alignSelf: 'flex-end', maxWidth: '85%', background: 'var(--paper-2)', padding: '8px 12px' } : { maxWidth: '95%' }}>
              <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{turn.text}</p>
            </div>
          ))}
          {busy && <p className="serif-italic" style={{ fontSize: 13, color: 'var(--ink-dim)' }}>Thinking it over…</p>}

          {changes.length > 0 && !busy && (
            <div data-testid="recipe-edit-changes" style={{ borderLeft: '2px solid var(--rule-soft)', paddingLeft: 12 }}>
              <div className="eyebrow">Suggested changes</div>
              <ul>
                {changes.map((change, index) => {
                  const options = needsSource(change) ? sourcesFor(change) : []
                  const isTicked = ticked.includes(index)
                  if (madeIndexes.includes(index)) {
                    return (
                      <li key={index} style={{ padding: '6px 0' }} data-testid="recipe-edit-made">
                        <span className="serif" style={{ fontSize: 14 }}>
                          <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>✓ Changed: </span>
                          {madeTexts[index] ?? suggestionText(change)}
                        </span>
                      </li>
                    )
                  }
                  return (
                    <li key={index} style={{ padding: '6px 0' }}>
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={isTicked}
                          disabled={applying}
                          onChange={() => { setReviewing(false); setTicked(current => (current.includes(index) ? current.filter(other => other !== index) : [...current, index])) }}
                        />
                        <span>
                          <span className="serif" style={{ fontSize: 14 }}>{changeText(change, ingredients.find(ing => (ing.ingredient_name ?? '').trim().toLowerCase() === change.ingredient.trim().toLowerCase()))}</span>
                          <span className="block" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{change.why}</span>
                        </span>
                      </label>
                      {isTicked && needsSource(change) && (
                        <div className="mt-1 ml-6" style={{ fontSize: 12 }} data-testid="recipe-edit-source">
                          <p style={{ color: 'var(--ink-dim)' }}>Nutrition for {change.name}: where should it come from?</p>
                          {options.map(option => (
                            <label key={option.key} className="flex items-start gap-2 cursor-pointer" style={{ padding: '2px 0' }}>
                              <input type="radio" name={`source-${index}`} className="mt-0.5" checked={sources[index] === option.key} onChange={() => { setReviewing(false); setSources(current => ({ ...current, [index]: option.key })) }} />
                              <span>{option.label}</span>
                            </label>
                          ))}
                          {options.length === 0 && <p style={{ color: 'var(--tomato)' }}>Nothing to take it from. Untick this one and add the ingredient on the recipe yourself.</p>}
                          {sources[index] === 'estimate' && <p style={{ color: 'var(--ink-soft)' }}>The estimate is kept on this ingredient of this recipe. It is not saved as {change.name}'s nutrition anywhere else.</p>}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              {!reviewing && madeIndexes.length < changes.length && (
                <button type="button" className="btn btn-primary btn-sm mt-1" disabled={chosen.length === 0 || missingSource || applying} onClick={() => setReviewing(true)}>
                  Show the updated recipe ({chosen.length})
                </button>
              )}
              {reviewing && chosen.length > 0 && !missingSource && (() => {
                const look = preview()
                return (
                  <div className="mt-2" data-testid="recipe-edit-preview" style={{ border: '1px solid var(--rule-c)', padding: '10px 12px', background: 'var(--paper-2)' }}>
                    <div className="eyebrow">The recipe as it would be</div>
                    <p className="serif" style={{ fontSize: 16 }}>{recipeName}</p>
                    <ul style={{ fontSize: 13, marginTop: 4 }}>
                      {look.rows.map((row, index) => (
                        <li key={index} className="flex items-baseline justify-between gap-3" style={{ padding: '2px 0' }}>
                          <span style={{ textDecoration: row.gone ? 'line-through' : undefined, fontWeight: row.note && !row.gone ? 600 : undefined, color: row.gone ? 'var(--ink-soft)' : undefined }}>{row.name}</span>
                          <span className="text-right" style={{ color: 'var(--ink-dim)' }}>
                            {!row.gone && `${Math.round(row.grams * 10) / 10} g`}
                            {row.note && <span style={{ color: 'var(--color-primary)', marginLeft: 6 }}>{row.note}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6 }}>A serving: {look.before} kcal now, {look.after} kcal after the changes.</p>
                    <div className="flex gap-2 flex-wrap mt-2">
                      <button type="button" className="btn btn-primary btn-sm" disabled={applying} onClick={async () => { await apply(); setReviewing(false) }}>
                        {applying ? 'Changing the recipe…' : 'Confirm: change the recipe'}
                      </button>
                      <button type="button" className="btn btn-sm" disabled={applying} onClick={() => setReviewing(false)}>Not yet</button>
                    </div>
                  </div>
                )
              })()}
              {missingSource && <p style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>Choose where the nutrition comes from for each new ingredient first.</p>}
            </div>
          )}
          {applied && <p role="status" style={{ fontSize: 13, color: 'var(--color-primary)' }} data-testid="recipe-edit-applied">{applied}</p>}
          {error && (
            <div className="flex items-center gap-2 flex-wrap" role="alert">
              <p className="text-xs text-red-600">{error}</p>
              {turns[turns.length - 1]?.role === 'user' && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => send('', true)} data-testid="recipe-edit-retry">
                  Try again
                </button>
              )}
            </div>
          )}
          <div ref={foot} />
        </div>

        <form
          className="flex gap-2 p-3"
          style={{ borderTop: '1px solid var(--rule-soft)' }}
          onSubmit={event => { event.preventDefault(); send(draft) }}
        >
          <input
            type="text"
            value={draft}
            onChange={event => setDraft(event.target.value)}
            placeholder="What would you change?"
            aria-label="Message to the recipe helper"
            maxLength={600}
            disabled={busy}
            onBlur={() => window.setTimeout(() => window.scrollTo(0, window.scrollY), 60)}
            className="flex-1 min-w-0"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '8px 10px', fontSize: 14, color: 'var(--ink)' }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || draft.trim() === ''}>Send</button>
        </form>
      </div>
    </div>,
    document.body,
  )
}
