// Telling that a recipe's ingredient and something in the house are the same
// food. The grocery list (src/utils/groceryGeneration.ts) and the planner both
// use these, so they agree on what is in the house.

import { sameFoodWord } from './fuzzy.ts'

// Accents dropped, so Jalapeño is jalapeno
const plainLetters = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Words that do not change which food a name means: "large egg" and "Eggs,
// Medium" are eggs, "unsalted butter" and "Salted Butter" are butter.
const NAME_NOISE = new Set([
  'fresh', 'large', 'medium', 'small', 'lean', 'extra', 'unsalted', 'salted', 'whole', 'natural', 'organic',
  'kosher', 'table', 'sea', 'fine', 'plain', 'all', 'purpose', 'homogenized', '3.25%', 'shredded', 'grated',
  'chopped', 'minced', 'frozen', 'canned', 'virgin', 'raw', 'granulated', 'high', 'heat', 'pure',
])

// Large flake and old-fashioned oats are rolled oats, whatever else the pack
// says ("Large Flake 100% Whole Grain Oats Club Size"). Quick, instant and
// steel-cut oats are their own foods, and so is anything made with oats.
const ROLLED_OATS = /\b(large[- ]flake|old[- ]fashioned|rolled)\b.*\boats\b/i
const NOT_PLAIN_OATS = /\b(quick|instant|minute|steel|bars?|milk|flour|bran|granola|cookies?|bread|muffins?)\b/i

// A food-database heading before the food itself: "Spices, pepper, black" is black pepper
const lessHeading = (name: string) => {
  const food = name.replace(/^\s*spices?\s*,\s*/i, '')
  return ROLLED_OATS.test(food) && !NOT_PLAIN_OATS.test(food) ? 'rolled oats' : food
}

/** The broths a household makes from bouillon, and keeps as bouillon. */
export type BrothKind = 'vegetable' | 'beef' | 'chicken'

