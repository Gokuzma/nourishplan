import type { SideNeed } from '../types/database'

// A first guess at what a main needs on the side, for the household to check
// on the "Which meals need a side" screen. Nothing is saved from it unasked.

export interface SideNeedInput {
  name: string
  servings: number
  meal_types: string[] | null
  ingredients: { ingredient_name: string | null; quantity_grams: number | null }[]
}

export interface SideNeedSuggestion {
  need: SideNeed
  reason: string
}

// Dishes that are a meal by themselves, matched against the recipe's name
const MEAL_ON_ITS_OWN = /\b(soups?|stews?|chil(i|li)|chowder|bisque|salads?|sandwich(es)?|wraps?|burgers?|pizzas?|lasagnas?|lasagne|casseroles?|bowls?|burritos?|tacos?|quesadillas?|enchiladas?|fried rice|risotto|paella|jambalaya|pot pie|shepherd'?s pie|cottage pie|mac(aroni)? (and|&|n) cheese|ramen|pho|pad thai|lo mein|frittata|quiche|hash|borscht|minestrone|(with|and|over|on) (rice|noodles|potatoes|pasta|quinoa|couscous))\b/

// Ingredients that make the starchy part of a plate
const CARB = /\b(rice|pasta|spaghetti|penne|rigatoni|fusilli|macaroni|linguine|fettuccine|orzo|rotini|shells|tortellini|ravioli|orecchiette|ziti|noodles?|gnocchi|pastry|dumplings?|potato(es)?|bread|buns?|rolls?|baguette|tortillas?|pitas?|naan|couscous|quinoa|barley|polenta|bulgur|farro|udon|biscuits?)\b/
// Ingredients that make the vegetable part of a plate. "pepper" alone is the spice.
const VEGGIE = /\b(broccoli|broccolini|spinach|kale|chard|arugula|lettuce|cabbage|bok choy|cauliflower|zucchini|carrots?|peas|green beans|snap peas|edamame|asparagus|brussels sprouts|eggplant|squash|mushrooms?|cucumbers?|(bell|red|green|yellow|orange|sweet) peppers?|tomato(es)?|corn|celery|leeks?|vegetables?|veggies?|coleslaw)\b/
// Grams per serving for a part of the plate to count
const CARB_GRAMS = 40
const VEGGIE_GRAMS = 60

// Spaghetti squash, cauliflower rice and cabbage rolls are vegetables
const plain = (text: string) => text.toLowerCase().replace(/spaghetti squash/g, 'squash').replace(/cauliflower rice/g, 'cauliflower').replace(/cabbage rolls?/g, 'cabbage')

function gramsPerServing(input: SideNeedInput, pattern: RegExp): { grams: number; names: string[] } {
  let grams = 0
  const names: string[] = []
  for (const ingredient of input.ingredients) {
    const name = plain(ingredient.ingredient_name ?? '')
    // Tomato paste or sauce flavours a dish; it is not a vegetable on the plate
    if (!pattern.test(name) || /\b(paste|sauce|powder|stock|broth|flour|crumbs|seasoning|starch|vinegar|milk|wine)\b/.test(name)) continue
    grams += Number(ingredient.quantity_grams) || 0
    const word = name.match(pattern)?.[0]
    if (word && !names.includes(word)) names.push(word)
  }
  return { grams: grams / Math.max(1, input.servings || 1), names }
}

export function suggestSideNeed(input: SideNeedInput): SideNeedSuggestion {
  const types = input.meal_types ?? []
  if (types.length > 0 && !types.includes('Lunch') && !types.includes('Dinner')) {
    return { need: 'none', reason: 'a breakfast or snack' }
  }
  const dish = input.name.toLowerCase().match(MEAL_ON_ITS_OWN)?.[0]
  if (dish) return { need: 'none', reason: `${dish} is a meal on its own` }

  // The name counts too: "Sausage and Spinach Rotini" has pasta and spinach
  const name = plain(input.name)
  const carb = gramsPerServing(input, CARB)
  const veggie = gramsPerServing(input, VEGGIE)
  const carbWord = carb.grams >= CARB_GRAMS ? carb.names[0] : name.match(CARB)?.[0]
  const veggieWord = veggie.grams >= VEGGIE_GRAMS ? veggie.names[0] : name.match(VEGGIE)?.[0]
  // A keto dish is never given a carb
  const keto = /\b(keto|low[- ]carb)\b/.test(name)
  if ((carbWord || keto) && veggieWord) return { need: 'none', reason: carbWord ? `has ${carbWord} and ${veggieWord}` : `keto, has ${veggieWord}` }
  if (carbWord) return { need: 'veggie', reason: `has ${carbWord}, few vegetables` }
  if (keto) return { need: 'veggie', reason: 'keto, few vegetables' }
  if (veggieWord) return { need: 'carb', reason: `has ${veggieWord}, no rice, pasta or bread` }
  return { need: 'both', reason: 'no carb or vegetables in it' }
}
