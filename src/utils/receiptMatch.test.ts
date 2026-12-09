import { describe, it, expect } from 'vitest'
import { matchReceipt, matchScore, type ReceiptLine } from './receiptMatch'

const line = (name: string, plainName: string): ReceiptLine => ({ name, plainName, price: 5, quantity: null, unit: null })

describe('matchReceipt', () => {
  const items = [
    { id: 'tomatoes', food_name: "Farmer's Market Grape Tomatoes" },
    { id: 'chicken', food_name: 'Chicken Breast, Club Pack Boneless Skinless' },
    { id: 'milk', food_name: 'milk' },
  ]

  it('pairs abbreviated lines by their plain name', () => {
    const lines = [line('PC GRP TOMATO 283G', 'grape tomatoes'), line('BNLS SKNLS CHKN BRST', 'boneless skinless chicken breast')]
    expect(matchReceipt(lines, items)).toEqual(['tomatoes', 'chicken'])
  })

  it('leaves a line that is not on the list unpaired, and uses each item once', () => {
    const lines = [line('2% MILK 4L', 'milk'), line('NATREL 1% MILK', 'milk'), line('TIDE PODS', 'laundry detergent')]
    expect(matchReceipt(lines, items)).toEqual(['milk', null, null])
  })

  it('does not take a weak match', () => {
    expect(matchScore(line('CHERRY TOMATO', 'cherry tomatoes'), "Farmer's Market Grape Tomatoes")).toBeLessThan(0.5)
  })
})
