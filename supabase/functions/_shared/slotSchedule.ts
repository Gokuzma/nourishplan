// Per-person schedule resolution: turns each member's status for a meal into
// what the household does at that meal.
//   away   — needs no food from home (eating out, fed elsewhere)
//   packed — eating away from home and taking a meal along
//   anyone else is home: the meal follows whoever at home can cook
//   (batch > prep > quick > consume) and everyone home eats it.

export interface RosterMember {
  id: string;
  isChild: boolean;
}

export interface MemberStatusRow {
  member_user_id: string | null;
  member_profile_id: string | null;
  day_of_week: number;
  slot_name: string;
  status: string;
}

export interface ResolvedSlot {
  // prep | batch | quick | consume, 'packed' when the only eaters take their
  // meal with them, or 'away' when nobody needs food.
  status: string;
  homeEaters: number;
  // The people at home for this meal (homeEaters is how many).
  homeIds: string[];
  // Adults at home who are free to cook this meal (Cook or Batch).
  cooks: number;
  packedIds: string[];
}

// Slot names as stored in the schedule tables ("Snack", not the plan grid's "Snacks").
export const SCHEDULE_SLOT_NAMES = ["Breakfast", "Lunch", "Dinner", "Snack"];

const COOK_RANK = ["consume", "quick", "prep", "batch"];

export function resolveSlot(members: { id: string; status: string; isChild: boolean }[]): ResolvedSlot {
  const packedIds = members.filter((m) => m.status === "packed").map((m) => m.id);
  const home = members.filter((m) => m.status !== "away" && m.status !== "packed");
  if (home.length === 0) {
    return { status: packedIds.length > 0 ? "packed" : "away", homeEaters: 0, homeIds: [], cooks: 0, packedIds };
  }
  // With no adult home to cook, the meal has to be ready-made.
  let status = "consume";
  for (const member of home) {
    if (member.isChild) continue;
    if (COOK_RANK.indexOf(member.status) > COOK_RANK.indexOf(status)) status = member.status;
  }
  const cooks = home.filter((m) => !m.isChild && (m.status === "prep" || m.status === "batch")).length;
  return { status, homeEaters: home.length, homeIds: home.map((m) => m.id), cooks, packedIds };
}

// People eating the meal planned for this slot. Someone who is Packed eats it
// only when everyone shares ready-made food (an Eat meal, or one only packed
// people eat); at a cooked meal they take a portion of an earlier one instead.
export function mealEaters(slot: ResolvedSlot): number {
  const sharesReadyMade = slot.status === "consume" || slot.status === "packed";
  return slot.homeEaters + (sharesReadyMade ? slot.packedIds.length : 0);
}

// The same people, by id.
export function mealEaterIds(slot: ResolvedSlot): string[] {
  const sharesReadyMade = slot.status === "consume" || slot.status === "packed";
  return sharesReadyMade ? [...slot.homeIds, ...slot.packedIds] : slot.homeIds;
}

// Resolves every meal of the week. Key: `${day_of_week}:${slot_name}`. A member
// with no row for a meal is home and able to cook ('prep'), as the schedule
// grid shows; rows from people not in the roster are ignored.
export function resolveWeek(rows: MemberStatusRow[], roster: RosterMember[]): Map<string, ResolvedSlot> {
  const statusByMemberSlot = new Map<string, string>();
  for (const row of rows) {
    const memberId = row.member_user_id ?? row.member_profile_id ?? "";
    statusByMemberSlot.set(`${memberId}:${row.day_of_week}:${row.slot_name}`, row.status);
  }
  const week = new Map<string, ResolvedSlot>();
  for (let day = 0; day < 7; day++) {
    for (const slotName of SCHEDULE_SLOT_NAMES) {
      week.set(
        `${day}:${slotName}`,
        resolveSlot(roster.map((member) => ({
          id: member.id,
          status: statusByMemberSlot.get(`${member.id}:${day}:${slotName}`) ?? "prep",
          isChild: member.isChild,
        }))),
      );
    }
  }
  return week;
}
