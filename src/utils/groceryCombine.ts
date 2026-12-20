// Combining lines of the grocery list by hand: two lines the app did not put
// together ("Mixed Sweet Peppers" and "Red Bell Pepper") become one, with the
// amounts and costs added and the recipes of both. The household's choice is
// remembered by name (grocery_same_as), so the next list keeps them together,
// and the combined line remembers what it was made from so it can be split.

import type { GroceryItem } from '../types/database'
import { shoppingName } from '../../supabase/functions/_shared/foodNames'
import { isOffTheList } from './missingIngredients'
import type { SameAs } from './groceryGeneration'

export interface Amount {
  quantity: number | null
  unit: string | null
}

/** A line as it was before it was combined, ready to be put back on the list. */
export type SplitRow = Omit<GroceryItem, 'id' | 'created_at' | 'updated_at' | 'combined_from'>

/** What a combined line was made from (grocery_items.combined_from). */
export interface CombinedFrom {
  /** The line's own amount, cost and recipes before anything was added to it. */
  own: Pick<GroceryItem, 'quantity' | 'unit' | 'estimated_cost' | 'for_recipes' | 'is_manual' | 'is_staple_restock' | 'notes'>
  /** The lines added to it, as they were. */
  rows: SplitRow[]
}

/** A remembered pair as it is saved. */
export interface SameAsRow extends SameAs {
  id: string
}

const WEIGHT: Record<string, number> = { g: 1, kg: 1000 }
const VOLUME: Record<string, number> = { ml: 1, l: 1000 }
const COUNT_UNITS = ['', 'units', 'unit', 'each', 'ea']

const unitText = (unit: string | null) => (unit ?? '').trim().toLowerCase()
const hasAmount = (amount: Amount) => amount.quantity != null && Number(amount.quantity) > 0
const rounded = (value: number) => Math.round(value * 100) / 100

/** An amount as the list shows it: "400 g", "4 units", "no amount". */
export function amountText(amount: Amount): string {
  if (!hasAmount(amount)) return 'no amount'
  return `${Number(amount.quantity)}${amount.unit ? ` ${amount.unit}` : ''}`
}

/**
 * Two amounts added up, or null when they cannot be: grams go with kilograms
 * and millilitres with litres (1000 or more is given in kg or L), counts go
 * with counts, and any other unit only with itself ("can (796 ml)"). A weight
 * is never added to a volume or a count. A line with no amount adds nothing.
 */
export function addAmounts(a: Amount, b: Amount): Amount | null {
  if (!hasAmount(b)) return a
  if (!hasAmount(a)) return b
  const [unitA, unitB] = [unitText(a.unit), unitText(b.unit)]
  const sum = Number(a.quantity) + Number(b.quantity)
  for (const [scale, small, big] of [[WEIGHT, 'g', 'kg'], [VOLUME, 'ml', 'L']] as const) {
    if (!(unitA in scale) && !(unitB in scale)) continue
    if (!(unitA in scale) || !(unitB in scale)) return null
    const total = Number(a.quantity) * scale[unitA] + Number(b.quantity) * scale[unitB]
    return total >= 1000 ? { quantity: rounded(total / 1000), unit: big } : { quantity: rounded(total), unit: small }
  }
  if (COUNT_UNITS.includes(unitA) && COUNT_UNITS.includes(unitB)) return { quantity: rounded(sum), unit: a.unit ?? b.unit }
  return unitA === unitB ? { quantity: rounded(sum), unit: a.unit } : null
}

const isToBuy = (item: GroceryItem) => item.notes !== 'inventory-covered' && !isOffTheList(item.notes)

/**
 * Why a line cannot be added to another, in words for the page; null when it
 * can. Only lines still to buy are combined, both ticked or neither (a tick is
 * never lost or handed to something not bought), and only amounts that add up.
 */
export function whyNotCombined(target: GroceryItem, other: GroceryItem, amount: Amount = target): string | null {
  if (!isToBuy(target) || !isToBuy(other)) return 'Only things still to buy can be combined.'
  if (target.notes === 'pantry-added' || other.notes === 'pantry-added') return 'Already put away in the inventory.'
  if (target.is_checked !== other.is_checked) return other.is_checked ? 'Already ticked.' : 'Not ticked yet.'
  if (addAmounts(amount, other) === null) return `${amountText(other)} cannot be added to ${amountText(amount)}.`
  return null
}

// A line as it was before it was combined with others
function asItWas(item: GroceryItem): SplitRow {
  const row: Partial<GroceryItem> = { ...item, ...(item.combined_from?.own ?? {}) }
  delete row.id
  delete row.created_at
  delete row.updated_at
  delete row.combined_from
  return row as SplitRow
}

/** The changes to the line that stays when other lines are added to it. */
export type CombinedPatch = Pick<GroceryItem, 'quantity' | 'unit' | 'estimated_cost' | 'for_recipes' | 'is_manual' | 'is_staple_restock' | 'notes'> & { combined_from: CombinedFrom }

