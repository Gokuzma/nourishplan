import { describe, it, expect } from 'vitest'
import { splitCount, countedAmount, shareOf, partFromWeight } from './stockCheck'

describe('splitCount', () => {
  it('gives the full ones and the nearest fraction left of an opened one', () => {
    expect(splitCount(2.5)).toEqual({ whole: 2, part: 0.5 })
    expect(splitCount(3)).toEqual({ whole: 3, part: 0 })
    expect(splitCount(0.74)).toEqual({ whole: 0, part: 0.75 })
    expect(splitCount(0.68)).toEqual({ whole: 0, part: 2 / 3 })
    expect(splitCount(1.1)).toEqual({ whole: 1, part: 0.125 })
  })

  it('rounds almost a whole one up to a whole one', () => {
    expect(splitCount(1.9)).toEqual({ whole: 2, part: 0 })
  })
})

describe('countedAmount', () => {
  it('adds the opened one to the full ones', () => {
    expect(countedAmount(2, 0.25)).toBe(2.25)
    expect(countedAmount(0, 0.5)).toBe(0.5)
    expect(countedAmount(1, 2 / 3)).toBe(1.667)
  })
})

describe('partFromWeight', () => {
  it('is the share of the package the opened one weighs', () => {
    expect(partFromWeight(300, 900)).toBe(0.33)
    expect(partFromWeight(56, 900)).toBe(0.06)
  })

  it('is never a whole package, and nothing without both weights', () => {
    expect(partFromWeight(950, 900)).toBe(0.99)
    expect(partFromWeight(300, 0)).toBe(0)
  })
})

describe('shareOf', () => {
  it('keeps grams whole and kilograms to the gram', () => {
    expect(shareOf(450, 0.75, 'g')).toBe(338)
    expect(shareOf(0.9, 0.5, 'kg')).toBe(0.45)
  })
})
