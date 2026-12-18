// Each person's portion, said the way that suits the recipe: pieces ("2 balls"), what goes
// on the plate counted ("about 1½ eggs"), or a share of what is made ("a third").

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

// Recipes whose servings are pieces: 16 servings of protein balls are 16 balls
const MADE_AS_PIECES = /\b(balls?|bites?|muffins?|cupcakes?|cookies?|bars?|scones?|biscuits?|doughnuts?|donuts?|buns?|rolls?|turnovers?|pastry|pastries|burritos?|naans?|truffles?|brownies?|claws?|crackers?|sandwich|sandwiches|wraps?)\b/gi

/** What one serving of a recipe is, when it is made as pieces ("ball", "muffin"); null when a serving is a portion of a dish. */
export function servingPiece(recipeName: string): { one: string; many: string } | null {
  const head = recipeName.split(/\s+with\s+/i)[0]
  const found = head.match(MADE_AS_PIECES)
  if (!found) return null
  const word = found[found.length - 1].toLowerCase()
  const one = /pastries$/.test(word) ? 'pastry' : /ches$/.test(word) ? word.slice(0, -2) : /s$/.test(word) ? word.slice(0, -1) : word
  const many = one === 'pastry' ? 'pastries' : one === 'naan' ? 'naan' : /ch$/.test(one) ? `${one}es` : `${one}s`
  return { one, many }
}

/** "2 balls", "1 muffin", "½ sandwich": servings of a recipe made as pieces, to the half. */
export function pieceCount(servings: number, piece: { one: string; many: string }): string {
  const count = Math.round(servings * 2) / 2
  if (count <= 0) return 'none'
  return `${halves(count)} ${count > 1 ? piece.many : piece.one}`
}

/**
 * A person's portion, said one way, mostly as a share of what is made ("a third"). In pieces when
 * the recipe is made as pieces ("2 balls"), and in what goes on the plate counted only when the
 * dish is that thing ("about 1½ eggs and 1 slice of bread" for scrambled eggs on toast): not the
 * tortillas of fajitas or the thighs of a rice bowl. Asked for on 2026-12-11.
 */
export function portionWords(servings: number, madeServings: number, recipeName: string, platePieces: { ingredient: Piece; made: number }[], table?: Table): string {
  const piece = servingPiece(recipeName)
  if (piece) return pieceCount(servings, piece)
  const fraction = madeServings > 0 ? servings / madeServings : 0
  const shared = table && madeServings > 0 ? { shares: table.everyone.map(each => each / madeServings), me: table.me } : undefined
  const counted = platePieces.some(({ ingredient }) => isTheDish(ingredient, recipeName)) ? piecesWords(fraction, platePieces, shared) : ''
  return counted || shareWords(fraction)
}

/** Everyone's servings at the meal, and which of them this person is: so whole things are shared out whole. */
export interface Table {
  everyone: number[]
  me: number
}

/**
 * Whole things shared out by share: 9 eggs for shares of 0.4, 0.4 and 0.2 are 4, 3 and 2, never
 * 3.6. What the shares leave (leftovers) is kept back. Everyone eating gets at least one, even
 * when that takes one more than is made. Largest remainders get the odd ones.
 */
export function wholeCounts(shares: number[], made: number): number[] {
  const total = Math.min(Math.round(made), Math.round(shares.reduce((sum, share) => sum + share, 0) * made))
  const exact = shares.map(share => share * made)
  const counts = exact.map(value => Math.floor(value))
  let left = total - counts.reduce((sum, count) => sum + count, 0)
  // Nobody eating goes without one (an egg for Alex), even past what is made
  for (let index = 0; index < counts.length; index++) {
    if (counts[index] === 0 && shares[index] > 0) { counts[index] = 1; left = Math.max(0, left - 1) }
  }
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest)
  for (let step = 0; left > 0 && step < order.length; step++, left--) counts[order[step].index]++
  return counts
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
export function piecesWords(fraction: number, pieces: { ingredient: Piece; made: number }[], shared?: { shares: number[]; me: number }): string {
  // Eggs and slices are never split: whole ones, shared out so they add up to what is made
  const parts = pieces.flatMap(({ ingredient, made }) => {
    const count = shared ? wholeCounts(shared.shares, made)[shared.me] ?? 0 : Math.max(fraction > 0 ? 1 : 0, Math.round(fraction * made))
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