// A jar of soup base ("Organic Roasted Chicken Base"), a paste stirred into water
const isSoupBase = (foodName: string) => /\b(?:chicken|beef|vegetable) base\s*$/i.test(foodName.split(/[,(]/)[0])

/**
 * Grams of broth a gram of bouillon makes with water. A pack kept by count
 * makes what its box says: a sachet or small cube (under 7 g) makes a cup
 * (250 ml), a large cube two. Loose powder makes 50 times its weight (a
 * teaspoon a cup), and so does a jar of it (over 30 g: no cube is that big).
 * Soup base is heavier: 6 g a cup.
 */
export function brothPerBouillonGram(gramsEach?: number | null, foodName = ''): number {
  if (isSoupBase(foodName)) return 250 / 6
  if (gramsEach != null && gramsEach > 0 && gramsEach <= 30) return (gramsEach < 7 ? 250 : 500) / gramsEach
  return 50
}

const brothKindIn = (name: string): BrothKind | null =>
  /vegetable|veggie/.test(name) ? 'vegetable' : /beef/.test(name) ? 'beef' : /chicken/.test(name) ? 'chicken' : null

/** The broth a bouillon or soup base makes ("Vegetable Bouillon (cubes)" makes vegetable broth); null for any other food. */
export function bouillonKind(foodName: string): BrothKind | null {
  return remembered(bouillonKinds, foodName, bouillonKindOf)
}
const bouillonKinds = new Map<string, BrothKind | null>()

function bouillonKindOf(foodName: string): BrothKind | null {
  const name = foodName.toLowerCase()
  return /\bbouillon\b|\boxo\b/.test(name) || isSoupBase(foodName) ? brothKindIn(name) : null
}

/** The broth an ingredient asks for ("beef broth", "chicken stock"); null for bouillon itself and for any other food. */
export function brothKind(ingredientName: string): BrothKind | null {
  const name = ingredientName.toLowerCase()
  if (!/\b(broth|stock)\b/.test(name) || /\b(bouillon|oxo|cubes?|powder|concentrate)\b/.test(name)) return null
  return brothKindIn(name)
}

/** Whether broth of this kind does for an ingredient: "chicken or vegetable broth" takes either. */
export function takesBroth(ingredientName: string, kind: BrothKind): boolean {
  const asked = brothKind(ingredientName)
  if (asked === null || asked === kind) return asked === kind
  return /\bor\b/i.test(ingredientName) && new RegExp(`\\b${kind}\\b`, 'i').test(ingredientName)
}

// One of a food: "bay leaves" is a bay leaf, "berries" a berry, "tomatoes" a
// tomato, "carrots" a carrot ("ss" stays: "swiss" is not plural)
function singular(word: string): string {
  if (word === 'leaves') return 'leaf'
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y'
  if (word.length > 4 && word.endsWith('oes')) return word.slice(0, -2)
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
}

// Spices where "ground" says nothing: a recipe's "black pepper" is the jar of
// Ground Black Pepper. Elsewhere it matters (ground beef, ground ginger and
// fresh ginger, ground mustard and the yellow kind), so it stays.
const GROUND_SPICES = new Set(['black', 'white', 'pepper', 'cumin', 'cinnamon', 'nutmeg', 'cardamom', 'allspice', 'turmeric', 'paprika', 'sumac'])

/**
 * A food's name cut down to what it is, for telling that a recipe's
 * ingredient and something in the house are the same food: lower case, no
 * punctuation, plurals and describing words dropped, words in a fixed order.
 * "Ground" goes only from the spices sold no other way (GROUND_SPICES).
 */
export function stockName(name: string): string {
  return remembered(stockNames, name, stockNameOf)
}

// The planner matches every "use this up" item against every ingredient of
// every recipe (about 100,000 pairs), so names are worked out once each
const stockNames = new Map<string, string>()
const nameWordLists = new Map<string, string[]>()
function remembered<T>(cache: Map<string, T>, name: string, work: (name: string) => T): T {
  const known = cache.get(name)
  if (known !== undefined) return known
  if (cache.size > 20_000) cache.clear()
  const value = work(name)
  cache.set(name, value)
  return value
}

function stockNameOf(name: string): string {
  const words = plainLetters(lessHeading(name)).toLowerCase().replace(/[^a-z0-9%. ]+/g, ' ').split(/\s+/).filter(Boolean)
  // "Ground" before the spice, or after it at the end: "Black Pepper, ground"
  const groundSaysNothing = (index: number) =>
    GROUND_SPICES.has(words[index + 1] ?? '') || (index === words.length - 1 && GROUND_SPICES.has(words[index - 1] ?? ''))
  return words
    .filter((word, index) => (word === 'ground' ? !groundSaysNothing(index) : !NAME_NOISE.has(word)))
    .map(singular)
    .sort()
    .join(' ')
}

/** A name's words in order, lower case, plurals and describing words dropped. */
function nameWords(name: string): string[] {
  return remembered(nameWordLists, name, nameWordsOf)
}

function nameWordsOf(name: string): string[] {
  return plainLetters(lessHeading(name)).toLowerCase().replace(/[^a-z0-9%. ]+/g, ' ').split(/\s+/).filter(Boolean)
    .filter(word => !NAME_NOISE.has(word))
    .map(singular)
}

/**
 * Whether a product put on the list by hand is the food an ingredient names:
 * every word of the ingredient is in the product's name and both end on the
 * same word. "Greek yogurt" is "Kirkland Signature Plain Greek Yogurt" and
 * "rolled oats" is "Whole Grain Rolled Oats"; "chicken" is not "Chicken Broth".
 */
export function isListedProductOf(ingredientName: string, productName: string): boolean {
  return isListedAs(wordsOf(ingredientName), wordsOf(productName))
}

// A name's words, and the words run together
interface NameWords { words: string[]; joined: string }
const wordsOf = (name: string): NameWords => {
  const words = nameWords(name)
  return { words, joined: words.join('') }
}

function isListedAs(ingredient: NameWords, product: NameWords): boolean {
  if (ingredient.words.length === 0 || product.words.length === 0) return false
  if (sameAsWritten(ingredient, product)) return true
  if (!sameFoodWord(ingredient.words[ingredient.words.length - 1], product.words[product.words.length - 1])) return false
  return ingredient.words.every(word => hasFoodWord(product.words, word))
}

// A word in the list, allowing a slip in a long word ("mozzarela")
function hasFoodWord(words: string[], word: string): boolean {
  return words.includes(word) || words.some(other => sameFoodWord(other, word))
}

/**
 * Whether the ingredient is the product's name, or how it ends, with the
 * spaces taken out: "cornstarch" is Corn Starch and "corn starch" is
 * Cornstarch. Only at a word's start: "corn" is not Popcorn.
 */
function sameAsWritten(ingredient: NameWords, product: NameWords): boolean {
  if (!product.joined.endsWith(ingredient.joined)) return false
  let start = 0
  for (const word of product.words) {
    if (start === product.joined.length - ingredient.joined.length) return true
    start += word.length
  }
  return false
}

// A recipe's plain "pepper" is black pepper
const PLAIN_NAMES: Record<string, string> = { pepper: 'black pepper' }

/**
 * Whether one of the household's always-on-hand basics is the food a recipe
 * asks for: the same food by name ("kosher salt" is Salt, "black pepper" and
 * "pepper" are Ground Black Pepper), or by what is named before a comma
 * ("Kosher Salt, Coarse" covers "salt"). Only the same food: a jar of Ground
 * Ginger is not fresh ginger, Dried Parsley is not fresh parsley.
 */
export function isBasicFor(basicName: string, ingredientName: string): boolean {
  const plain = stockName(ingredientName)
  const ingredient = PLAIN_NAMES[plain] ?? plain
  if (!ingredient) return false
  return stockName(basicName) === ingredient || stockName(basicName.split(',')[0]) === ingredient
}

/**
 * The basic that covers an ingredient, if any is switched on. "Salt and
 * pepper" is covered when each of them is.
 */
export function basicCovering<T extends { name: string; on_hand: boolean }>(basics: T[], ingredientName: string | null | undefined): T | undefined {
  if (!ingredientName) return undefined
  const on = basics.filter(basic => basic.on_hand)
  const whole = on.find(basic => isBasicFor(basic.name, ingredientName))
  if (whole) return whole
  const parts = ingredientName.split(/\s+(?:and|&)\s+|\s*&\s*/i).map(part => part.trim()).filter(Boolean)
  if (parts.length < 2) return undefined
  const covering = parts.map(part => on.find(basic => isBasicFor(basic.name, part)))
  return covering.every(Boolean) ? covering[0] : undefined
}

// Words that make a product a different food from the plain one: Ground Ginger
// is not ginger, Garlic Sauce is not garlic, Gram Flour is not flour.
const KIND_WORDS = new Set([
  'ground', 'dried', 'powder', 'powdered', 'paste', 'sauce', 'seasoning', 'pickled', 'pickle', 'smoked', 'sliced', 'deli',
  'breaded', 'gram', 'besan', 'almond', 'coconut', 'rice', 'oat', 'corn', 'chickpea', 'gluten', 'free', 'sweetened', 'unsweetened',
  'flavoured', 'flavored', 'instant', 'protein', 'mix', 'blend', 'bar', 'chip', 'cracker', 'dressing', 'dip', 'soup', 'extract',
  'flake', 'seed', 'stick', 'syrup', 'candied', 'roasted', 'spread', 'jam', 'jelly', 'concentrate', 'drink', 'cocktail',
  'light', 'diet', 'low', 'fat', 'sodium', 'wheat', 'grain', 'quick', 'minute', 'noodle', 'cake', 'cookie', 'pie',
  'sesame', 'chili', 'truffle', 'toasted', 'hot', 'spicy', 'garlic', 'herb', 'lemon', 'lime', 'vanilla', 'chocolate', 'maple', 'honey',
])

// For a one-word food ("spinach", "milk", "butter") more words make another
// food: Peanut Butter, Cream Cheese, Sour Cream, Icing Sugar, Green Beans.
const ONE_WORD_KIND_WORDS = new Set([
  'peanut', 'cream', 'sour', 'icing', 'green', 'ice', 'wild', 'cottage', 'evaporated', 'condensed', 'sparkling', 'jelly',
  'cashew', 'soy', 'oyster', 'fish', 'hoisin', 'tomato', 'apple', 'orange', 'grape', 'cider', 'wine', 'stock', 'broth',
])

/**
 * Whether a product in the house is the food a recipe names, under its brand
 * or pack wording: "lemon juice" is ReaLemon Lemon Juice, "spinach" is
 * Farmer's Market Spinach. Never when the product has a word that makes it
 * another food (KIND_WORDS; for a one-word food, ONE_WORD_KIND_WORDS too):
 * Ground Ginger is not ginger, Peanut Butter is not butter.
 */
export function isSameProduct(ingredientName: string, productName: string): boolean {
  const names = remembered(productForms, productName, productFormsOf)
  return remembered(askedForms, ingredientName, askedFormsOf).some(asked =>
    names.some(name => {
      if (!isListedAs(asked, name)) return false
      if (name.joined === asked.joined) return true
      const extra = name.words.filter(word => !hasFoodWord(asked.words, word))
      return !extra.some(word => KIND_WORDS.has(word) || (asked.words.length === 1 && ONE_WORD_KIND_WORDS.has(word)))
    })
  )
}

// The ways a name can be read, worked out once: the planner compares every
// ingredient of every recipe with every product in the house, and is cut off
// by the server when that takes too long
const askedForms = new Map<string, NameWords[]>()
const productForms = new Map<string, NameWords[]>()
const askedFormsOf = (name: string) => formsOf([name, turnedRound(name)])
const productFormsOf = (name: string) => formsOf([name, name.split(',')[0], turnedRound(name)])
const formsOf = (names: (string | null)[]): NameWords[] =>
  [...new Set(names)].filter(name => name !== null).map(wordsOf).filter(form => form.words.length > 0)

/**
 * A name written food first, kind after, read the usual way round: "Oil -
 * Sesame" is sesame oil, "Miso Paste, White" is white miso paste. Only when
 * one or two words follow a single comma or dash; null otherwise.
 */
function turnedRound(name: string): string | null {
  const parts = lessHeading(name).replace(/\(.*?\)/g, ' ').split(/\s+-\s+|\s*,\s*/).map(part => part.trim()).filter(Boolean)
  if (parts.length !== 2 || parts[1].split(/\s+/).length > 2) return null
  return `${parts[1]} ${parts[0]}`
}

// Words that only say how a food is cut or packed: a recipe's "sliced deli ham"
// is the house's Sliced Ham
const CUT_WORDS = new Set(['deli', 'sliced', 'chopped', 'diced'])

// Words on a pack or in a recipe that say how the food is sold or cut, not
// which food it is: Penne Rigate is penne, Oregano Rubbed and Dill Weed are
// oregano and dill, Sliced Ripe Olives are olives, Butternut Squash Chunks are squash
const PACK_WORDS = new Set(['sliced', 'diced', 'pitted', 'ripe', 'rubbed', 'weed', 'rigate', 'squeezed', 'freshly', 'solid', 'shelled', 'chunk', 'chunks'])

// "Fusilli pasta" is fusilli (not when another word follows: spaghetti pasta sauce)
const SHAPED_PASTA = /\b(fusilli|penne|rotini|spaghetti|spaghettini|linguine|fettuccine|macaroni|rigatoni|farfalle|orzo|cavatappi|ditali|elicoidali|tagliatelle|capellini|bucatini|gemelli)\s+pasta(?=\s*(?:,|$))/gi

// Cartons made for coffee leave out the word milk: "Barista Soy" is barista soy milk
const BARISTA_MILK = /^(?!.*\b(?:milk|creamer|coffee)\b)(?=.*\bbarista\b)(.*\b(?:soy|oat|almond|coconut|cashew))\b(?=\s*(?:,|$))/i

/**
 * A name without what only describes the pack: brackets, fat percentages
 * ("2% M.F"), "lactose free", "no pulp", pack sizes ("2.5lb Bag"), "of
 * Modena" and PACK_WORDS; SHAPED_PASTA and BARISTA_MILK are put the usual way.
 * The name as it was if nothing would be left.
 */
function packPlain(name: string): string {
  return remembered(packPlainNames, name, packPlainOf)
}
const packPlainNames = new Map<string, string>()

function packPlainOf(name: string): string {
  const plain = name
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*%(?:\s*m\.?\s*f\.?)?/gi, ' ')
    .replace(/\b(?:lactose[- ]free|no pulp|of modena)\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:lbs?|kg|g|oz|ml|l)\b(?:\s+bag\b)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(SHAPED_PASTA, '$1')
    .replace(BARISTA_MILK, '$1 milk')
    .split(/(\s+|,)/)
    .filter(part => !PACK_WORDS.has(part.toLowerCase()))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return stockName(plain) ? plain : name.replace(/\(.*?\)/g, ' ')
}

