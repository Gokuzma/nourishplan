// What dish a recipe is, read from its name: "Keto Pancakes" and "Paleo
// Pancakes" are both pancakes. A week has one recipe of each dish (the same
// recipe may still come back, and leftovers are the same cooking); broad kinds
// such as soup or salad may have two different recipes. A stir fry is one a
// week: two read as the same dinner twice.
//
// Shared by the planner (generate-plan) and the Plan page's issues list.

interface DishEntry {
  kind: string;
  /** Different recipes of this dish allowed in one week. */
  limit: number;
  /** Words in a recipe name, already lower case; two-word ones are matched as a pair. */
  words: string[];
}

const DISHES: DishEntry[] = [
  { kind: "pancakes", limit: 1, words: ["pancake", "pancakes"] },
  { kind: "waffles", limit: 1, words: ["waffle", "waffles"] },
  { kind: "crepes", limit: 1, words: ["crepe", "crepes"] },
  { kind: "French toast", limit: 1, words: ["french toast"] },
  { kind: "meatballs", limit: 1, words: ["meatball", "meatballs"] },
  { kind: "meatloaf", limit: 1, words: ["meatloaf"] },
  { kind: "burritos", limit: 1, words: ["burrito", "burritos"] },
  { kind: "tacos", limit: 1, words: ["taco", "tacos"] },
  { kind: "fajitas", limit: 1, words: ["fajita", "fajitas"] },
  { kind: "enchiladas", limit: 1, words: ["enchilada", "enchiladas"] },
  { kind: "quesadillas", limit: 1, words: ["quesadilla", "quesadillas"] },
  { kind: "lasagna", limit: 1, words: ["lasagna", "lasagne"] },
  { kind: "pizza", limit: 1, words: ["pizza", "pizzas"] },
  { kind: "burgers", limit: 1, words: ["burger", "burgers"] },
  { kind: "chili", limit: 1, words: ["chili", "chilli"] },
  { kind: "curry", limit: 1, words: ["curry", "masala", "korma", "dal", "dhal"] },
  { kind: "pad thai", limit: 1, words: ["pad thai"] },
  { kind: "ramen", limit: 1, words: ["ramen"] },
  { kind: "risotto", limit: 1, words: ["risotto"] },
  { kind: "stroganoff", limit: 1, words: ["stroganoff"] },
  { kind: "fried rice", limit: 1, words: ["fried rice"] },
  { kind: "omelette", limit: 1, words: ["omelette", "omelettes", "omelet", "omelets", "frittata"] },
  { kind: "wings", limit: 1, words: ["wing", "wings"] },
  { kind: "chicken tenders", limit: 1, words: ["tenders", "nuggets"] },
  { kind: "cabbage rolls", limit: 1, words: ["cabbage roll", "cabbage rolls"] },
  { kind: "mac and cheese", limit: 1, words: ["mac and cheese", "macaroni and cheese", "shells n cheese"] },
  { kind: "grilled cheese", limit: 1, words: ["grilled cheese"] },
  { kind: "muffins", limit: 1, words: ["muffin", "muffins"] },
  { kind: "cookies", limit: 1, words: ["cookie", "cookies"] },
  { kind: "brownies", limit: 1, words: ["brownie", "brownies"] },
  { kind: "pie", limit: 1, words: ["pie"] },
  { kind: "soup", limit: 2, words: ["soup", "chowder", "borscht", "minestrone", "bisque"] },
  { kind: "stew", limit: 2, words: ["stew"] },
  { kind: "salad", limit: 2, words: ["salad"] },
  { kind: "stir fry", limit: 1, words: ["stir fry", "stirfry"] },
  { kind: "bread", limit: 2, words: ["bread", "loaf"] },
  { kind: "pasta", limit: 2, words: ["pasta", "spaghetti", "penne", "orecchiette", "ravioli", "noodles"] },
  { kind: "bowl", limit: 2, words: ["bowl", "bowls"] },
  { kind: "smoothie", limit: 2, words: ["smoothie", "smoothies"] },
  { kind: "sandwich", limit: 2, words: ["sandwich", "sandwiches", "wrap", "wraps"] },
];

const BY_WORD = new Map<string, DishEntry>();
for (const entry of DISHES) for (const word of entry.words) BY_WORD.set(word, entry);

/**
 * The dish a recipe name names, or null when it is none of the listed ones.
 * The dish is the last word or two of the name, before any "with", "on", "in"
 * or comma: "Spaghetti Squash and Meatballs" is meatballs, "Fluffy Pancakes
 * with Strawberries" is pancakes, and "Chili Roasted Chicken Thighs" is none.
 */
export function dishKind(name: string): { kind: string; limit: number } | null {
  const core = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/,|\s(?:with|on|in|over|served)\s/)[0];
  const words = core
    .replace(/[-–]/g, " ")
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  for (let i = words.length - 1; i >= Math.max(0, words.length - 2); i--) {
    const triple = i > 1 ? BY_WORD.get(`${words[i - 2]} ${words[i - 1]} ${words[i]}`) : undefined;
    const pair = i > 0 ? BY_WORD.get(`${words[i - 1]} ${words[i]}`) : undefined;
    const entry = triple ?? pair ?? BY_WORD.get(words[i]);
    if (entry) return { kind: entry.kind, limit: entry.limit };
  }
  return null;
}

/**
 * Recipes over their dish's weekly limit, given the week's cooked recipes in
 * day order: for each dish, the different recipes after the first `limit`.
 */
export function overDishLimit(cooked: { recipeId: string; name: string }[]): { recipeId: string; name: string; kind: string; keptNames: string[] }[] {
  const kept = new Map<string, { ids: string[]; names: string[] }>();
  const over: { recipeId: string; name: string; kind: string; keptNames: string[] }[] = [];
  const seenOver = new Set<string>();
  for (const { recipeId, name } of cooked) {
    const dish = dishKind(name);
    if (!dish) continue;
    const group = kept.get(dish.kind) ?? { ids: [], names: [] };
    kept.set(dish.kind, group);
    if (group.ids.includes(recipeId) || seenOver.has(recipeId)) continue;
    if (group.ids.length < dish.limit) {
      group.ids.push(recipeId);
      group.names.push(name);
    } else {
      seenOver.add(recipeId);
      over.push({ recipeId, name, kind: dish.kind, keptNames: [...group.names] });
    }
  }
  return over;
}
