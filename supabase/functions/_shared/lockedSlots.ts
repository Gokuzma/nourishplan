// Locked slots are never the planner's to write. The model is told which
// slots are locked, but it can still return one: a locked slot with no meal
// in it (left open to decide on the day, or leftovers of a meal not chosen
// yet) looks unfilled. This drops those assignments whatever the model said.

export interface SlotPosition {
  day_index: number;
  slot_name: string;
}

function positionKey(slot: SlotPosition): string {
  return `${slot.day_index}|${String(slot.slot_name).trim().toLowerCase()}`;
}

export function dropLockedAssignments<T extends SlotPosition>(assigned: T[], locked: SlotPosition[]): T[] {
  const lockedKeys = new Set(locked.map(positionKey));
  return assigned.filter((slot) => !lockedKeys.has(positionKey(slot)));
}