// One food under two names, which no shared last word gives away: the product
// in the house, then the ingredient. Only the same food, never a stand-in.
const SAME_FOOD: [product: RegExp, ingredient: RegExp][] = [
  [/\bchipotle\b.*\bpowder\b/i, /\bground chipotle\b|\bchipotle\b.*\bpowder\b/i],
  // The seeds are what is inside the pods
  [/\bgreen cardamom\b/i, /\bcardamom (?:seeds?|pods?)\b/i],
  // White corn syrup is the light kind
  [/^(?!.*\bdark\b).*\bcorn syrup\b/i, /^\s*(?:light |white )?corn syrup\b(?!.*\bdark\b)/i],
  [/\bpancake mix\b/i, /\bpancake(?: (?:and|&) waffle)? mix\b/i],
  [/\bcooking spray\b/i, /\b(?:spray oil|oil spray|cooking spray)\b/i],
  [/\bgraham (?:crackers?|wafers?)\b/i, /\bgraham (?:crackers?|wafers?)\b/i],
  [/\bsuper hero\b.*\bmix\b|\bmix\b.*\bsuper hero\b/i, /\bsuper hero\b.*\bmix\b/i],
  // A recipe that names no shape takes any
  [
    /^(?!.*\b(?:sauce|salad|soup|squash)\b).*\b(?:elicoidali|penne|fusilli|rotini|rigatoni|cavatappi|farfalle|macaroni|spaghetti|spaghettini|linguine|fettuccine|tagliatelle)\b/i,
    /^\s*(?:(?:dry|dried|uncooked) )?pasta\s*(?:, (?:dry|dried|uncooked))?\s*$/i,
  ],
]

