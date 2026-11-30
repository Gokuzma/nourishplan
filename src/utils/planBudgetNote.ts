function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function formatBudget(dollars: number): string {
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`
}

// One line about the week's cost, from the generation snapshot's `budget`
// (which may be missing or an older shape).
export function planBudgetNote(budget: unknown): { text: string; over: boolean } | null {
  if (typeof budget !== 'object' || budget === null) return null
  const { weekly, estimatedToBuy, overBudget, swaps, ownItems, guessedToBuy, thriftSwaps, thriftSaved } = budget as Record<string, unknown>
  if (!isNumber(weekly) || weekly <= 0 || !isNumber(estimatedToBuy)) return null

  const estimate = `$${estimatedToBuy.toFixed(2)}`
  // Items the household added to the list itself, with the cost it gave them
  const own = isNumber(ownItems) && ownItems > 0 ? ` That includes $${ownItems.toFixed(2)} for items you added yourself.` : ''
  if (overBudget === true) {
    return {
      text: `Estimated to buy this week: ${estimate}, over your ${formatBudget(weekly)} budget.${own} No cheaper meals were left to swap in.`,
      over: true,
    }
  }

  let text = `Estimated to buy this week: ${estimate} of your ${formatBudget(weekly)} budget.${own}`
  if (isNumber(swaps) && swaps > 0) {
    text += swaps === 1
      ? ' 1 meal was swapped for a cheaper one to fit.'
      : ` ${swaps} meals were swapped for cheaper ones to fit.`
  }
  // Swaps made under the budget, to spend less than it allows
  if (isNumber(thriftSwaps) && thriftSwaps > 0 && isNumber(thriftSaved)) {
    text += ` ${thriftSwaps} meal${thriftSwaps === 1 ? ' was' : 's were'} swapped for cheaper ones, saving about $${thriftSaved.toFixed(2)}.`
  }
  // The part of the estimate that rests on a typical price, not a known one
  if (isNumber(guessedToBuy) && guessedToBuy >= 0.5) {
    text += ` About $${guessedToBuy.toFixed(2)} of it is a guess for items with no known price.`
  }
  return { text, over: false }
}

// One line about the household's own shopping list, from the generation
// snapshot: `counted` is the hand-added items the planner was told about,
// `used` is which of them the planned meals use. Null when none were counted.
export function shoppingListNote(counted: unknown, used: unknown): string | null {
  if (!Array.isArray(counted) || counted.length === 0) return null
  const items = (Array.isArray(used) ? used : []).flatMap(item => {
    const { name, meals } = (item ?? {}) as Record<string, unknown>
    return typeof name === 'string' && isNumber(meals) && meals > 0
      ? [`${name} (${meals} meal${meals === 1 ? '' : 's'})`]
      : []
  })
  if (items.length === 0) return 'Nothing from your shopping list is used by this week\'s meals.'
  return `From your shopping list, this week uses: ${items.join(', ')}.`
}
