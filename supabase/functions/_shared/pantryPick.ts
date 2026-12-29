// "What we have" recipes: which foods in the house each request is built
// around. Given the whole stock sorted by date, every request leaned on the
// same first few items, and those were sauces and long-life goods years past
// their best-before date (gelatine, malt vinegar, Thousand Island dressing).
// Now sauces and seasonings only support a dish, only fresh food due within
// the week counts as "use soon", and each request features different foods.

export interface PantryItem {
  food_name: string
  expires_at: string | null
  storage_location: string | null
}

// Foods that flavour a dish rather than make one
const FLAVOURING = /\b(sauce|dressing|vinegar|oil|seasoning|spices?|ketchup|mustard|mayo|mayonnaise|relish|syrup|molasses|gelatine|gelatin|extract|essence|powder|paste|bouillon|stock|broth|honey|jam|jelly|marmalade|salsa|pesto|chutney|sriracha|tabasco|worcestershire|miso|tahini|sprinkles|food colou?ring|baking soda|yeast|cornstarch|salt|black pepper|peppercorns?|cinnamon|cumin|paprika|oregano|thyme|rosemary|nutmeg|curry|chili flakes|sugar(?! snap)|sweetener|icing|vanilla|cocoa|msg|pectin|glycerine?)\b/i

// Fresh food (fridge, freezer, counter) whose date is this close counts as use-soon
const USE_SOON_DAYS = 7
// Long past its date, it is a best-before on a shelf item, or gone: never featured
const STALE_AFTER_DAYS = 4

// How a food is packed or sweetened, not what it is ("peaches in light syrup")
const PACKING = /\b(in (light |heavy )?syrup|in (its own )?juice|in water|in oil|no (salt|sugar) added|reduced sodium|less salt|sugar[- ]free|unsalted|unsweetened)\b/gi
// A flavour word on one of these is the flavour of a food ("apple cinnamon rice cakes")
const FLAVOURED_FOOD = /\b(bars?|cakes?|cookies?|cereal|crackers?|chips|granola|yogh?o?urt|bread|cheese|ice cream|milk|tomatoes|peaches|cherries|fruit)\b/i
// Chicken base is a jar of paste for broth, not chicken
const ALSO_FLAVOURING = /\b(dip|dill weed|sauerkraut|(?:chicken|beef|vegetable) base)\b/i

export function isFlavouring(name: string): boolean {
  const plain = name.replace(PACKING, ' ')
  if (/\bmilk powder\b/i.test(plain)) return true
  if (FLAVOURED_FOOD.test(plain)) return false
  return FLAVOURING.test(plain) || ALSO_FLAVOURING.test(plain)
}

function daysFrom(today: string, date: string): number {
  return Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today)) / 86_400_000)
}

export interface PantryGroups {
  /** Fresh main foods due within the week, soonest first */
  useSoon: string[]
  /** The other main foods in the house */
  mains: string[]
  /** Sauces, seasonings and baking goods */
  flavourings: string[]
}

// Pet food and treats are not the family's food ("Chewy Lamb Sticks" for the dog)
const PET = /\b(pet|puppy|kitten|rawhide)\b|\bdog (treats?|chews?|delights|food|biscuits?|bones?)\b|\bcat (treats?|food|litter)\b|\bfor (dogs|cats)\b/i

export function groupPantry(items: PantryItem[], today: string): PantryGroups {
  const seen = new Set<string>()
  const useSoon: { name: string; days: number }[] = []
  const mains: string[] = []
  const flavourings: string[] = []
  for (const item of items) {
    const name = item.food_name.trim().slice(0, 60)
    const key = name.toLowerCase()
    if (!name || seen.has(key) || PET.test(name)) continue
    seen.add(key)
    if (isFlavouring(name)) {
      flavourings.push(name)
      continue
    }
    const days = item.expires_at ? daysFrom(today, item.expires_at) : null
    const fresh = item.storage_location !== 'pantry'
    if (fresh && days !== null && days >= -STALE_AFTER_DAYS && days <= USE_SOON_DAYS) useSoon.push({ name, days })
    else mains.push(name)
  }
  useSoon.sort((a, b) => a.days - b.days)
  return { useSoon: useSoon.map(entry => entry.name), mains, flavourings }
}

