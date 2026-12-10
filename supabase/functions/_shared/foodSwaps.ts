// Foods that can stand in for each other. Close swaps the planner makes on its
// own from what is in the house (black beans for kidney beans, canola oil for
// vegetable oil); suggested swaps change the dish more (chicken breast for
// thighs, Greek yogurt for sour cream), so they are offered and only made
// when the household says so. Names are matched by stockName.

import { stockName } from './foodNames.ts'

// Any food in a group can stand in for any other
const CLOSE_GROUPS: string[][] = [
  ['black beans', 'kidney beans', 'red kidney beans', 'dark red kidney beans', 'white kidney beans', 'pinto beans', 'white beans', 'cannellini beans', 'navy beans', 'great northern beans', 'romano beans', 'mixed beans'],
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
  ['garlic', 'garlic clove', 'garlic cloves'],
  ['heavy cream', 'whipping cream', 'heavy whipping cream', '35% cream'],
  ['soy sauce', 'tamari', 'low sodium soy sauce', 'light soy sauce'],
  ['white rice', 'long grain rice', 'long grain white rice', 'basmati rice', 'jasmine rice', 'rice'],
  ['penne', 'penne rigate', 'rotini', 'tri-color rotini', 'fusilli', 'elicoidali', 'rigatoni', 'ziti', 'macaroni', 'elbow macaroni', 'farfalle', 'short pasta', 'pasta'],
  ['spaghetti', 'linguine', 'fettuccine', 'spaghettini'],
  ['bell pepper', 'red bell pepper', 'green bell pepper', 'yellow bell pepper', 'orange bell pepper', 'sweet pepper', 'mixed sweet peppers', 'mini sweet peppers'],
  ['diced tomatoes', 'canned diced tomatoes', 'crushed tomatoes', 'canned tomatoes', 'whole peeled tomatoes'],
  ['cherry tomatoes', 'grape tomatoes'],
  ['parmesan', 'parmesan cheese', 'parmigiano reggiano'],
  ['cheddar', 'cheddar cheese', 'old cheddar', 'medium cheddar', 'mild cheddar', 'sharp cheddar', 'aged cheddar'],
  ['mozzarella', 'mozzarella cheese', 'part skim mozzarella'],
  ['milk', '2% milk', '1% milk', 'skim milk', '3.25% milk'],
  ['lemon juice', 'bottled lemon juice'],
  ['all purpose flour', 'flour', 'white flour', 'unbleached all purpose flour', 'unbleached flour'],
  ['zucchini', 'yellow squash'],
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
]

const closeByName = new Map<string, Set<string>>()
for (const group of CLOSE_GROUPS) {
  const names = group.map(stockName)
  for (const name of names) {
    const others = closeByName.get(name) ?? new Set<string>()
    for (const other of names) if (other !== name) others.add(other)
    closeByName.set(name, others)
  }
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

/** The foods (as stockNames) that could stand in for this one if the household agrees. */
export function suggestedSwapsFor(name: string): string[] {
  const own = stockName(name)
  const close = closeByName.get(own) ?? new Set<string>()
  return [...(suggestedByName.get(own) ?? [])].filter(other => !close.has(other) && other !== own)
}
