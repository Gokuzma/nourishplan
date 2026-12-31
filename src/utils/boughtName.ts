import { sameWord, type ReceiptLine } from './receiptMatch'

// The List often names a food the way a recipe does ("flank steak", "yogurt").
// What goes into the inventory is the product that was bought.

function wordsOf(text: string): string[] {
  return text.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9%]+/).filter(word => word.length > 1 || /\d/.test(word))
}

/** Whether every word of `other` is in `name`: "English Cucumber" says all of "cucumber". */
export function saysAllOf(name: string, other: string): boolean {
  const words = wordsOf(name)
  return wordsOf(other).every(word => words.some(own => sameWord(own, word)))
}

/** A known product, by its name and brand. */
export interface KnownProduct {
  name: string
  brand: string | null
}

/**
 * Whether a name is a general one rather than a product's: one or two words,
 * and not a product the household has had with its brand.
 */
export function isGeneralName(name: string, brand: string | null | undefined, products: KnownProduct[]): boolean {
  if (brand) return false
  const key = name.trim().toLowerCase()
  if (products.some(product => product.brand && product.name.trim().toLowerCase() === key)) return false
  return wordsOf(name).length <= 2
}

/** The products had before that a general name may stand for, in the order given: "Grape tomatoes" was "Farmer's Market Grape Tomatoes". */
export function productsFor(name: string, products: KnownProduct[], most = 3): string[] {
  if (wordsOf(name).length === 0) return []
  const found = new Map<string, string>()
  for (const product of products) {
    const key = product.name.trim().toLowerCase()
    if (found.has(key) || saysAllOf(name, product.name) || !saysAllOf(product.name, name)) continue
    found.set(key, product.name)
  }
  return [...found.values()].slice(0, most)
}

/**
 * What a receipt line says was bought, for an item the list calls `listName`
 * (empty for one that was not on the list). An order's full title is the
 * product's name, with its brand in front when that is printed apart. A till's
 * short codes ("INS RND STK") are put in plain words, and then only name an
 * item the list has a general name for. A line that says no more than the list
 * leaves the list's name as it is.
 */
export function nameFromLine(line: ReceiptLine, listName: string, listIsGeneral: boolean): string {
  const isTitle = /[a-z]/.test(line.name)
  const plain = line.plainName.trim()
  if (!isTitle && listName && !listIsGeneral) return listName
  const said = isTitle || !plain ? line.name.trim() : plain.charAt(0).toUpperCase() + plain.slice(1)
  if (listName && saysAllOf(listName, said) && (!line.brand || saysAllOf(listName, line.brand))) return listName
  return line.brand && !saysAllOf(said, line.brand) ? `${line.brand} ${said}` : said
}
