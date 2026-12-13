import { describe, expect, it } from 'vitest'
import { matchesSearch, oneEditApart, sameFoodWord, searchRank } from '../supabase/functions/_shared/fuzzy'

describe('oneEditApart', () => {
  it('allows one wrong, missing, extra or swapped letter', () => {
    expect(oneEditApart('chicken', 'chiken')).toBe(true)
    expect(oneEditApart('chicken', 'chickenn')).toBe(true)
    expect(oneEditApart('chicken', 'chikcen')).toBe(true)
    expect(oneEditApart('chicken', 'chickan')).toBe(true)
    expect(oneEditApart('chicken', 'chikn')).toBe(false)
    expect(oneEditApart('ab', 'ba')).toBe(true)
  })
})

describe('searchRank', () => {
  it('puts starts-with first, then holds, then forgiven', () => {
    expect(searchRank('Chicken Parmesan', 'chicken')).toBe(0)
    expect(searchRank('Butter Chicken', 'chicken')).toBe(1)
    expect(searchRank('Butter Chicken', 'chiken')).toBe(2)
    expect(searchRank('Butter Chicken', 'salmon')).toBeNull()
  })
  it('ignores spacing, capitals, punctuation and accents', () => {
    expect(matchesSearch('Corn Starch', 'cornstarch')).toBe(true)
    expect(matchesSearch('Cornstarch', 'corn starch')).toBe(true)
    expect(matchesSearch('Jalapeño Peppers', 'jalapeno')).toBe(true)
    expect(matchesSearch("Hellmann's Real Mayonnaise", 'hellmanns')).toBe(true)
    expect(matchesSearch('Kraft Dinner', '  kraft   dinner ')).toBe(true)
  })
  it('forgives one slip in a word, also while still typing it', () => {
    expect(matchesSearch('Broccoli Florets', 'brocoli')).toBe(true)
    expect(matchesSearch('Spaghetti Bolognese', 'spagetti bolog')).toBe(true)
    expect(matchesSearch('Mozzarella Cheese', 'mozarela')).toBe(false)
    expect(matchesSearch('Mozzarella Cheese', 'mozarella')).toBe(true)
  })
  it('needs every word, and short words typed right', () => {
    expect(matchesSearch('Chicken Soup', 'chicken rice')).toBe(false)
    expect(matchesSearch('Pear', 'pea')).toBe(true)
    expect(matchesSearch('Peas', 'pie')).toBe(false)
    expect(matchesSearch('anything', '')).toBe(true)
  })
})

describe('sameFoodWord', () => {
  it('forgives a slip only in long words that start alike', () => {
    expect(sameFoodWord('mozzarella', 'mozzarela')).toBe(true)
    expect(sameFoodWord('butter', 'batter')).toBe(false)
    expect(sameFoodWord('mustard', 'custard')).toBe(false)
  })
})

describe('planner names forgive spacing, accents and long-word slips', async () => {
  const { isSameProduct, usesStockItem } = await import('../supabase/functions/_shared/foodNames')
  it('matches across spacing and accents', () => {
    expect(isSameProduct('cornstarch', 'Corn Starch')).toBe(true)
    expect(isSameProduct('corn starch', 'Cornstarch')).toBe(true)
    expect(isSameProduct('jalapeno', 'Jalapeño')).toBe(true)
    expect(isSameProduct('corn', 'Popcorn')).toBe(false)
  })
  it('forgives one slip in a long word only', () => {
    expect(isSameProduct('mozzarela cheese', 'Mozzarella Cheese')).toBe(true)
    expect(isSameProduct('butter', 'Batter')).toBe(false)
    expect(isSameProduct('mustard', 'Custard')).toBe(false)
    expect(usesStockItem('Corn starch', 'Cornstarch')).toBe(true)
  })
})
