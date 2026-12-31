import { describe, it, expect } from 'vitest'
import { jarsFilledBy } from './useAlwaysOnHand'

describe('jarsFilledBy', () => {
  const jars = [
    { name: 'Garlic Powder', on_hand: false },
    { name: 'Italian Seasoning', on_hand: false },
    { name: 'Paprika', on_hand: true },
  ]
  it('fills the used-up jars that were bought, and no others', () => {
    expect(jarsFilledBy(jars, ['garlic powder', 'Garlic', 'Paprika']).map(jar => jar.name)).toEqual(['Garlic Powder'])
    expect(jarsFilledBy(jars, [])).toEqual([])
  })
})
