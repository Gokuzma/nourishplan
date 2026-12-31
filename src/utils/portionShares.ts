// Each person's portion, said the way that suits the recipe: pieces ("2 balls"), what goes
// on the plate counted ("about 1½ eggs"), or a share of what is made ("a third").

import { piecesPerServing, servingPiece } from '../../supabase/functions/_shared/recipeServings'
import { roundsWhole, isSizeUnit, isWholeCount, scaledIngredient } from './cookScale'
import type { MealGuests } from './guests'

const FRACTIONS: [number, string][] = [
  [1, 'all of it'],
  [3 / 4, 'three quarters'],
  [2 / 3, 'two thirds'],
  [1 / 2, 'half'],
  [1 / 3, 'a third'],
  [1 / 4, 'a quarter'],
  [1 / 5, 'a fifth'],
  [1 / 6, 'a sixth'],
]

const VULGAR: [number, string][] = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]

/**
 * Servings in family servings, where 1 is a parent's portion: "1", "½", "1½", "⅔".
 * `familyServing` is one recipe serving in family servings' terms (the full portion, in
 * recipe servings); without one, the servings as they are ("1½", "0.8").
 */
export function familyServings(servings: number, familyServing: number | null | undefined): string {
  const value = familyServing && familyServing > 0 ? servings / familyServing : servings
  const whole = Math.floor(value + 0.04)
  const rest = value - whole
  if (rest < 0.04) return String(whole)
  const near = VULGAR.find(([fraction]) => Math.abs(fraction - rest) < 0.04)
  if (near) return `${whole || ''}${near[1]}`
  return String(Math.round(value * 10) / 10)
}

/** "1 serving", "½ serving", "2½ servings" */
export function familyServingsText(servings: number, familyServing: number | null | undefined): string {
  const said = familyServings(servings, familyServing)
  const value = familyServing && familyServing > 0 ? servings / familyServing : servings
  return `${said} serving${value > 1.04 ? 's' : ''}`
}

const MARKS: [number, string][] = [[1, 'all'], [1 / 2, '½'], [1 / 3, '⅓'], [2 / 3, '⅔'], [1 / 4, '¼'], [3 / 4, '¾'], [1 / 5, '⅕'], [2 / 5, '⅖'], [3 / 5, '⅗'], [4 / 5, '⅘'], [1 / 6, '⅙'], [5 / 6, '⅚']]

/** A share of what is made as a mark: 0.4 → "⅖", 0.2 → "⅕"; "40%" when none is near. */
export function shareMark(fraction: number): string {
  const near = MARKS.find(([value]) => Math.abs(value - fraction) < 0.02)
  return near ? near[1] : `${Math.round(fraction * 100)}%`
}

/** "a third", "about a quarter", or "40%" when no plain fraction is near. */
export function shareWords(fraction: number): string {
  if (!(fraction > 0)) return 'none'
  let best = FRACTIONS[0]
  for (const candidate of FRACTIONS) {
    if (Math.abs(candidate[0] - fraction) < Math.abs(best[0] - fraction)) best = candidate
  }
  const off = Math.abs(best[0] - fraction)
  if (off <= 0.015) return best[1]
  if (off <= 0.04) return `about ${best[1]}`
  return `${Math.round(fraction * 100)}%`
}

/** The shares offered to pick from: plain fractions up to the most one person can have. */
export function shareChoices(most: number): { fraction: number; words: string }[] {
  return FRACTIONS.filter(([fraction]) => fraction <= most + 0.001).map(([fraction, words]) => ({ fraction, words })).reverse()
}

interface Piece {
  ingredient_name?: string | null
  display_amount?: number | null
  display_unit?: string | null
}

