// Guests at a meal: people from outside the household, set on the day's
// schedule for one meal of one week. They are cooked and bought for, and
// nothing else: they have no targets, no log and no say in the family's
// portions. In lists of who is eating, each guest is an id of their own
// ("guest:adult:1"), so whatever counts people counts them too.

export interface MealGuests {
  adults: number;
  children: number;
}

export interface MealGuestRow extends MealGuests {
  day_of_week: number;
  /** As the schedule tables have it: "Snack", not the plan grid's "Snacks". */
  slot_name: string;
}

/** A guest's servings: a grown-up has a normal portion, a child half of one. */
const ADULT_SERVING = 1;
const CHILD_SERVING = 0.5;

const count = (value: number | null | undefined) => Math.max(0, Math.round(Number(value) || 0));

export function guestIds(guests: MealGuests | null | undefined): string[] {
  if (!guests) return [];
  return [
    ...Array.from({ length: count(guests.adults) }, (_, i) => `guest:adult:${i + 1}`),
    ...Array.from({ length: count(guests.children) }, (_, i) => `guest:child:${i + 1}`),
  ];
}

export function isGuestId(id: string): boolean {
  return id.startsWith("guest:");
}

/** What a guest eats, in servings; undefined for someone of the household. */
export function guestServing(id: string): number | undefined {
  if (!isGuestId(id)) return undefined;
  return id.startsWith("guest:child:") ? CHILD_SERVING : ADULT_SERVING;
}

export function guestCount(guests: MealGuests | null | undefined): number {
  return guests ? count(guests.adults) + count(guests.children) : 0;
}

/** "3 adults, 1 child" */
export function guestsText(guests: MealGuests): string {
  const adults = count(guests.adults);
  const children = count(guests.children);
  return [
    adults > 0 ? `${adults} adult${adults === 1 ? "" : "s"}` : "",
    children > 0 ? `${children} ${children === 1 ? "child" : "children"}` : "",
  ].filter(Boolean).join(", ");
}

/** Where a meal is in the plan: "6:Lunch". */
export function guestKey(dayIndex: number, slotName: string): string {
  return `${dayIndex}:${slotName === "Snack" ? "Snacks" : slotName}`;
}

/** A week's guests by meal (guestKey), from the rows as stored. */
export function guestsByMeal(rows: MealGuestRow[], weekStart: string): Map<string, MealGuests> {
  const startDay = new Date(weekStart + "T00:00:00Z").getUTCDay();
  return new Map(
    rows
      .filter((row) => guestCount(row) > 0)
      .map((row) => [guestKey((row.day_of_week - startDay + 7) % 7, row.slot_name), { adults: count(row.adults), children: count(row.children) }]),
  );
}
