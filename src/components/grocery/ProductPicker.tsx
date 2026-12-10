import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { matchSuggestions, type SavedFood } from '../../utils/savedFoods'

interface ProductPickerProps {
  /** The placeholder's name: the first search. */
  name: string
  /** The household's saved products, with their store, pack and price. */
  products: SavedFood[]
  saving: boolean
  /** Reading the product from a photo of its shelf tag or a screenshot of its page, when it is not saved. */
  photo?: ReactNode
  onPick: (product: SavedFood) => void
  onClose: () => void
}

// A placeholder on The List swapped for a saved product: the ones matching its
// name, by store, each with its pack and price
export function ProductPicker({ name, products, saving, photo, onPick, onClose }: ProductPickerProps) {
  const [search, setSearch] = useState(name)
  const storeOf = (product: SavedFood) => product.pack?.store ?? product.store ?? 'No store'
  const matches = matchSuggestions(search, products, 40)
  const stores = [...new Set(matches.map(storeOf))].sort()

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-md p-5 max-h-[85vh] flex flex-col font-sans" role="dialog" aria-label={`Pick the product for ${name}`} data-testid="product-picker">
        <div className="flex items-start justify-between mb-2">
          <h2 className="font-bold text-lg text-primary">Pick the product for {name}</h2>
          <button onClick={onClose} className="text-text/40 hover:text-text transition-colors p-1" aria-label="Close">×</button>
        </div>
        <input
          type="search"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Find a saved product"
          className="w-full rounded-[--radius-btn] border border-secondary bg-background px-3 py-2 text-sm text-text focus:outline-none focus:border-primary mb-2"
        />
        <div className="overflow-y-auto flex-1 -mx-1">
          {matches.length === 0 && (
            <p className="text-sm text-text/50 px-1 py-2">
              No saved product by that name. Try another word, read it from a photo below, or tap the item on the list to fill it in yourself.
            </p>
          )}
          {stores.map(store => (
            <div key={store} className="mb-2">
              <p className="text-xs text-text/50 px-1 mt-1">{store}</p>
              <ul>
                {matches.filter(product => storeOf(product) === store).map(product => (
                  <li key={`${product.name}|${product.detail}`}>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onPick(product)}
                      className="w-full text-left px-2 py-2 text-sm text-text rounded hover:bg-secondary/30 disabled:opacity-50"
                      data-testid="product-picker-option"
                    >
                      {product.name}
                      {product.detail && <span className="block text-xs text-text/50">{product.detail}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {photo && (
            <div className="pt-3 mt-1 px-1" style={{ borderTop: '1px solid var(--rule-soft)' }}>
              <p className="text-xs text-text/50 mb-1">Not saved yet? A photo of the shelf tag or a screenshot of the product's page:</p>
              {photo}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