// Things put on the plate whole, whatever the recipe is called
const SERVED_WHOLE = /tortilla|wrap|\bbuns?\b|\brolls?\b|bagel|pita|naan|patt(y|ies)|sausage|fillet|breast|thigh|drumstick|\bchops?\b|meatball|tender|nugget|taco shell|hot dog|burger|wings?\b|skewer|kebab|\bcobs?\b|pancake|waffle|dumpling|perog|crumpet|english muffin/i
// Units that are how an ingredient is bought or measured, not how it is served
const NOT_ON_THE_PLATE = new Set(['clove', 'cloves', 'can', 'cans', 'tin', 'tins', 'jar', 'jars', 'packet', 'packets', 'package', 'packages', 'head', 'heads', 'bunch', 'bunches', 'stick', 'sticks', 'sheet', 'sheets'])

const singular = (word: string) => word.replace(/ies$/, 'y').replace(/(?<!s)s$/, '')

/** True for a counted ingredient a person gets some number of: eggs in scrambled eggs, toast's bread, tortillas. */
export function isPlatePiece(ingredient: Piece, recipeName: string): boolean {
  if (!roundsWhole({ display_amount: ingredient.display_amount, display_unit: ingredient.display_unit ?? null })) return false
  const unit = (ingredient.display_unit ?? '').trim().toLowerCase()
  if (NOT_ON_THE_PLATE.has(unit)) return false
  const name = (ingredient.ingredient_name ?? '').toLowerCase()
  const dish = recipeName.toLowerCase()
  if (SERVED_WHOLE.test(name) || SERVED_WHOLE.test(unit)) return true
  // Bread by the slice, in a dish of toast
  if (/bread|sourdough|loaf/.test(name) && /toast/.test(dish)) return true
  return isTheDish(ingredient, recipeName)
}

/**
 * True when the ingredient is what the dish is: the eggs of "Scrambled Eggs with Toast". Only the
 * last word of each part of the name before "with" counts, so the bacon of "Apple Bacon BBQ
 * Pulled Pork" is not.
 */
function isTheDish(ingredient: Piece, recipeName: string): boolean {
  const name = (ingredient.ingredient_name ?? '').toLowerCase()
  const heads = recipeName.toLowerCase().split(/\s+with\s+/)[0].split(/\s+and\s+|&|,/).map(part => part.trim().split(/[^a-z]+/).filter(Boolean).pop() ?? '')
  return name.split(/[^a-z]+/).some(word => word.length >= 3 && heads.some(head => singular(head) === singular(word)))
}

export { piecesPerServing, servingPiece }

/** "2 balls", "1 muffin", "½ sandwich": servings of a recipe made as pieces, to the half. `perServing` is the pieces in one serving (2 balls), when the recipe is sized by the meal. */
export function pieceCount(servings: number, piece: { one: string; many: string }, perServing = 1): string {
  const count = Math.round(servings * perServing * 2) / 2
  if (count <= 0) return 'none'
  return `${halves(count)} ${count > 1 ? piece.many : piece.one}`
}

/**
 * A person's portion, said one way, mostly as a share of what is made ("a third"). In pieces when
 * the recipe is made as pieces ("2 balls"), and in what goes on the plate counted only when the
 * dish is that thing ("about 1½ eggs and 1 slice of bread" for scrambled eggs on toast): not the
 * tortillas of fajitas or the thighs of a rice bowl. Asked for on 2026-12-11.
 */
export function portionWords(servings: number, madeServings: number, recipeName: string, platePieces: { ingredient: Piece; made: number }[], table?: Table, perServing = 1): string {
  const piece = servingPiece(recipeName)
  if (piece) return pieceCount(servings, piece, perServing)
  const fraction = madeServings > 0 ? servings / madeServings : 0
  // Shares of what is made; when less is made than they would eat between them, everyone's is smaller
  const whole = Math.max(madeServings, (table?.eaters ?? []).reduce((sum, eater) => sum + eater.servings, 0) / 1.02)
  const shared = table && madeServings > 0 ? { eaters: table.eaters.map(eater => ({ ...eater, servings: eater.servings / whole })), me: table.me } : undefined
  const counted = platePieces.some(({ ingredient }) => isTheDish(ingredient, recipeName)) ? piecesWords(shared ? servings / whole : fraction, platePieces, shared) : ''
  return counted || shareWords(fraction)
}