// Besan, gram flour and chickpea flour are one flour (not a pasta or a wrap made of it)
const CHICKPEA_FLOUR = /^(?!.*\b(?:pasta|noodles?|tortillas?|wraps?|crackers?|chips|puffs|bread|mix)\b).*\b(?:besan|(?:chick ?pea|garbanzo(?: bean)?|gram|chana) flour)\b/i

// Another food the household is happy to use in a recipe's place, one way only
const HOUSE_STAND_INS: [product: RegExp, ingredient: RegExp][] = [
  [/\bsugar[- ]free (?:maple |pancake |table )?syrup\b/i, /\bmaple syrup\b/i],
  // Ranch is one sauce, sold as a dressing or a dip (not the dry mix)
  [/\branch (?:dressing|dip|sauce)\b(?!.*\b(?:mix|seasoning|powder)\b)/i, /\branch (?:dressing|dip|sauce)\b(?!.*\b(?:mix|seasoning|powder)\b)/i],
  [CHICKPEA_FLOUR, CHICKPEA_FLOUR],
]

// The little pouch that comes with wings or nuggets: "Honey Garlic Sauce pouch (from wings)"
const SAUCE_POUCH = /^(.*\b(?:sauce|dip|dressing))\s+(?:pouch|pouches|packet|packets)\b/i

