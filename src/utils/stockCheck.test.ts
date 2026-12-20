import { describe, it, expect } from 'vitest'
import { splitCount, startingCount, countedAmount, shareOf, partFromWeight, parseFraction } from './stockCheck'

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

describe('parseFraction', () => {
  it('reads a fraction or a decimal share', () => {
    expect(parseFraction('2/3')).toBeCloseTo(0.667, 3)
    expect(parseFraction(' 1 / 16 ')).toBe(0.0625)
    expect(parseFraction('0.4')).toBe(0.4)
    expect(parseFraction('.4')).toBe(0.4)
  })

  it('is nothing for a whole one or more, nothing, or words', () => {
    expect(parseFraction('3/2')).toBeNull()
    expect(parseFraction('1')).toBeNull()
    expect(parseFraction('0/4')).toBeNull()
    expect(parseFraction('')).toBeNull()
    expect(parseFraction('half')).toBeNull()
  })
})

describe('startingCount', () => {
  it('starts on the buttons when they show the recorded amount', () => {
    expect(startingCount(2.5)).toEqual({ whole: 2, part: 0.5, typed: '' })
    expect(startingCount(3)).toEqual({ whole: 3, part: 0, typed: '' })
    expect(startingCount(1 / 3)).toEqual({ whole: 0, part: 1 / 3, typed: '' })
  })

  it('types the rest when no button is it, so the row starts as recorded', () => {
    // 0.9 of a bottle is not a full bottle
    expect(startingCount(0.9)).toEqual({ whole: 0, part: 0, typed: '0.9' })
    expect(startingCount(2.4)).toEqual({ whole: 2, part: 0, typed: '0.4' })
    const { whole, typed } = startingCount(1.9)
    expect(countedAmount(whole, parseFraction(typed)!)).toBeCloseTo(1.9)
  })
})