/** Someone eating from the cook, or a meal's guests as one entry, with their servings. */
export interface Eater {
  servings: number
  guests?: MealGuests
}

/** Everyone the cook feeds, and which of them this person is. */
export interface Table {
  eaters: Eater[]
  me: number
}

/** One person's whole pieces: to the nearest, a half going up, and never none. */
const wholeFor = (exact: number) => (exact > 0 ? Math.max(1, Math.floor(exact + 0.54)) : 0)

/** An entry as its people, each with their own servings: two adults and a child who are guests eat 1, 1 and ½. */
function mouths(eater: Eater): number[] {
  const adults = eater.guests?.adults ?? 0
  const children = eater.guests?.children ?? 0
  const weight = adults + children / 2
  if (!(weight > 0)) return [eater.servings]
  const full = eater.servings / weight
  return [...Array.from({ length: adults }, () => full), ...Array.from({ length: children }, () => full / 2)]
}

/** Things nobody gets a part of, however few the recipe has: each person has at least one. */
const oneEach = (ingredient: Piece) => /\beggs?\b/i.test(`${ingredient.ingredient_name ?? ''} ${ingredient.display_unit ?? ''}`) || /^slices?$/i.test((ingredient.display_unit ?? '').trim())

/**
 * True when a counted thing is handed out whole. A cauliflower or two chicken breasts between
 * four are cut up and shared, so they stay a share of what is made.
 */
function handedOutWhole(ingredient: Piece, perServing: number, eaters: Eater[]): boolean {
  return oneEach(ingredient) || Math.max(0, ...eaters.flatMap(mouths)) * perServing >= 0.75
}

/**
 * How many whole ones each entry gets, from their own servings alone: the same portion is always
 * the same number, and a smaller one never more. The cook then makes what they add up to
 * (`cookedIngredient`), instead of an odd one going to somebody. Asked for on 2026-12-31.
 */
export function wholeCounts(eaters: Eater[], perServing: number): number[] {
  return eaters.map(eater => mouths(eater).reduce((sum, servings) => sum + wholeFor(servings * perServing), 0))
}

/** A dish handed out by the piece, and everyone it is made for. */
export interface DishTable {
  recipeName: string
  eaters: Eater[]
  /** Servings the whole cook makes. */
  made: number
}

/** The table for a dish that is counted out (scrambled eggs, toast and bacon); null for any other. */
export function dishTable(recipeName: string | null | undefined, ingredients: Piece[], eaters: Eater[] | null | undefined, made: number): DishTable | null {
  if (!recipeName || !eaters || eaters.length === 0 || !(made > 0) || servingPiece(recipeName)) return null
  if (!ingredients.some(ingredient => isPlatePiece(ingredient, recipeName) && isTheDish(ingredient, recipeName))) return null
  const eaten = eaters.reduce((sum, eater) => sum + eater.servings, 0)
  // Less made than they would eat between them: everyone's is smaller
  const less = Math.min(1, (made * 1.02) / eaten)
  return { recipeName, eaters: eaters.map(eater => ({ ...eater, servings: eater.servings * less })), made }
}

/**
 * An ingredient as cooked `scale` times, as `scaledIngredient` gives it, but what a dish hands
 * out whole is as many as its people get, and the spare portions' own: 2, 2 and 1 eggs are 5,
 * where the recipe scaled is 3¾. One changed by hand this week (no food id) keeps its amount.
 */