/**
 * Whether a product may be used in place of what a recipe asks for, once that
 * has run out: sugar free syrup for maple syrup, a dip pouch for the sauce.
 */
export function standsInFor(productName: string, ingredientName: string): boolean {
  if (sharesPair(standInProducts, standInIngredients, HOUSE_STAND_INS, productName, ingredientName)) return true
  const sauce = remembered(pouchSauces, productName, name => name.match(SAUCE_POUCH)?.[1] ?? null)
  return sauce !== null && isSameProduct(ingredientName, sauce)
}
const standInProducts = new Map<string, number[]>()
const standInIngredients = new Map<string, number[]>()
const pouchSauces = new Map<string, string | null>()

// Whether one pair of a list fits both names. Which pairs a name fits is
// worked out once per name: most fit none
function sharesPair(products: Map<string, number[]>, ingredients: Map<string, number[]>, pairs: [RegExp, RegExp][], productName: string, ingredientName: string): boolean {
  const fits = (side: 0 | 1) => (name: string) => pairs.flatMap((pair, index) => (pair[side].test(name) ? [index] : []))
  const asked = remembered(ingredients, ingredientName, fits(1))
  return asked.length > 0 && remembered(products, productName, fits(0)).some(index => asked.includes(index))
}

/** The items that may be used in an ingredient's place, a bottle before the little pouches. */
export function standInsAmong<T extends { food_name: string }>(items: T[], ingredientName: string): T[] {
  const found = items.filter(item => standsInFor(item.food_name, ingredientName))
  const isPouch = (item: T) => SAUCE_POUCH.test(item.food_name)
  return [...found.filter(item => !isPouch(item)), ...found.filter(isPouch)]
}

