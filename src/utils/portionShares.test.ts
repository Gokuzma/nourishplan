import { describe, expect, it } from 'vitest'
import { evenShares, isPlatePiece, pieceCount, piecesWords, portionWords, rebalanceShares, servingPiece, shareChoices, shareWords, wholeCounts } from './portionShares'

describe('shareWords', () => {
  it('says plain fractions, "about" when close, and a percent otherwise', () => {
    expect(shareWords(1 / 3)).toBe('a third')
    expect(shareWords(0.5)).toBe('half')
    expect(shareWords(1.1 / 3)).toBe('about a third')
    expect(shareWords(0.42)).toBe('42%')
    expect(shareWords(0)).toBe('none')
  })
})

describe('shareChoices', () => {
  it('offers the fractions up to the most one person can have, smallest first', () => {
    expect(shareChoices(0.5).map(choice => choice.words)).toEqual(['a sixth', 'a fifth', 'a quarter', 'a third', 'half'])
  })
})

describe('isPlatePiece', () => {
  const eggs = { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }
  const bread = { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }
  it('counts the eggs of scrambled eggs and the bread of toast', () => {
    expect(isPlatePiece(eggs, 'Classic Scrambled Eggs with Toast')).toBe(true)
    expect(isPlatePiece(bread, 'Classic Scrambled Eggs with Toast')).toBe(true)
  })
  it('leaves out eggs baked into something, an onion, and garlic cloves', () => {
    expect(isPlatePiece(eggs, 'Banana Muffins')).toBe(false)
    expect(isPlatePiece({ ingredient_name: 'Onion', display_amount: 1, display_unit: '' }, 'Beef Chili')).toBe(false)
    expect(isPlatePiece({ ingredient_name: 'Garlic', display_amount: 2, display_unit: 'clove' }, 'Garlic Chicken')).toBe(false)
  })
  it('counts things served whole whatever the dish is called', () => {
    expect(isPlatePiece({ ingredient_name: 'Flour tortillas', display_amount: 8, display_unit: '' }, 'Chicken Fajitas')).toBe(true)
    expect(isPlatePiece({ ingredient_name: 'Butter', display_amount: 1.5, display_unit: 'tbsp' }, 'Scrambled Eggs')).toBe(false)
  })
})

describe('isPlatePiece and the dish name', () => {
  it('does not count bacon cooked into pulled pork', () => {
    expect(isPlatePiece({ ingredient_name: 'Bacon', display_amount: 8, display_unit: '' }, 'Slow Cooker Apple Bacon BBQ Pulled Pork')).toBe(false)
  })
})

describe('servingPiece and pieceCount', () => {
  it('knows a recipe made as pieces, and says how many', () => {
    expect(servingPiece('No-Bake Peanut Butter Oat Protein Balls')).toEqual({ one: 'ball', many: 'balls' })
    expect(servingPiece('Gingerbread Cookies')).toEqual({ one: 'cookie', many: 'cookies' })
    expect(servingPiece('Classic Ham Sandwich')).toEqual({ one: 'sandwich', many: 'sandwiches' })
    expect(pieceCount(2, { one: 'ball', many: 'balls' })).toBe('2 balls')
    expect(pieceCount(0.5, { one: 'sandwich', many: 'sandwiches' })).toBe('½ sandwich')
  })
  it('leaves dishes alone, meatballs included', () => {
    expect(servingPiece('Swedish Meatballs')).toBeNull()
    expect(servingPiece('Slow Cooker Apple Bacon BBQ Pulled Pork')).toBeNull()
    expect(servingPiece('Banana Yogurt Parfaits with Granola Bars')).toBeNull()
  })
})

describe('portionWords', () => {
  const eggs = { ingredient: { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }, made: 5 }
  const bread = { ingredient: { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }, made: 3 }
  const tortillas = { ingredient: { ingredient_name: 'Flour tortillas', display_amount: 8, display_unit: '' }, made: 8 }
  it('says one thing per recipe: pieces, eggs and toast, or a share', () => {
    expect(portionWords(2, 16, 'No-Bake Peanut Butter Oat Protein Balls', [])).toBe('2 balls')
    expect(portionWords(1, 3, 'Classic Scrambled Eggs with Toast', [eggs, bread])).toBe('2 eggs and 1 slice of bread')
    expect(portionWords(2, 6, 'Slow Cooker Apple Bacon BBQ Pulled Pork', [])).toBe('a third')
  })
  it('uses a share, not tortillas, for fajitas', () => {
    expect(portionWords(1, 4, 'Chicken Fajitas', [tortillas])).toBe('a quarter')
  })
})

