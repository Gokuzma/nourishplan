// Drinks kept as recipes (a latte, mulled wine): which have alcohol in them,
// and who is not given a share of one that does.

import { containsAlcohol, isCurrentlyPregnant } from '../../supabase/functions/_shared/pregnancySafety'

// Ontario's legal drinking age
const DRINKING_AGE = 19

export interface DrinkerProfile {
  id: string
  is_child?: boolean | null
  birth_year?: number | null
}

export interface DrinkerTarget {
  user_id?: string | null
  member_profile_id?: string | null
  birth_date?: string | null
  is_pregnant: boolean
  due_date: string | null
  pregnancy_allowed?: string[] | null
}

/** Whether a recipe is a beverage with alcohol in it, from its name and its ingredients' names. */
export function isAlcoholicBeverage(recipe: { name: string; meal_types?: string[] | null }, ingredientNames: string[]): boolean {
  return (recipe.meal_types ?? []).includes('Beverage') && containsAlcohol(recipe.name, ingredientNames)
}

/**
 * The people left off a drink with alcohol when it is added to a meal: the
 * children (marked as a child, or under the drinking age by their birth date)
 * and anyone pregnant who keeps the alcohol rule. They can be put back by
 * hand on the plan.
 */
export function leftOffAlcohol(profiles: DrinkerProfile[], targets: DrinkerTarget[], today: Date): string[] {
  const year = today.getFullYear()
  const leftOff = new Set<string>()
  for (const profile of profiles) {
    if (profile.is_child || (profile.birth_year != null && year - profile.birth_year < DRINKING_AGE)) leftOff.add(profile.id)
  }
  for (const target of targets) {
    const id = target.user_id ?? target.member_profile_id
    if (!id) continue
    const born = target.birth_date ? new Date(`${target.birth_date}T00:00:00`) : null
    const cameOfAge = born ? new Date(born.getFullYear() + DRINKING_AGE, born.getMonth(), born.getDate()) : null
    if (cameOfAge && cameOfAge > today) leftOff.add(id)
    if (isCurrentlyPregnant(target, today) && !(target.pregnancy_allowed ?? []).includes('alcohol')) leftOff.add(id)
  }
  return [...leftOff]
}
