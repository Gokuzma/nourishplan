import type { CustomFood } from '../types/database'
import { bestSearchRank } from '../utils/search'
import { oneEditApart, searchText } from '../../supabase/functions/_shared/fuzzy'

// The household's saved foods are three kinds: its own, the ingredients the
// app saved when recipes came in, and what is on a chain's menu. Its own come
// first, ingredients after them, and a menu stays out of the way until the
// chain is named ("tims bagel", "starbucks latte").

/** What people call a chain, beside its name. */
const NICKNAMES: Record<string, string[]> = {
  'tim hortons': ['tims', 'timmies', 'timmys', 'timmy'],
  starbucks: ['starbs', 'sbux'],
  mcdonalds: ['mcds', 'mcdicks'],
}

// Words in a chain's name that are also a food or say little: alone they do not name the chain
const PLAIN_WORDS = new Set(['burger', 'king', 'pizza', 'sub', 'chicken', 'coffee', 'country', 'kitchen', 'house', 'the', 'and', 'bar', 'grill'])

const plain = (text: string) => searchText(text.replace(/['’]/g, ''))

/**
 * What is left of a search once the chain is taken out of it: "bagel" of "tims
 * bagel", "" of "starbucks", null when the search does not name the chain.
 */
export function withoutChain(brand: string, query: string): string | null {
  const name = plain(brand)
  const words = plain(query).split(' ').filter(Boolean)
  const nameWords = name.split(' ')
  const nicknames = NICKNAMES[name] ?? []
  const squashed = name.replace(/ /g, '')
  const isChain = (word: string) =>
    nicknames.includes(word)
    || nameWords.some(part => part === word || part === `${word}s` || word === `${part}s`)
    || (word.length >= 4 && (squashed.startsWith(word) || nameWords.some(part => part.startsWith(word) || (part.length >= 6 && oneEditApart(part, word)))))
  if (!words.some(word => isChain(word) && !PLAIN_WORDS.has(word))) return null
  return words.filter(word => !isChain(word)).join(' ')
}

/** Everything but the chains' menus, for the lists that are about cooking and shopping: the household's own first. */
export function homeFoods(foods: CustomFood[]): CustomFood[] {
  return [...foods.filter(food => food.kind !== 'menu' && food.kind !== 'ingredient'), ...foods.filter(food => food.kind === 'ingredient')]
}

export interface FoundFoods {
  yours: CustomFood[]
  /** On the menu of a chain the search names. */
  menu: CustomFood[]
  ingredients: CustomFood[]
}

/** The saved foods a search finds, each kind apart, the closest matches first. With nothing typed: all but the menus. */
export function findSavedFoods(foods: CustomFood[], query: string): FoundFoods {
  const found: { food: CustomFood; rank: number }[] = []
  for (const food of foods) {
    const asked = food.brand ? withoutChain(food.brand, query) : null
    if (food.kind === 'menu' && asked === null) continue
    const ranks = [
      food.kind === 'menu' ? null : bestSearchRank([food.name, food.brand], query),
      asked === null ? null : bestSearchRank([food.name], asked),
    ].filter((rank): rank is number => rank !== null)
    if (ranks.length > 0) found.push({ food, rank: Math.min(...ranks) })
  }
  found.sort((a, b) => a.rank - b.rank || a.food.name.localeCompare(b.food.name))
  const of = (matches: (food: CustomFood) => boolean) => found.filter(entry => matches(entry.food)).map(entry => entry.food)
  return {
    yours: of(food => food.kind !== 'menu' && food.kind !== 'ingredient'),
    menu: of(food => food.kind === 'menu'),
    ingredients: of(food => food.kind === 'ingredient'),
  }
}

/** The chains whose menus are saved, by name. */
export function savedChains(foods: CustomFood[]): string[] {
  return [...new Set(foods.filter(food => food.kind === 'menu' && food.brand).map(food => food.brand!))].sort()
}
