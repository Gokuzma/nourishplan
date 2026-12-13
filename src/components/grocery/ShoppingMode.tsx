import { useState } from 'react'
import { formatCost } from '../../utils/cost'
import { useScreenAwake } from '../../hooks/useScreenAwake'
import { Icon } from '../Icon'
import type { GroceryItem } from '../../types/database'

interface ShoppingModeProps {
  /** The list's sections (aisle, store or recipe), as the page groups them */
  sections: [string, GroceryItem[]][]
  onToggle: (itemId: string) => void
  onDone: () => void
}

function amountOf(item: GroceryItem): string {
  if (item.quantity == null) return ''
  return `${item.quantity}${item.unit && item.unit !== 'units' ? ` ${item.unit}` : ''}`
}

/**
 * The list for the store: one line per thing still to get, grouped as the page
 * groups it. Ticked things leave their aisle for "In the cart" at the bottom,
 * and the cart's running total sits at the top. The screen stays on.
 */
export function ShoppingMode({ sections, onToggle, onDone }: ShoppingModeProps) {
  const [showCart, setShowCart] = useState(false)
  useScreenAwake(true)

  // One row per item, even when it shows under two recipes
  const seen = new Set<string>()
  const all = sections.flatMap(([, items]) => items).filter(item => !seen.has(item.id) && !!seen.add(item.id))
  const inCart = all.filter(item => item.is_checked).sort((a, b) => a.food_name.localeCompare(b.food_name))
  const cartTotal = inCart.reduce((sum, item) => sum + (item.estimated_cost ?? 0), 0)
  const left = all.length - inCart.length

  const row = (item: GroceryItem, sectionKey: string) => (
    <button
      key={`${sectionKey}|${item.id}`}
      type="button"
      onClick={() => onToggle(item.id)}
      aria-pressed={item.is_checked}
      aria-label={item.is_checked ? `Take ${item.food_name} out of the cart` : `Put ${item.food_name} in the cart`}
      data-testid="shopping-row"
      className="w-full grid items-center text-left"
      style={{
        gridTemplateColumns: '22px 1fr auto auto',
        gap: 10,
        padding: '7px 0',
        minHeight: 40,
        background: 'transparent',
        border: 0,
        borderBottom: '1px dashed var(--rule-softer)',
        cursor: 'pointer',
        opacity: item.is_checked ? 0.5 : 1,
        textDecoration: item.is_checked ? 'line-through' : 'none',
      }}
    >
      <span className={`check ${item.is_checked ? 'on' : ''}`} style={{ width: 20, height: 20 }} aria-hidden="true">
        {item.is_checked && <Icon name="check" size={12} />}
      </span>
      <span className="serif truncate" style={{ fontSize: 15, minWidth: 0 }}>{item.food_name}</span>
      <span className="mono tnum" style={{ fontSize: 11, color: 'var(--ink-dim)' }}>{amountOf(item)}</span>
      <span className="mono tnum" style={{ fontSize: 13, color: 'var(--tomato)', minWidth: 46, textAlign: 'right' }}>
        {item.estimated_cost != null ? formatCost(item.estimated_cost) : '—'}
      </span>
    </button>
  )

  return (
    <div className="paper px-4 md:px-8 pt-3 pb-24 md:pb-8 font-sans" data-testid="shopping-mode">
      <div
        className="flex items-center justify-between gap-3 sticky top-0 z-10"
        style={{ background: 'var(--paper)', padding: '8px 0', borderBottom: '1.5px solid var(--rule-c)' }}
      >
        <div>
          <div className="mono" style={{ fontSize: 10, letterSpacing: '0.12em', color: 'var(--ink-soft)' }}>SHOPPING</div>
          <div className="serif" style={{ fontSize: 17 }} data-testid="shopping-summary">
            {left === 0 ? 'All in the cart' : `${left} to get`} · cart {formatCost(cartTotal)}
          </div>
        </div>
        <button type="button" onClick={onDone} className="btn btn-sm btn-primary" data-testid="shopping-done">Done</button>
      </div>

      {sections.map(([section, items]) => {
        const toGet = items.filter(item => !item.is_checked).sort((a, b) => a.food_name.localeCompare(b.food_name))
        if (toGet.length === 0) return null
        return (
          <div key={section} className="pt-3" data-testid="shopping-section">
            <div className="mono" style={{ fontSize: 10, letterSpacing: '0.1em', color: 'var(--ink-soft)', textTransform: 'uppercase' }}>
              {section} · {toGet.length}
            </div>
            {toGet.map(item => row(item, section))}
          </div>
        )
      })}

      {inCart.length > 0 && (
        <div className="pt-4">
          <button
            type="button"
            onClick={() => setShowCart(show => !show)}
            aria-expanded={showCart}
            data-testid="shopping-cart-toggle"
            className="mono"
            style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontSize: 11, letterSpacing: '0.06em', color: 'var(--ink-soft)', textDecoration: 'underline' }}
          >
            In the cart ({inCart.length}) {showCart ? '▴' : '▾'}
          </button>
          {showCart && inCart.map(item => row(item, 'cart'))}
        </div>
      )}
    </div>
  )
}
