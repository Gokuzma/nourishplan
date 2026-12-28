// Foods that can stand in for each other. Close swaps the planner makes on its
// own from what is in the house (black beans for kidney beans, canola oil for
// vegetable oil); suggested swaps change the dish more (chicken breast for
// thighs, Greek yogurt for sour cream), so they are offered and only made
// when the household says so. Names are matched by stockName.

import { stockName } from './foodNames.ts'

// Any food in a group can stand in for any other
const CLOSE_GROUPS: string[][] = [
  // The nearest kind first: another kidney bean before any other bean
  ['kidney beans', 'red kidney beans', 'dark red kidney beans', 'light red kidney beans'],
  ['black beans', 'kidney beans', 'red kidney beans', 'dark red kidney beans', 'light red kidney beans', 'white kidney beans', 'pinto beans', 'white beans', 'cannellini beans', 'navy beans', 'great northern beans', 'romano beans', 'mixed beans'],
  ['vegetable oil', 'canola oil', 'sunflower oil', 'avocado oil', 'olive oil', 'light olive oil', 'cooking oil', 'oil', 'corn oil', 'grapeseed oil'],
  ['chicken broth', 'chicken stock', 'low sodium chicken broth', 'reduced sodium chicken broth'],
  ['vegetable broth', 'vegetable stock', 'low sodium vegetable broth'],
  ['beef broth', 'beef stock', 'low sodium beef broth'],
  ['onion', 'yellow onion', 'white onion', 'sweet onion', 'spanish onion', 'cooking onion', 'vidalia onion'],
  ['carrot', 'baby carrots'],
  ['spinach', 'baby spinach'],
  ['sugar', 'white sugar', 'cane sugar'],
  ['brown sugar', 'light brown sugar', 'dark brown sugar', 'golden brown sugar'],
  ['green onion', 'scallion', 'spring onion'],
  ['cilantro', 'fresh coriander', 'coriander leaves'],
  // Garlic powder does when there is no fresh garlic (and fresh for powder)
  ['garlic', 'garlic clove', 'garlic cloves', 'fresh garlic', 'minced garlic', 'garlic powder', 'granulated garlic'],
  ['heavy cream', 'whipping cream', 'heavy whipping cream', '35% cream'],
  ['soy sauce', 'tamari', 'low sodium soy sauce', 'light soy sauce'],
  ['white rice', 'long grain rice', 'long grain white rice', 'basmati rice', 'jasmine rice', 'rice'],
  ['penne', 'penne rigate', 'dry pasta', 'dried pasta', 'rotini', 'tri-color rotini', 'fusilli', 'elicoidali', 'rigatoni', 'ziti', 'macaroni', 'elbow macaroni', 'farfalle', 'short pasta', 'pasta'],
  ['spaghetti', 'linguine', 'fettuccine', 'spaghettini', 'dry spaghetti', 'spaghetti dry'],
  ['bell pepper', 'red bell pepper', 'green bell pepper', 'yellow bell pepper', 'orange bell pepper', 'sweet pepper', 'mixed sweet peppers', 'mini sweet peppers'],
  ['diced tomatoes', 'canned diced tomatoes', 'crushed tomatoes', 'canned tomatoes', 'whole peeled tomatoes', 'fire roasted tomatoes', 'fire roasted diced tomatoes', 'petite diced tomatoes', 'tomato sauce', 'canned tomato sauce', 'fire roasted tomato sauce'],
  ['cherry tomatoes', 'grape tomatoes'],
  ['parmesan', 'parmesan cheese', 'parmigiano reggiano'],
  ['cheddar', 'cheddar cheese', 'old cheddar', 'medium cheddar', 'mild cheddar', 'sharp cheddar', 'aged cheddar'],
  ['mozzarella', 'mozzarella cheese', 'part skim mozzarella'],
  ['milk', '2% milk', '1% milk', 'skim milk', '3.25% milk'],
  ['lemon juice', 'bottled lemon juice'],
  ['all purpose flour', 'flour', 'white flour', 'unbleached all purpose flour', 'unbleached flour'],
  ['zucchini', 'yellow squash'],
  ['cornstarch', 'corn starch', 'cornflour', 'corn flour starch'],
  // The household's own stand-ins: any onion or onion powder, ginger powder for fresh, lemon juice or vinegar for lime
  ['red onion', 'onion', 'yellow onion', 'white onion', 'sweet onion', 'onion powder'],
  ['ginger', 'fresh ginger', 'ginger root', 'ginger, raw', 'ground ginger', 'ginger powder'],
  ['lime juice', 'fresh lime juice', 'lime', 'limes', 'lime wedges', 'lemon juice', 'bottled lemon juice', 'lemon', 'rice vinegar', 'white vinegar', 'apple cider vinegar'],
  // Fresh or frozen, one berry does for another on pancakes, oats or in a smoothie
  ['strawberries', 'blueberries', 'raspberries', 'blackberries', 'mixed berries', 'berry blend', 'wild blueberries'],
]

