// Each person's portion as their share of what is made ("a third"), and what that
// share comes to in things counted one at a time ("about 1½ eggs").

import { roundsWhole, isWholeCount } from './cookScale'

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
  // Named in the dish itself: the eggs of "Scrambled Eggs"
  return name.split(/[^a-z]+/).some(word => word.length >= 3 && dish.split(/[^a-z]+/).some(dishWord => singular(dishWord) === singular(word)))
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
  const name = (ingredient.ingredient_name ?? '').trim().toLowerCase()
  const unit = (ingredient.display_unit ?? '').trim().toLowerCase()
  const many = count > 1
  if (!unit || isWholeCount({ display_amount: ingredient.display_amount, display_unit: ingredient.display_unit ?? null }) || name.includes(singular(unit))) {
    const word = many ? (name.endsWith('s') ? name : `${name}s`) : singular(name)
    return `${halves(count)} ${word}`
  }
  const unitWord = many ? `${singular(unit)}s` : singular(unit)
  return `${halves(count)} ${unitWord} of ${name}`
}

/**
 * What a share of the whole cook comes to in its plate pieces: "about 1½ eggs and 1 slice of
 * bread". `pieces` are the counts made for the whole cook. Empty when the dish has none.
 */
export function piecesWords(fraction: number, pieces: { ingredient: Piece; made: number }[]): string {
  const parts = pieces.flatMap(({ ingredient, made }) => {
    const count = Math.round(fraction * made * 2) / 2
    return count >= 0.5 ? [pieceText(count, ingredient)] : []
  })
  if (parts.length === 0) return ''
  const listed = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `about ${listed}`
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
