import { SuggestInput } from '../SuggestInput'

interface BoughtNameProps {
  /** What The List calls it */
  listName: string
  /** The product bought, as it goes into the inventory */
  value: string
  onChange: (name: string) => void
  /** The list's name is a general one ("flank steak"): the product is asked for */
  general: boolean
  /** Products had before that the list's name may stand for */
  before: string[]
  /** Every product name known, offered as it is typed */
  options: string[]
}

/** The name a bought item goes into the inventory by, which may be other than the list's. */
export function BoughtName({ listName, value, onChange, general, before, options }: BoughtNameProps) {
  const same = value.trim() === '' || value.trim().toLowerCase() === listName.trim().toLowerCase()
  const asks = general && same
  return (
    <span className="flex-1 min-w-0" style={{ display: 'block' }}>
      <SuggestInput
        value={value}
        onValueChange={onChange}
        options={options}
        maxLength={80}
        placeholder={listName}
        aria-label={`Product bought for ${listName}`}
        style={{ width: '100%', background: 'transparent', border: `1px solid ${asks ? 'var(--accent)' : 'var(--rule-c)'}`, padding: '4px 6px', fontSize: 13, color: 'var(--ink)' }}
      />
      {asks && (
        <span data-testid="general-name" style={{ display: 'block', marginTop: 3, fontSize: 12, color: 'var(--ink-soft)' }}>
          A general name. {before.length > 0 ? 'Is it one of these?' : 'Type the product you bought.'}
        </span>
      )}
      {same && before.length > 0 && (
        <span className="flex gap-1 flex-wrap" style={{ marginTop: 3 }}>
          {before.map(name => (
            <button key={name} type="button" className="btn btn-sm" style={{ whiteSpace: 'normal', textAlign: 'left' }} onClick={() => onChange(name)}>{name}</button>
          ))}
        </span>
      )}
      {!same && (
        <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: 'var(--ink-dim)' }}>
          On the list as {listName}{' '}
          <button type="button" onClick={() => onChange(listName)} style={{ textDecoration: 'underline', background: 'transparent', border: 0, padding: 0, color: 'inherit', cursor: 'pointer' }}>Use that</button>
        </span>
      )}
    </span>
  )
}
