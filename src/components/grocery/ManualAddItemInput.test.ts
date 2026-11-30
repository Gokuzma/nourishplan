import { describe, it, expect } from 'vitest'
import { matchSuggestions } from './ManualAddItemInput'

describe('matchSuggestions', () => {
  const saved = ['Eggs', 'eggs', 'Egg noodles', 'Scrambled egg mix', 'Milk', 'Greek yogurt']

  it('offers saved foods that start with what was typed, then those that contain it', () => {
    expect(matchSuggestions('egg', saved)).toEqual(['Egg noodles', 'Eggs', 'Scrambled egg mix'])
  })

  it('offers nothing for an empty box, and leaves out an exact match', () => {
    expect(matchSuggestions('  ', saved)).toEqual([])
    expect(matchSuggestions('milk', saved)).toEqual([])
  })
})
