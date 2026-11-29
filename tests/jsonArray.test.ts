import { describe, it, expect } from 'vitest'
import { parseJsonObjects } from '../supabase/functions/_shared/jsonArray'

const recipe = (name: string) => ({
  name,
  instructions: '1. Mix {everything} [well]. 2. Say "done".',
  ingredients: [{ name: 'egg', quantity_grams: 100 }, { name: 'rice', quantity_grams: 180 }],
})

describe('parseJsonObjects', () => {
  it('parses a complete array, with or without prose around it', () => {
    const full = JSON.stringify([recipe('A'), recipe('B')])
    expect(parseJsonObjects(full)).toEqual([recipe('A'), recipe('B')])
    expect(parseJsonObjects(`Here you go:\n${full}\nEnjoy!`)).toEqual([recipe('A'), recipe('B')])
  })

  it('Discover bug: a reply cut off mid-recipe returns the recipes completed before the cut', () => {
    const full = JSON.stringify([recipe('A'), recipe('B'), recipe('C')])
    // Cut inside the third recipe's ingredient list, after an inner "]" has already closed
    const cut = full.slice(0, full.lastIndexOf('"rice"'))
    expect(() => JSON.parse(cut)).toThrow()
    expect(parseJsonObjects(cut)).toEqual([recipe('A'), recipe('B')])
  })

  it('is not fooled by brackets, braces or escaped quotes inside strings', () => {
    const full = JSON.stringify([recipe('Tacos "al pastor" {mild} [kids]'), recipe('B')])
    const cut = full.slice(0, full.length - 30)
    expect(parseJsonObjects(cut)).toEqual([recipe('Tacos "al pastor" {mild} [kids]')])
  })

  it('returns an empty list when nothing was completed, and null when there is no array', () => {
    expect(parseJsonObjects('[{"name": "A", "ingredients": [{"name": "eg')).toEqual([])
    expect(parseJsonObjects('Sorry, I cannot help with that.')).toBeNull()
  })
})
