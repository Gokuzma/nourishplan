import type { MealGuests } from '../../supabase/functions/_shared/guests'

export * from '../../supabase/functions/_shared/guests'

/** The guests at a planned meal, with the servings of it they have between them. */
export interface SlotGuests extends MealGuests {
  servings: number
}
