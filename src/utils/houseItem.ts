import { isSameProduct, standInsAmong, stockName } from '../../supabase/functions/_shared/foodNames'

// "(or haddock)", "(for frying)", "(Sarson's or similar)": said about the food, not which food it is
const ASIDE = /\((?:or|for|to|optional|about|such as|like|e\.?g\.?)\b[^)]*\)|\([^)]*\bor similar\)/gi

// Something made from the food, or put in its place: Pasta with Tomato Sauce is
// not tomato sauce, instant Mashed Potatoes are not potatoes
const MADE_FROM = /\b(with|and|mashed|replacement|substitute)\b/i

/**
 * The items in the house that are the food a recipe names under a longer or
 * shorter name: "Cod fillets (or haddock)" is the Blue Cod Fillet, "onion" the
 * Yellow Onions. What it finds is taken out of the inventory, so it does not
 * guess: with two different foods that would do (three kinds of salt), none.
 * With none in the house, what the household uses in its place: sugar free
 * syrup for maple syrup, the bottle of ranch and then the dip pouches.
 */
export function houseItemsFor<T extends { food_name: string }>(name: string, held: T[]): T[] {
  const asked = name.replace(ASIDE, ' ').trim()
  const plain = stockName(asked)
  // "fresh greens" comes down to a colour
  if (!plain || plain === 'green') return []
  const same = held.filter(item => stockName(item.food_name) === plain)
  if (same.length > 0) return same
  const alike = held.filter(item => !MADE_FROM.test(item.food_name) && isSameProduct(asked, item.food_name))
  if (alike.length === 0) {
    const standIns = standInsAmong(held, asked)
    return standIns.filter(item => item.food_name === standIns[0].food_name)
  }
  return new Set(alike.map(item => stockName(item.food_name))).size === 1 ? alike : []
}
