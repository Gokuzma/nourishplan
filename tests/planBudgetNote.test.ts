import { describe, it, expect } from 'vitest'
import { planBudgetNote, shoppingListNote } from '../src/utils/planBudgetNote'

describe('planBudgetNote', () => {
  it('reports the estimate against the budget', () => {
    expect(planBudgetNote({ weekly: 220, estimatedToBuy: 20.41, overBudget: false })).toEqual({
      text: 'Estimated to buy this week: $20.41 of your $220 budget.',
      over: false,
    })
  })

  it('says so when the week is still over budget', () => {
    expect(planBudgetNote({ weekly: 12, estimatedToBuy: 23.28, overBudget: true, swaps: 4 })).toEqual({
      text: 'Estimated to buy this week: $23.28, over your $12 budget. No cheaper meals were left to swap in.',
      over: true,
    })
  })

  it('mentions swaps when the week fits', () => {
    expect(planBudgetNote({ weekly: 50, estimatedToBuy: 48, overBudget: false, swaps: 3 })?.text)
      .toBe('Estimated to buy this week: $48.00 of your $50 budget. 3 meals were swapped for cheaper ones to fit.')
  })

  it('uses the singular for one swap', () => {
    expect(planBudgetNote({ weekly: 50, estimatedToBuy: 48, overBudget: false, swaps: 1 })?.text)
      .toBe('Estimated to buy this week: $48.00 of your $50 budget. 1 meal was swapped for a cheaper one to fit.')
  })

  it('keeps cents on a budget that has them', () => {
    expect(planBudgetNote({ weekly: 99.5, estimatedToBuy: 80, overBudget: false })?.text)
      .toBe('Estimated to buy this week: $80.00 of your $99.50 budget.')
  })

  it('works with an older snapshot that has no swaps', () => {
    expect(planBudgetNote({ weekly: 100, estimatedToBuy: 90 })?.over).toBe(false)
  })

  it('returns null for missing or junk input', () => {
    expect(planBudgetNote(undefined)).toBeNull()
    expect(planBudgetNote(null)).toBeNull()
    expect(planBudgetNote('budget')).toBeNull()
    expect(planBudgetNote({})).toBeNull()
    expect(planBudgetNote({ weekly: null, estimatedToBuy: 10 })).toBeNull()
    expect(planBudgetNote({ weekly: 0, estimatedToBuy: 10 })).toBeNull()
    expect(planBudgetNote({ weekly: '100', estimatedToBuy: 10 })).toBeNull()
    expect(planBudgetNote({ weekly: 100 })).toBeNull()
    expect(planBudgetNote({ weekly: 100, estimatedToBuy: '10' })).toBeNull()
  })
})

describe('planBudgetNote with items the household added itself', () => {
  it('says how much of the estimate is their own items', () => {
    expect(planBudgetNote({ weekly: 220, estimatedToBuy: 28.5, ownItems: 9.5, overBudget: false, swaps: 0 })?.text)
      .toBe('Estimated to buy this week: $28.50 of your $220 budget. That includes $9.50 for items you added yourself.')
  })

  it('says nothing about them when there are none', () => {
    expect(planBudgetNote({ weekly: 220, estimatedToBuy: 19, ownItems: 0, overBudget: false, swaps: 0 })?.text)
      .toBe('Estimated to buy this week: $19.00 of your $220 budget.')
  })
})

describe('planBudgetNote: thrift and guessed prices', () => {
  it('says what was saved by swapping under the budget and how much of the estimate is a guess', () => {
    expect(planBudgetNote({ weekly: 150, estimatedToBuy: 96.4, overBudget: false, swaps: 0, thriftSwaps: 2, thriftSaved: 11.25, guessedToBuy: 18.9 })?.text)
      .toBe('Estimated to buy this week: $96.40 of your $150 budget. 2 meals were swapped for cheaper ones, saving about $11.25. About $18.90 of it is a guess for items with no known price.')
  })

  it('leaves both out when there is nothing to say', () => {
    expect(planBudgetNote({ weekly: 150, estimatedToBuy: 96.4, overBudget: false, swaps: 0, thriftSwaps: 0, thriftSaved: 0, guessedToBuy: 0.2 })?.text)
      .toBe('Estimated to buy this week: $96.40 of your $150 budget.')
  })
})

describe('shoppingListNote', () => {
  it('names the listed items the week uses and how many meals use each', () => {
    expect(shoppingListNote(['eggs', 'spinach', 'toilet paper'], [{ name: 'eggs', meals: 3 }, { name: 'spinach', meals: 1 }]))
      .toBe('From your shopping list, this week uses: eggs (3 meals), spinach (1 meal).')
  })

  it('says so when the planner counted the list and no meal uses it', () => {
    expect(shoppingListNote(['toilet paper'], [])).toBe("Nothing from your shopping list is used by this week's meals.")
    expect(shoppingListNote(['eggs'], undefined)).toBe("Nothing from your shopping list is used by this week's meals.")
  })

  it('says nothing when the list was not counted', () => {
    expect(shoppingListNote(undefined, undefined)).toBeNull()
    expect(shoppingListNote([], [{ name: 'eggs', meals: 2 }])).toBeNull()
  })
})