/**
 * Adds lines to another: `target` keeps its name and gets the amounts and
 * costs added up and the recipes of all of them. A line added by hand stays
 * one (Regenerate keeps it), so the result is hand-added when any of them was.
 * Gives the reason instead when one of the lines cannot be added.
 */
export function combineItems(target: GroceryItem, others: GroceryItem[]): { patch: CombinedPatch } | { problem: string } {
  let amount: Amount = { quantity: target.quantity, unit: target.unit }
  for (const other of others) {
    const problem = whyNotCombined(target, other, amount)
    if (problem) return { problem: `${other.food_name}: ${problem}` }
    amount = addAmounts(amount, other)!
  }
  const all = [target, ...others]
  const costs = all.map(item => item.estimated_cost).filter((cost): cost is number => cost != null)
  const recipes = [...new Set(all.flatMap(item => item.for_recipes ?? []))]
  const byHand = all.find(item => item.is_manual)
  return {
    patch: {
      quantity: amount.quantity,
      unit: amount.unit,
      estimated_cost: costs.length > 0 ? rounded(costs.reduce((sum, cost) => sum + Number(cost), 0)) : null,
      for_recipes: recipes.length > 0 ? recipes : null,
      is_manual: !!byHand,
      is_staple_restock: all.some(item => item.is_staple_restock),
      // The store and "added by you" of a hand-added line stay with it
      notes: target.is_manual ? target.notes : byHand?.notes ?? target.notes,
      combined_from: {
        own: target.combined_from?.own ?? {
          quantity: target.quantity,
          unit: target.unit,
          estimated_cost: target.estimated_cost,
          for_recipes: target.for_recipes ?? null,
          is_manual: target.is_manual,
          is_staple_restock: target.is_staple_restock,
          notes: target.notes,
        },
        rows: [
          ...(target.combined_from?.rows ?? []),
          ...others.flatMap(other => [asItWas(other), ...(other.combined_from?.rows ?? [])]),
        ],
      },
    },
  }
}

/**
 * Splits a combined line: the line goes back to its own amount, cost and
 * recipes, and the lines that were added to it come back as they were. Null
 * for a line that was not combined on this list.
 */
export function splitItem(item: GroceryItem): { patch: CombinedFrom['own'] & { combined_from: null }; rows: SplitRow[] } | null {
  if (!item.combined_from) return null
  return { patch: { ...item.combined_from.own, combined_from: null }, rows: item.combined_from.rows }
}

/** A name as the list's lines know it (see listLines): what is bought, or the name as written. */
export const lineNameOf = (name: string) => shoppingName(name) || name.trim().toLowerCase()

/**
 * What to remember when lines are added to `targetName`: each added name is
 * bought as the target from now on. A pair that sent the target elsewhere is
 * dropped (the line carries the target's name now), and names that were bought
 * as one of the added lines follow it to the target. A name that is already
 * the same thing to buy as the target needs no pair.
 */
export function pairsAfterCombine(
  existing: SameAsRow[],
  addedNames: string[],
  targetName: string,
): { add: SameAs[]; repoint: { id: string; same_as: string }[]; remove: string[] } {
  const target = lineNameOf(targetName)
  const remove = existing.filter(pair => lineNameOf(pair.name) === target).map(pair => pair.id)
  const kept = existing.filter(pair => !remove.includes(pair.id))
  const add: SameAs[] = []
  const repoint = new Map<string, string>()
  const added = new Set(addedNames.map(lineNameOf).filter(name => name !== target))
  for (const name of addedNames) {
    const key = lineNameOf(name)
    if (!added.has(key)) continue
    added.delete(key)
    const own = kept.find(pair => lineNameOf(pair.name) === key)
    if (own) repoint.set(own.id, targetName.trim())
    else add.push({ name: name.trim(), same_as: targetName.trim() })
    for (const follower of kept) {
      if (lineNameOf(follower.same_as) === key) repoint.set(follower.id, targetName.trim())
    }
  }
  return {
    add,
    repoint: [...repoint].map(([id, same_as]) => ({ id, same_as })).filter(change => kept.find(pair => pair.id === change.id)?.same_as !== change.same_as),
    remove,
  }
}

/** The remembered pairs that put other names on this line. */
export function pairsOnLine(pairs: SameAsRow[], lineFoodName: string): SameAsRow[] {
  const line = lineNameOf(lineFoodName)
  return pairs.filter(pair => lineNameOf(pair.same_as) === line)
}

/**
 * The other names on a combined line, for showing under it: the lines added
 * to it on this list and the names remembered as bought with it.
 */
export function namesOnLine(item: GroceryItem, pairs: SameAsRow[]): string[] {
  const names = [...(item.combined_from?.rows ?? []).map(row => row.food_name), ...pairsOnLine(pairs, item.food_name).map(pair => pair.name)]
  const seen = new Set([item.food_name.trim().toLowerCase()])
  return names.filter(name => {
    const key = name.trim().toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