const sameFoodProducts = new Map<string, number[]>()
const sameFoodIngredients = new Map<string, number[]>()

/**
 * Whether a recipe's ingredient can be made with a product in the house, for
 * matching stock to recipes on the Recipes page and the planner's "use this
 * up" items. Pack wording in either name is left out first (packPlain:
 * "Haggis (homemade)" is haggis, "Plain Greek Yogurt 2% M.F" is Greek
 * yogurt). True when:
 * - it is the same food by name, or the product under its brand or pack
 *   wording (isSameProduct); the name before "in" counts too, so "sour
 *   cherries" is Pitted Sour Cherries in Light Syrup;
 * - the ingredient's two or more words before a comma are all in the product, both end on
 *   the same food, and the product adds no word that makes it another food
 *   unless the ingredient says it ("almond milk, unsweetened" is Unsweetened
 *   Original Almond Milk);
 * - the product's words are all in the ingredient, which adds only words for
 *   how it is cut ("sliced deli ham" is Sliced Ham; "peanut butter" is not
 *   Butter);
 * - the product is the bouillon or soup base that makes the broth the ingredient names;
 * - they are one food under two names (SAME_FOOD), or the household uses one
 *   for the other (HOUSE_STAND_INS).
 */
export function usesStockItem(ingredientName: string | null | undefined, productName: string): boolean {
  if (!ingredientName) return false
  if (sharesPair(sameFoodProducts, sameFoodIngredients, SAME_FOOD, productName, ingredientName)) return true
  if (standsInFor(productName, ingredientName)) return true
  const makes = bouillonKind(productName)
  if (makes && (takesBroth(ingredientName, makes) || bouillonKind(ingredientName) === makes)) return true
  const ingredientFull = packPlain(ingredientName)
  if (!stockName(ingredientFull)) return false
  const product = packPlain(productName)
  // Every way below needs a word in common: most pairs stop here
  const productWordList = nameWords(product)
  if (!nameWords(ingredientFull).some(word => hasFoodWord(productWordList, word)) && nameWords(ingredientFull).join('') !== productWordList.join('')) return false
  // A recipe's plain "pepper" is the spice, not sweet peppers; its plain "vinegar" is not balsamic
  if (/^\s*pepper\s*$/i.test(ingredientFull) && /\bpeppers\b/i.test(productName)) return false
  if (/^\s*vinegar\s*$/i.test(ingredientFull) && /\bbalsamic\b/i.test(productName)) return false
  const productNames = [product, product.split(/\s+in\s+/i)[0]]
  const ingredient = stockName(ingredientFull)
  if (productNames.some(name => stockName(name) === ingredient || stockName(name.split(',')[0]) === ingredient || isSameProduct(ingredientFull, name))) return true

  const allIngredientWords = nameWords(ingredientFull)
  const ingredientWords = nameWords(ingredientFull.split(',')[0])
  return productNames.some(name => {
    const productWords = nameWords(name.split(',')[0])
    if (ingredientWords.length === 0 || productWords.length === 0) return false
    if (ingredientWords[ingredientWords.length - 1] !== productWords[productWords.length - 1]) return false
    const productExtra = productWords.filter(word => !ingredientWords.includes(word))
    const productAddsNoKind = productExtra.every(word => allIngredientWords.includes(word) || !(KIND_WORDS.has(word) || (ingredientWords.length === 1 && ONE_WORD_KIND_WORDS.has(word))))
    // Two words at least: a bare "sauce" is not Worcestershire Sauce
    if (ingredientWords.length >= 2 && ingredientWords.every(word => productWords.includes(word)) && productAddsNoKind) return true
    const ingredientExtra = ingredientWords.filter(word => !productWords.includes(word))
    return productWords.every(word => ingredientWords.includes(word)) && ingredientExtra.every(word => CUT_WORDS.has(word))
  })
}