describe('piecesWords', () => {
  it('says what a share comes to in whole ones', () => {
    const pieces = [
      { ingredient: { ingredient_name: 'Eggs', display_amount: 3, display_unit: '' }, made: 5 },
      { ingredient: { ingredient_name: 'bread', display_amount: 2, display_unit: 'slice' }, made: 3 },
    ]
    expect(piecesWords(1 / 3, pieces)).toBe('2 eggs and 1 slice of bread')
    expect(piecesWords(0.2, pieces)).toBe('1 egg and 1 slice of bread')
    expect(piecesWords(0.5, [])).toBe('')
  })
})

describe('wholeCounts', () => {
  it('shares whole things out so they add up to what is made', () => {
    // two parents and a child at half: 9 eggs
    expect(wholeCounts([0.4, 0.4, 0.2], 9)).toEqual([4, 3, 2])
    expect(wholeCounts([0.4, 0.4, 0.2], 9).reduce((a, b) => a + b, 0)).toBe(9)
    // leftovers kept back: the eaters have half of 8
    expect(wholeCounts([0.25, 0.25], 8)).toEqual([2, 2])
    // a child still gets one when there are enough
    expect(wholeCounts([0.45, 0.45, 0.1], 4)).toEqual([2, 1, 1])
    // but not the odd one as well: 4 slices of bacon are never 1, 1 and 2 for the child
    expect(wholeCounts([0.4, 0.4, 0.2], 4)).toEqual([2, 1, 1])
    // and when there are not: 2 eggs for three people is one each
    expect(wholeCounts([0.4, 0.4, 0.2], 2)).toEqual([1, 1, 1])
  })
  it('gives whole eggs when the recipe counts them by size, and one of everything to the child', () => {
    const dish = 'Classic Scrambled Eggs, Toast and Crispy Bacon'
    const eggs = { ingredient_name: 'Gray Ridge Egg Farms Large Eggs', display_amount: 6, display_unit: 'large' }
    const bacon = { ingredient_name: 'Bacon', display_amount: 6, display_unit: 'slice' }
    expect(isPlatePiece(eggs, dish)).toBe(true)
    const pieces = [{ ingredient: eggs, made: 4 }, { ingredient: bacon, made: 4 }]
    const said = [0, 1, 2].map(me => portionWords([1, 1, 0.5][me], 2.5, dish, pieces, { everyone: [1, 1, 0.5], me }))
    expect(said).toEqual(['2 eggs and 2 slices of bacon', '1 egg and 1 slice of bacon', '1 egg and 1 slice of bacon'])
  })
  it('says the eggs a person gets out of the whole cook', () => {
    const eggs = { ingredient: { ingredient_name: 'Eggs', display_amount: 2, display_unit: '' }, made: 9 }
    const table = { everyone: [1.71, 1.71, 0.86], me: 2 }
    expect(portionWords(0.86, 4.28, 'Classic Scrambled Eggs with Toast', [eggs], table)).toBe('2 eggs')
    expect(portionWords(1.71, 4.28, 'Classic Scrambled Eggs with Toast', [eggs], { ...table, me: 0 })).toBe('4 eggs')
  })
})

describe('rebalanceShares', () => {
  const people = [{ id: 'mum', servings: 1.1 }, { id: 'dad', servings: 1.1 }, { id: 'kid', servings: 0.8 }]
  it('gives one person their share and the others the rest, keeping their sizes to one another', () => {
    const next = rebalanceShares(people, 'mum', 1.5, 3)
    expect(next.get('mum')).toBe(1.5)
    expect(next.get('dad')).toBeCloseTo(0.87, 2)
    expect(next.get('kid')).toBeCloseTo(0.63, 1)
    expect([...next.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(3, 1)
  })
  it('never gives one person more than there is', () => {
    const next = rebalanceShares(people, 'mum', 5, 3)
    expect(next.get('mum')).toBe(3)
    expect(next.get('dad')).toBe(0)
  })
  it('shares the rest evenly when the others had none', () => {
    const next = rebalanceShares([{ id: 'mum', servings: 3 }, { id: 'dad', servings: 0 }, { id: 'kid', servings: 0 }], 'mum', 1, 3)
    expect(next.get('dad')).toBe(1)
    expect(next.get('kid')).toBe(1)
  })
})

describe('evenShares', () => {
  it('shares what there is evenly', () => {
    expect([...evenShares([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 3).values()]).toEqual([1, 1, 1])
  })
})