// Each food in the first list may be swapped for one in the second (and back)
const SUGGESTED_PAIRS: [string[], string[]][] = [
  [['chicken breast', 'boneless skinless chicken breast', 'chicken breasts'], ['chicken thighs', 'boneless skinless chicken thighs', 'chicken thigh']],
  [['ground beef', 'lean ground beef', 'extra lean ground beef'], ['ground turkey', 'ground chicken', 'ground pork']],
  [['sour cream'], ['greek yogurt', 'plain greek yogurt', 'plain yogurt']],
  [['butter'], ['margarine']],
  [['honey'], ['maple syrup']],
  [['rice vinegar', 'rice wine vinegar'], ['white vinegar', 'white wine vinegar', 'apple cider vinegar']],
  [['lemon juice'], ['lime juice']],
  [['onion', 'yellow onion', 'white onion'], ['red onion', 'shallot']],
  [['white rice', 'basmati rice', 'jasmine rice'], ['brown rice']],
  [['chicken broth', 'chicken stock'], ['vegetable broth', 'vegetable stock']],
  [['tomato', 'roma tomato'], ['cherry tomatoes', 'grape tomatoes']],
  [['spinach', 'baby spinach'], ['kale']],
  [['parsley'], ['cilantro']],
  [['heavy cream', 'whipping cream'], ['half and half', '10% cream']],
  [['bacon'], ['pancetta']],
  [['strawberries', 'blueberries', 'raspberries', 'blackberries', 'mixed berries'], ['mango', 'mango chunks', 'pineapple', 'pineapple chunks', 'peaches', 'sliced peaches']],
]

const closeByName = new Map<string, Set<string>>()
// Each close food's name as written, so a brand product (ReaLemon Lemon Juice) matches it
const closeLabels = new Map<string, string>()
for (const group of CLOSE_GROUPS) {
  for (const label of group) if (!closeLabels.has(stockName(label))) closeLabels.set(stockName(label), label)
  const names = group.map(stockName)
  for (const name of names) {
    const others = closeByName.get(name) ?? new Set<string>()
    for (const other of names) if (other !== name) others.add(other)
    closeByName.set(name, others)
  }
}

// One way only: the household uses sugar free syrup for maple syrup, but a
// recipe that asks for sugar free may mean it
const ONE_WAY: [from: string[], to: string][] = [
  [['maple syrup', 'pure maple syrup'], 'sugar free syrup'],
]
for (const [from, to] of ONE_WAY) {
  closeLabels.set(stockName(to), to)
  for (const name of from.map(stockName)) closeByName.set(name, new Set([...(closeByName.get(name) ?? []), stockName(to)]))
}

const suggestedByName = new Map<string, Set<string>>()
for (const [left, right] of SUGGESTED_PAIRS) {
  const a = left.map(stockName)
  const b = right.map(stockName)
  for (const [from, to] of [[a, b], [b, a]]) {
    for (const name of from) {
      const others = suggestedByName.get(name) ?? new Set<string>()
      for (const other of to) others.add(other)
      suggestedByName.set(name, others)
    }
  }
}

/** The foods (as stockNames) that can stand in for this one without asking. */
export function closeSwapsFor(name: string): string[] {
  return [...(closeByName.get(stockName(name)) ?? [])]
}

/** A close food's name as written in the swap list, from its stockName. */
export function closeSwapLabel(key: string): string {
  return closeLabels.get(key) ?? key
}

/** The foods (as stockNames) that could stand in for this one if the household agrees. */
export function suggestedSwapsFor(name: string): string[] {
  const own = stockName(name)
  const close = closeByName.get(own) ?? new Set<string>()
  return [...(suggestedByName.get(own) ?? [])].filter(other => !close.has(other) && other !== own)
}

export interface SwapRule {
  from_name: string;
  to_name: string;
}

/**
 * The household's always-swap for an ingredient, if any: its name before any
 * comma or bracket ends with the rule's words ("light sour cream", "sour
 * cream, to serve"), not just contains them ("sour cream and onion chips").
 * As swap_rule_matches in migration 129.
 */
export function ruleFor<T extends SwapRule>(rules: T[], ingredientName: string | null | undefined): T | undefined {
  const head = (ingredientName ?? '').split(',')[0].split('(')[0].replace(/\s+/g, ' ').trim().toLowerCase()
  if (!head) return undefined
  return rules.find(rule => {
    const words = rule.from_name.replace(/\s+/g, ' ').trim().toLowerCase()
    if (!words || head === rule.to_name.trim().toLowerCase()) return false
    const escaped = words.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
    return new RegExp(`(^|[^a-z0-9])${escaped}(s|es)?$`).test(head)
  })
}
