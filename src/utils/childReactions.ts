import type { ChildMealReaction, ChildReaction } from '../types/database'

/** The answers a child's reaction can have, in the order they are offered. */
export const REACTION_CHOICES: { value: Exclude<ChildReaction, 'skipped'>; label: string }[] = [
  { value: 'loved', label: 'Loved it' },
  { value: 'some', label: 'Ate some' },
  { value: 'refused', label: "Wouldn't eat it" },
]

export const REACTION_LABEL: Record<ChildReaction, string> = {
  loved: 'Loved it',
  some: 'Ate some',
  refused: "Wouldn't eat it",
  skipped: "Didn't have it",
}

/**
 * Whether a saved reaction already answers the question for a meal eaten on
 * `eatenOn`: one given for that day or a later one.
 */
export function reactionSettles(reaction: { eaten_on: string }, eatenOn: string): boolean {
  return reaction.eaten_on >= eatenOn
}

/** What a child's reactions to one recipe add up to. */
export interface ChildRecipeSummary {
  recipeId: string | null
  recipeName: string
  /** Times it was served to the child (a day marked "didn't have it" does not count). */
  served: number
  loved: number
  some: number
  refused: number
  lastEatenOn: string
  /** Every reaction that was served, newest first, with its note. */
  entries: { eatenOn: string; reaction: ChildReaction; note: string | null }[]
}

/**
 * One child's reactions grouped by recipe, the most recently eaten first.
 * Days marked "didn't have it" are left out; a recipe with only those is not listed.
 */
export function summariseChildReactions(reactions: Pick<ChildMealReaction, 'recipe_id' | 'recipe_name' | 'eaten_on' | 'reaction' | 'note'>[]): ChildRecipeSummary[] {
  const byRecipe = new Map<string, ChildRecipeSummary>()
  for (const row of reactions) {
    if (row.reaction === 'skipped') continue
    const key = row.recipe_id ?? `name:${row.recipe_name.toLowerCase()}`
    let summary = byRecipe.get(key)
    if (!summary) {
      summary = { recipeId: row.recipe_id, recipeName: row.recipe_name, served: 0, loved: 0, some: 0, refused: 0, lastEatenOn: row.eaten_on, entries: [] }
      byRecipe.set(key, summary)
    }
    summary.served += 1
    summary[row.reaction] += 1
    if (row.eaten_on > summary.lastEatenOn) summary.lastEatenOn = row.eaten_on
    summary.entries.push({ eatenOn: row.eaten_on, reaction: row.reaction, note: row.note })
  }
  const summaries = [...byRecipe.values()]
  for (const summary of summaries) summary.entries.sort((a, b) => b.eatenOn.localeCompare(a.eatenOn))
  return summaries.sort((a, b) => b.lastEatenOn.localeCompare(a.lastEatenOn) || a.recipeName.localeCompare(b.recipeName))
}

/** What is known about one child at one planned meal. */
export interface ChildAtMeal {
  /** Their schedule status for that day and meal, the week's change if there is one. */
  status: string | undefined
  /** Marked as not having this meal on the day (a skip for them or for everyone). */
  skipped: boolean
  /** Servings set by hand for them at this meal, if any. */
  servings: number | undefined
}

/**
 * Whether a child was at a planned meal: not when their schedule has them away,
 * when the meal was skipped for them, or when their servings there were set to 0.
 * With nothing saying otherwise they count as there.
 */
export function childWasAtMeal({ status, skipped, servings }: ChildAtMeal): boolean {
  if (status === 'away') return false
  if (skipped) return false
  if (servings !== undefined && Number(servings) <= 0) return false
  return true
}
