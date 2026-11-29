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
  const { weekly, estimatedToBuy, overBudget, swaps } = budget as Record<string, unknown>
  if (!isNumber(weekly) || weekly <= 0 || !isNumber(estimatedToBuy)) return null

  const estimate = `$${estimatedToBuy.toFixed(2)}`
  if (overBudget === true) {
    return {
      text: `Estimated to buy this week: ${estimate}, over your ${formatBudget(weekly)} budget. No cheaper meals were left to swap in.`,
      over: true,
    }
  }

  let text = `Estimated to buy this week: ${estimate} of your ${formatBudget(weekly)} budget.`
  if (isNumber(swaps) && swaps > 0) {
    text += swaps === 1
      ? ' 1 meal was swapped for a cheaper one to fit.'
      : ` ${swaps} meals were swapped for cheaper ones to fit.`
  }
  return { text, over: false }
}
