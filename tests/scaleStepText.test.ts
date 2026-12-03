import { describe, it, expect } from 'vitest'
import { scaleStepText } from '../src/utils/scaleStepText'

describe('scaleStepText', () => {
  it('leaves the text alone when the recipe is made once', () => {
    expect(scaleStepText('Combine 1 cup rolled oats.', 1)).toBe('Combine 1 cup rolled oats.')
  })

  it('scales cups and spoons to the nearest quarter, with the plural', () => {
    expect(scaleStepText('Combine 1 cup rolled oats, ¾ cup Greek yogurt.', 2)).toBe('Combine 2 cups rolled oats, 1½ cups Greek yogurt.')
    expect(scaleStepText('Stir in 2 tbsp honey and 1 tsp vanilla extract.', 3.24)).toBe('Stir in 6½ tbsp honey and 3¼ tsp vanilla extract.')
    expect(scaleStepText('Add 1 1/2 cups stock and 1/2 cup cream.', 2)).toBe('Add 3 cups stock and 1 cup cream.')
  })

  it('scales weights to whole grams', () => {
    expect(scaleStepText('Brown 450 g shrimp with 2.5 g chili.', 2)).toBe('Brown 900 g shrimp with 5 g chili.')
  })

  it('scales a count of an ingredient of the recipe, to whole ones', () => {
    expect(scaleStepText('Whisk 2 eggs, then add 1 large onion. Bake 20 minutes.', 2.6, ['Eggs', 'Onion'])).toBe('Whisk 5 eggs, then add 3 large onion. Bake 20 minutes.')
    expect(scaleStepText('Sear 2 chicken breasts for 4 minutes.', 2, ['Chicken breast'])).toBe('Sear 4 chicken breasts for 4 minutes.')
  })

  it('does not touch minutes, temperatures or bare counts', () => {
    expect(scaleStepText('Bake at 400 F for 20 minutes, then add 2 eggs.', 3)).toBe('Bake at 400 F for 20 minutes, then add 2 eggs.')
  })
})
