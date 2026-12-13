import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { ShoppingMode } from '../src/components/grocery/ShoppingMode'
import type { GroceryItem } from '../src/types/database'

const item = (id: string, food_name: string, cost: number, is_checked = false) =>
  ({ id, food_name, estimated_cost: cost, is_checked, quantity: 2, unit: 'units' }) as unknown as GroceryItem

describe('ShoppingMode', () => {
  const sections: [string, GroceryItem[]][] = [
    ['Dairy', [item('a', 'Milk', 5.5), item('b', 'Butter', 6, true)]],
    ['Produce', [item('c', 'Apples', 4)]],
  ]

  it('shows what is left by aisle, with the cart total at the top', () => {
    render(<ShoppingMode sections={sections} onToggle={() => {}} onDone={() => {}} />)
    expect(screen.getByTestId('shopping-summary').textContent).toContain('2 to get')
    expect(screen.getByTestId('shopping-summary').textContent).toContain('$6.00')
    const aisles = screen.getAllByTestId('shopping-section')
    expect(aisles).toHaveLength(2)
    expect(within(aisles[0]).queryByText('Butter')).toBeNull()
    expect(screen.getByTestId('shopping-cart-toggle').textContent).toContain('In the cart (1)')
  })

  it('ticks an item and hides an aisle once all of it is in the cart', () => {
    const onToggle = vi.fn()
    render(<ShoppingMode sections={[['Dairy', [item('b', 'Butter', 6, true)]]]} onToggle={onToggle} onDone={() => {}} />)
    expect(screen.queryByTestId('shopping-section')).toBeNull()
    expect(screen.getByTestId('shopping-summary').textContent).toContain('All in the cart')
    fireEvent.click(screen.getByTestId('shopping-cart-toggle'))
    fireEvent.click(screen.getByText('Butter'))
    expect(onToggle).toHaveBeenCalledWith('b')
  })

  it('counts an item under two recipes once', () => {
    const milk = item('a', 'Milk', 5, true)
    render(<ShoppingMode sections={[['Pancakes', [milk]], ['Oats', [milk]]]} onToggle={() => {}} onDone={() => {}} />)
    expect(screen.getByTestId('shopping-summary').textContent).toContain('$5.00')
    expect(screen.getByTestId('shopping-cart-toggle').textContent).toContain('(1)')
  })
})
