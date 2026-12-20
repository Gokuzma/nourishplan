// The meals the planner fills each day. Snacks only when the household plans
// them (households.plan_snacks, migration 161): with snacks off the Plan page
// has no Snacks row, so a snack written there would be counted (grocery list,
// nutrition, Today) but never seen. Same list as DEFAULT_SLOTS / planSlotNames
// in src/utils/mealPlan.ts.

export const ALL_SLOT_NAMES = ["Breakfast", "Lunch", "Dinner", "Snacks"] as const;

export function slotNamesToPlan(planSnacks: boolean | null | undefined): string[] {
  return planSnacks === false ? ALL_SLOT_NAMES.filter((name) => name !== "Snacks") : [...ALL_SLOT_NAMES];
}

// Whatever the model returned, nothing is written to a meal the household
// does not plan.
export function dropUnplannedMeals<T extends { slot_name: string }>(assigned: T[], planSnacks: boolean | null | undefined): T[] {
  if (planSnacks !== false) return assigned;
  return assigned.filter((slot) => String(slot.slot_name).trim().toLowerCase() !== "snacks");
}
