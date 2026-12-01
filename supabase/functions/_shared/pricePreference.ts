// Which saved price to use when a food has more than one.
//
// A household may save the same food twice: what a delivery app charges
// ("Instacart Costco") and what the shop charges in person ("Costco"). The app
// price is known before shopping and is the higher of the two; the in-person
// price is what is actually paid. Wherever one price has to stand for the
// food, the in-person one wins.

/** True for a price read from a delivery app, going by the store name the household gave it. */
export function isDeliveryPrice(store: string | null | undefined): boolean {
  return /instacart|delivery|uber ?eats|doordash|skip ?the ?dishes/i.test(store ?? "");
}

/** The same rows with in-person prices ahead of delivery-app ones; otherwise in their given order. */
export function inStoreFirst<T extends { store?: string | null }>(rows: T[]): T[] {
  return [...rows.filter((row) => !isDeliveryPrice(row.store)), ...rows.filter((row) => isDeliveryPrice(row.store))];
}
