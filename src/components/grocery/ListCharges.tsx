import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { formatCost } from '../../utils/cost'

export type ChargeKind = 'fees' | 'tax' | 'discount'

export interface ListCharge {
  id: string
  list_id: string
  kind: ChargeKind
  store: string | null
  amount: number
  label: string | null
}

const KIND_TITLES: Record<ChargeKind, string> = { fees: 'Fees and tip', tax: 'Tax', discount: 'Discount' }
const KINDS: ChargeKind[] = ['fees', 'tax', 'discount']

/**
 * The fees, tax and discount lines of a list. Each order of the week (one per
 * store) can have its own.
 */
export function useListCharges(listId: string | undefined) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  return useQuery({
    queryKey: ['grocery', householdId, 'charges', listId],
    queryFn: async (): Promise<ListCharge[]> => {
      const { data, error } = await supabase
        .from('grocery_list_charges')
        .select('id, list_id, kind, store, amount, label')
        .eq('list_id', listId!)
        .order('created_at')
      if (error) throw error
      return (data ?? []).map(row => ({ ...row, kind: row.kind as ChargeKind, amount: Number(row.amount) }))
    },
    enabled: !!householdId && !!listId,
  })
}

/** What the lines add to the list's total: fees and tax, less discounts. */
export function chargesTotal(charges: ListCharge[], store?: string): number {
  return charges
    .filter(charge => store === undefined || (charge.store ?? '') === store)
    .reduce((sum, charge) => sum + (charge.kind === 'discount' ? -charge.amount : charge.amount), 0)
}

interface ListChargesProps {
  listId: string
  charges: ListCharge[]
  knownStores: string[]
}

const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }
const linkStyle = { background: 'none', border: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase' as const, color: 'var(--ink-dim)' }

/**
 * Fees and tip, tax, and discounts on the week's shop: as many lines as there
 * are orders, each with its store. They count in the list's total and in the
 * week's budget; a discount is taken off.
 */
export function ListCharges({ listId, charges, knownStores }: ListChargesProps) {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  // 'new' while adding a line, a line's id while changing it
  const [editing, setEditing] = useState<string | null>(null)
  const [kind, setKind] = useState<ChargeKind>('fees')
  const [store, setStore] = useState('')
  const [amountText, setAmountText] = useState('')
  const [labelText, setLabelText] = useState('')

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })

  const save = useMutation({
    mutationFn: async () => {
      const amount = Math.round(Number(amountText) * 100) / 100
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount above zero.')
      const values = { kind, store: store.trim() || null, amount, label: labelText.trim() || null }
      const { error } = editing === 'new'
        ? await supabase.from('grocery_list_charges').insert({ ...values, list_id: listId, household_id: householdId! })
        : await supabase.from('grocery_list_charges').update(values).eq('id', editing!)
      if (error) throw error
    },
    onSuccess: () => { refresh(); setEditing(null) },
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('grocery_list_charges').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { refresh(); setEditing(null) },
  })

  function startAdding(startKind: ChargeKind) {
    save.reset()
    setKind(startKind)
    setStore('')
    setAmountText('')
    setLabelText('')
    setEditing('new')
  }

  function startChanging(charge: ListCharge) {
    save.reset()
    setKind(charge.kind)
    setStore(charge.store ?? '')
    setAmountText(String(charge.amount))
    setLabelText(charge.label ?? '')
    setEditing(charge.id)
  }

  return (
    <div style={{ borderTop: '1px dashed var(--rule-soft)', padding: '12px 0' }} data-testid="list-charges">
      <div className="flex items-baseline justify-between gap-3">
        <span className="serif" style={{ fontSize: 15 }}>Fees, tax and discounts</span>
        <span className="mono tnum" style={{ fontSize: 13 }}>{charges.length > 0 ? formatCost(chargesTotal(charges)) : 'none'}</span>
      </div>

      {charges.map(charge => (
        <div key={charge.id} className="flex items-baseline justify-between gap-3" style={{ padding: '6px 0' }}>
          <span style={{ fontSize: 13 }}>
            {KIND_TITLES[charge.kind]}
            {charge.store && <span className="mono ml-2" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>{charge.store}</span>}
            {charge.label && <span className="ml-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{charge.label}</span>}
          </span>
          <span className="flex items-baseline gap-3">
            <span className="mono tnum" style={{ fontSize: 13 }}>{charge.kind === 'discount' ? '−' : ''}{formatCost(charge.amount)}</span>
            <button onClick={() => startChanging(charge)} className="mono underline" style={linkStyle} aria-label={`Change ${KIND_TITLES[charge.kind]}${charge.store ? ` for ${charge.store}` : ''}`}>Change</button>
          </span>
        </div>
      ))}

      {editing === null ? (
        <div className="flex gap-3 flex-wrap mt-1">
          {KINDS.map(addKind => (
            <button key={addKind} onClick={() => startAdding(addKind)} className="mono underline" style={linkStyle}>
              Add {KIND_TITLES[addKind].toLowerCase()}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-2" style={{ padding: 12, border: '1px dashed var(--rule-c)', background: 'var(--paper-2)' }}>
          <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <label className="block">
              <span className="eyebrow">What</span>
              <select value={kind} onChange={e => setKind(e.target.value as ChargeKind)} aria-label="Kind of line" className="w-full mt-1" style={fieldStyle}>
                {KINDS.map(option => <option key={option} value={option}>{KIND_TITLES[option]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="eyebrow">Amount</span>
              <input type="number" inputMode="decimal" step="0.01" min={0} value={amountText} onChange={e => setAmountText(e.target.value)} aria-label="Amount" className="w-full mt-1 mono tnum" style={fieldStyle} />
            </label>
            <label className="block">
              <span className="eyebrow">Store</span>
              <input type="text" value={store} onChange={e => setStore(e.target.value)} list="charge-stores" maxLength={60} placeholder="e.g. Costco Instacart" aria-label="Store" className="w-full mt-1" style={fieldStyle} />
              <datalist id="charge-stores">{knownStores.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="block">
              <span className="eyebrow">Note</span>
              <input type="text" value={labelText} onChange={e => setLabelText(e.target.value)} maxLength={80} placeholder={kind === 'discount' ? 'e.g. loyalty' : kind === 'tax' ? 'e.g. HST' : 'e.g. delivery and tip'} aria-label="Note" className="w-full mt-1" style={fieldStyle} />
            </label>
          </div>
          <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
            {kind === 'discount'
              ? 'Taken off the list total and off what the week costs.'
              : "Counts in the list total and comes out of the week's budget."}
            {' '}One line per order keeps the stores apart.
          </p>
          <div className="flex gap-2 mt-3">
            <button onClick={() => save.mutate()} disabled={save.isPending} className="btn btn-primary btn-sm">Save</button>
            {editing !== 'new' && (
              <button onClick={() => remove.mutate(editing)} disabled={remove.isPending} className="btn btn-sm">Remove</button>
            )}
            <button onClick={() => setEditing(null)} className="btn btn-sm">Cancel</button>
          </div>
          {(save.isError || remove.isError) && (
            <p role="alert" className="mt-2 text-xs text-red-600">{save.error instanceof Error ? save.error.message : 'Could not save. Try again.'}</p>
          )}
        </div>
      )}
    </div>
  )
}
