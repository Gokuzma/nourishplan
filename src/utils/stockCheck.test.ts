import { describe, it, expect } from 'vitest'
import { splitCount, countedAmount, shareOf } from './stockCheck'

describe('splitCount', () => {
  it('gives the full ones and the quarter left of an opened one', () => {
    expect(splitCount(2.5)).toEqual({ whole: 2, part: 0.5 })
    expect(splitCount(3)).toEqual({ whole: 3, part: 0 })
    expect(splitCount(0.7)).toEqual({ whole: 0, part: 0.75 })
  })

  it('rounds almost a whole one up to a whole one', () => {
    expect(splitCount(1.9)).toEqual({ whole: 2, part: 0 })
  })
})

describe('countedAmount', () => {
  it('adds the opened one to the full ones', () => {
    expect(countedAmount(2, 0.25)).toBe(2.25)
    expect(countedAmount(0, 0.5)).toBe(0.5)
  })
})

describe('shareOf', () => {
  it('keeps grams whole and kilograms to the gram', () => {
    expect(shareOf(450, 0.75, 'g')).toBe(338)
    expect(shareOf(0.9, 0.5, 'kg')).toBe(0.45)
  })
})
