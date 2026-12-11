import type { Diet } from '../types/database'

// Whether a recipe is vegan, vegetarian or neither, worked out from its
// ingredient names. Meat, poultry and fish (stock, fish sauce and gelatin
// too) make it neither; dairy, eggs and honey make it vegetarian. Plant-based
// versions (oat milk, vegan butter, vegetable stock) do not count. A name it
// cannot be sure of (plain "broth") keeps the recipe out of the filter it
// might not fit, and is listed so the household can say.

export interface DietCheck {
  diet: Diet
  /** Ingredients that make it neither */
  meat: string[]
  /** Ingredients that make it vegetarian but not vegan */
  animal: string[]
  /** Ingredients it could not be sure of */
  unsure: string[]
}

// A word that makes an ingredient plant-based whatever else it names
const PLANT = /\b(vegan|vegetarian|veggie|plant[- ]based|meatless|meat[- ]free|dairy[- ]free|egg[- ]free|non[- ]dairy|beyond|impossible|tofurky|gardein|quorn|nutritional yeast|aquafaba|vegetable (stock|broth|bouillon)|mushroom (stock|broth)|no[- ]chicken|no[- ]beef|chicken[- ]style|beef[- ]style|not[- ]chicken)\b/

// Not what the words look like: peanut butter is not dairy, an oyster
// mushroom is not seafood, oat milk is not milk
const NOT_ANIMAL = /\b((oat|almond|soy|soya|cashew|rice|coconut|hemp|pea|macadamia) (milk|cream|creamer|yogh?urt|butter|cheese|beverage)|(peanut|almond|cashew|nut|seed|sunflower|apple|pumpkin|cocoa|shea|soy|sesame) butter|butter (beans?|lettuce|squash|nut)|butternut|cream of tartar|oyster(?=[a-z ]*mushrooms?)|eggplants?|egg ?plant|swiss chard|duck sauce|cream soda|cream(ed)? corn|chicken of the woods|hen of the woods|crab apples?)\b/g

const MEAT = /\b(chicken|beef|pork|lamb|mutton|turkey|duck|goose|veal|venison|bison|elk|rabbit|ham|hams|bacon|prosciutto|pancetta|guanciale|salami|pepperoni|chorizo|sausages?|kielbasa|bratwurst|hot ?dogs?|wieners?|frankfurters?|meatballs?|meat|steaks?|sirloin|ribeye|tenderloin|(spare|short|back|baby back|pork) ribs?|brisket|chuck|ground (round|sirloin)|jerky|chicharr[oó]n|lard|suet|tallow|schmaltz|drippings|gelatin|gelatine|marshmallows?|anchov(y|ies)|fish|salmon|tuna|cod|haddock|halibut|tilapia|trout|pollock|snapper|mahi|swordfish|sardines?|mackerel|herring|caviar|shrimps?|prawns?|crab|lobster|scallops?|clams?|mussels?|oysters?|squid|calamari|octopus|crawfish|crayfish|seafood|bonito|dashi|worcestershire|caesar dressing|foie gras|liver|bone broth|giblets|oxtail|tripe)\b/

const ANIMAL = /\b(milk|butter|buttermilk|ghee|cream|creamer|half[- ]and[- ]half|cheeses?|parmesan|parmigiano|pecorino|mozzarella|cheddar|feta|ricotta|paneer|halloumi|brie|camembert|gouda|gruyere|gruyère|havarti|provolone|swiss|monterey jack|colby|mascarpone|burrata|queso|cotija|yogh?urt|kefir|labneh|skyr|whey|casein|curds?|eggs?|egg whites?|egg yolks?|yolks?|mayo|mayonnaise|aioli|honey|custard|ice cream|creme fraiche|crème fraîche|condensed milk|evaporated milk|tzatziki|pesto|alfredo|naan|brioche|challah)\b/

// Could be made either way
const UNSURE_MEAT = /\b(stock|broth|bouillon|consomm[eé]|demi[- ]glace|gravy|curry paste|kimchi|caesar|fish[- ]?style)\b/
const UNSURE_ANIMAL = /\b(chocolate|cookies?|biscuits?|cake|pastry|pie crust|wonton|dumplings?|margarine|ranch)\b/

export function checkDiet(ingredientNames: string[]): DietCheck {
  const meat: string[] = []
  const animal: string[] = []
  const unsure: string[] = []
  for (const original of ingredientNames) {
    const name = (original ?? '').toLowerCase().replace(NOT_ANIMAL, ' ')
    if (!name.trim()) continue
    const plant = PLANT.test(name)
    if (!plant && MEAT.test(name)) meat.push(original)
    else if (!plant && ANIMAL.test(name)) animal.push(original)
    else if (!plant && UNSURE_MEAT.test(name)) unsure.push(original)
  }
  const diet: Diet = meat.length > 0 || unsure.length > 0 ? 'neither' : animal.length > 0 ? 'vegetarian' : 'vegan'
  return { diet, meat, animal, unsure }
}

// Names a vegan might still need to check (egg pasta, butter in a pastry).
// Only listed; they do not change what the recipe is.
export function veganDoubts(ingredientNames: string[]): string[] {
  return ingredientNames.filter((original) => {
    const name = (original ?? '').toLowerCase()
    return !PLANT.test(name) && UNSURE_ANIMAL.test(name) && !ANIMAL.test(name.replace(NOT_ANIMAL, ' ')) && !MEAT.test(name)
  })
}

/** The household's correction when there is one, else what the ingredients say. */
export function recipeDiet(recipe: { diet_override?: Diet | null }, ingredientNames: string[] | undefined): Diet | null {
  if (recipe.diet_override) return recipe.diet_override
  if (!ingredientNames) return null
  return checkDiet(ingredientNames).diet
}

export const DIET_LABEL: Record<Diet, string> = { vegan: 'Vegan', vegetarian: 'Vegetarian', neither: 'Has meat or fish' }