/** A copy in a random order, so requests and visits do not all start the same way. */
export function shuffled<T>(list: T[], random: () => number = Math.random): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/**
 * The foods each request features: use-soon food first, dealt out in turn so
 * no two requests share one, then the other main foods in a random order.
 */
export function featuresPerRequest(groups: PantryGroups, requests: number, perRequest: number, random: () => number = Math.random): string[][] {
  const order = [...groups.useSoon, ...shuffled(groups.mains, random)]
  const features: string[][] = Array.from({ length: requests }, () => [])
  order.forEach((food, index) => {
    const request = index % requests
    if (features[request].length < perRequest) features[request].push(food)
  })
  return features
}

// Main proteins, each counted once however many kinds are in the house
// (three tins of tuna are one protein, not three foods)
const PROTEINS: [string, RegExp][] = [
  ['chicken', /\bchicken\b/i], ['beef', /\bbeef\b|\bsteak\b/i], ['pork', /\bpork\b/i], ['turkey', /\bturkey\b/i],
  ['ham', /\bham\b/i], ['bacon', /\bbacon\b/i], ['sausage', /\bsausages?\b/i], ['lamb', /\blamb\b/i],
  ['tuna', /\btuna\b/i], ['salmon', /\bsalmon\b/i], ['shrimp', /\bshrimp|prawns?\b/i], ['white fish', /\b(cod|haddock|tilapia|pollock|basa|sole)\b/i],
  ['eggs', /\beggs?\b/i], ['tofu', /\btofu\b/i], ['lentils', /\blentils?\b/i], ['chickpeas', /\bchickpeas?\b/i],
  ['beans', /\b(black|kidney|pinto|white|navy|cannellini|baked) beans?\b/i], ['Greek yogurt', /\bgreek yog/i], ['cottage cheese', /\bcottage cheese\b/i],
]

/** The proteins in the house, one each, use-soon ones first and the rest mixed up. */
export function houseProteins(groups: PantryGroups, random: () => number = Math.random): string[] {
  const found = (names: string[]) => PROTEINS.filter(([, pattern]) => names.some(name => pattern.test(name))).map(([label]) => label)
  const soon = found(groups.useSoon)
  return [...soon, ...shuffled(found(groups.mains).filter(label => !soon.includes(label)), random)]
}

/** Each request's proteins, one per recipe, no two requests sharing one while there are enough. */
export function proteinsPerRequest(proteins: string[], requests: number, perRequest: number): string[][] {
  return Array.from({ length: requests }, (_, request) =>
    Array.from({ length: perRequest }, (_, k) => proteins[(request * perRequest + k) % Math.max(1, proteins.length)]).filter(Boolean))
    .map(list => [...new Set(list)])
}

// Cooked meat put by in portions (shredded chicken, pulled pork packs) is an
// ingredient to build on, though it is kept as a leftover or a ready meal; a
// finished dish (butter chicken, soup, pizza) is not
const COOKED = /\b(cooked|shredded|pulled|drumsticks?|roast(ed)?|grilled|frozen pack|portions?|packs?|cubed|diced)\b/i
const DISH = /\b(soup|rice|pizza|burritos?|parm(esan|igiana)?|nuggets?|strips|cutlettes|pie|lasagn[ae]|casserole|curry|butter chicken|stew|pasta|noodles?|sandwich|wraps?|tacos?|chili|bowl|block|jar|meal)\b/i

export function isCookedIngredient(name: string): boolean {
  return PROTEINS.some(([, pattern]) => pattern.test(name)) && COOKED.test(name) && !DISH.test(name)
}
