/** A line read off a receipt. */
export interface ReceiptLine {
  name: string
  plainName: string
  /** The brand, when the receipt shows one */
  brand?: string | null
  price: number | null
  quantity: number | null
  unit: string | null
}

/** Words that say nothing about which food it is. */
const FILLER = new Set(['and', 'with', 'the', 'of', 'in', 'for', 'fresh', 'pack', 'club', 'pc', 'nn', 'ks', 'organic'])

function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1 && !FILLER.has(word) && !/^\d/.test(word))
}

/** "tomatoes" and "tomato", "breasts" and "breast" are one word here. */
export function sameWord(a: string, b: string): boolean {
  const stem = (word: string) => word.replace(/(es|s)$/, '')
  return a === b || stem(a) === stem(b)
}

/**
 * How well a receipt line stands for a list item: the share of the item's
 * words found in the line (its printed name and its plain name). A receipt
 * prints short names ("SALSA", "KS FACIAL") for long product titles
 * ("Tostitos Medium Salsa"), so a line whose plain name is wholly inside the
 * item's name is a strong match too, a little below a full one. 0 for none.
 */
export function matchScore(line: ReceiptLine, itemName: string): number {
  const itemWords = wordsOf(itemName)
  if (itemWords.length === 0) return 0
  const lineWords = wordsOf(`${line.name} ${line.plainName}`)
  const found = itemWords.filter(word => lineWords.some(lineWord => sameWord(word, lineWord))).length
  const plainWords = wordsOf(line.plainName)
  const plainInside = plainWords.length > 0 && plainWords.every(word => itemWords.some(itemWord => sameWord(word, itemWord)))
  return Math.max(found / itemWords.length, plainInside ? 0.9 : 0)
}

/** Below this share of a list item's words found, a line is not taken for it. */
const LEAST_SCORE = 0.5

/**
 * Pairs each receipt line with the list item it most likely is, each item used
 * once, the best pairs first. A line with no likely item gets null: it was not
 * on the list. These are suggestions to be confirmed, never applied as they are.
 */
export function matchReceipt(lines: ReceiptLine[], items: { id: string; food_name: string }[]): (string | null)[] {
  const pairs: { line: number; item: string; score: number }[] = []
  lines.forEach((line, lineIndex) => {
    for (const item of items) {
      const score = matchScore(line, item.food_name)
      if (score >= LEAST_SCORE) pairs.push({ line: lineIndex, item: item.id, score })
    }
  })
  pairs.sort((a, b) => b.score - a.score)
  const chosen: (string | null)[] = lines.map(() => null)
  const used = new Set<string>()
  for (const pair of pairs) {
    if (chosen[pair.line] !== null || used.has(pair.item)) continue
    chosen[pair.line] = pair.item
    used.add(pair.item)
  }
  return chosen
}