export function cookedIngredient<T extends Parameters<typeof scaledIngredient>[0] & { ingredient_id?: string | null }>(ingredient: T, scale: number, breadSlices?: number | null, table?: DishTable | null): T {
  const plain = scaledIngredient(ingredient, scale, breadSlices)
  if (!table || ingredient.ingredient_id === null || !isPlatePiece(ingredient, table.recipeName)) return plain
  if (breadSlices != null && /bread|sourdough|loaf/i.test(ingredient.ingredient_name ?? '')) return plain
  const perServing = (ingredient.display_amount! * scale) / table.made
  if (!handedOutWhole(ingredient, perServing, table.eaters)) return plain
  const spare = table.made - table.eaters.reduce((sum, eater) => sum + eater.servings, 0)
  const count = wholeCounts(table.eaters, perServing).reduce((sum, each) => sum + each, 0) + (spare > table.made * 0.05 ? Math.round(spare * perServing) : 0)
  return { ...ingredient, display_amount: count, quantity_grams: (ingredient.quantity_grams / ingredient.display_amount!) * count }
}

/** 1.5 → "1½", 0.5 → "½" */
function halves(count: number): string {
  const whole = Math.floor(count)
  const half = count - whole >= 0.5
  if (whole === 0) return half ? '½' : '0'
  return `${whole}${half ? '½' : ''}`
}

/** "2 eggs", "1 slice of bread", "1½ tortillas" */
function pieceText(count: number, ingredient: Piece): string {
  const full = (ingredient.ingredient_name ?? '').trim().toLowerCase()
  const unit = (ingredient.display_unit ?? '').trim().toLowerCase()
  // A package's name ("Gray Ridge Egg Farms Large Eggs", "Sourdough Sliced Miche") is just eggs or bread on the plate
  const name = /\beggs?$/.test(full) ? 'eggs' : /^slices?$/.test(unit) && /bread|sourdough|loaf/.test(full) ? 'bread' : full
  const many = count > 1
  if (!unit || isSizeUnit(unit) || isWholeCount({ display_amount: ingredient.display_amount, display_unit: ingredient.display_unit ?? null }) || name.includes(singular(unit))) {
    const word = many ? (name.endsWith('s') ? name : `${name}s`) : singular(name)
    return `${halves(count)} ${word}`
  }
  const unitWord = many ? `${singular(unit)}s` : singular(unit)
  return `${halves(count)} ${unitWord} of ${name}`
}

/**
 * What a share of the whole cook comes to in its plate pieces: "2 eggs and 1 slice of bread".
 * `made` is what the recipe comes to for the whole cook before anything is rounded. Empty when
 * the dish has none, or when they are cut up and shared.
 */
export function piecesWords(fraction: number, pieces: { ingredient: Piece; made: number }[], table?: Table): string {
  const eaters = table?.eaters ?? [{ servings: fraction }]
  const parts = pieces.flatMap(({ ingredient, made }) => {
    if (!handedOutWhole(ingredient, made, eaters)) return []
    const [count] = wholeCounts([{ ...table?.eaters[table.me], servings: fraction }], made)
    return count >= 1 ? [pieceText(count, ingredient)] : []
  })
  if (parts.length === 0) return ''
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * One person's share changed: everyone else who can be changed makes up the rest, keeping their
 * sizes to one another. `room` is what all of them may have together (what is made, less any
 * portions that cannot be changed). Servings to keep for each, by id.
 */
export function rebalanceShares(people: { id: string; servings: number }[], id: string, servings: number, room: number): Map<string, number> {
  const target = Math.min(Math.max(0, servings), room)
  const others = people.filter(person => person.id !== id)
  const othersNow = others.reduce((sum, person) => sum + person.servings, 0)
  const left = Math.max(0, room - target)
  const result = new Map<string, number>([[id, Math.round(target * 100) / 100]])
  for (const person of others) {
    const next = othersNow > 0 ? person.servings * (left / othersNow) : left / others.length
    result.set(person.id, Math.round(next * 100) / 100)
  }
  return result
}

/** Everyone who can be changed gets the same: the room shared evenly. */
export function evenShares(people: { id: string }[], room: number): Map<string, number> {
  const each = people.length > 0 ? Math.round((room / people.length) * 100) / 100 : 0
  return new Map(people.map(person => [person.id, each]))
}
