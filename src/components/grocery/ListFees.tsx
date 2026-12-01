import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { formatCost } from '../../utils/cost'

type Kind = 'fees' | 'discount' | 'tax'

interface ListFeesProps {
  listId: string
  weekStart: string
  amount: number
  label: string | null
  /** Fees and tip, and tax, are added to the list's total; a discount is taken off it. */
  kind?: Kind
}

const KINDS: Record<Kind, {
  title: string
  amountColumn: 'fees_amount' | 'discount_amount' | 'tax_amount'
  labelColumn: 'fees_label' | 'discount_label' | 'tax_label'
  labelHeading: string
  placeholder: string
  help: string
}> = {
  fees: {
    title: 'Fees and tip',
    amountColumn: 'fees_amount',
    labelColumn: 'fees_label',
    labelHeading: 'What it covers',
    placeholder: 'e.g. Instacart delivery, service fee and tip',
    help: "Counts in the list total and comes out of the week's budget. Leave the amount empty for none.",
  },
  discount: {
    title: 'Discount',
    amountColumn: 'discount_amount',
    labelColumn: 'discount_label',
    labelHeading: 'What it is',
    placeholder: 'e.g. Instacart loyalty discount',
    help: 'Taken off the list total and off what the week costs. Leave the amount empty for none.',
  },
  tax: {
    title: 'Tax',
    amountColumn: 'tax_amount',
    labelColumn: 'tax_label',
    labelHeading: 'Note',
    placeholder: 'e.g. HST on the Superstore order',
    help: "The stores show prices before tax. Counts in the list total and comes out of the week's budget. Leave the amount empty for none.",
  },
}

/**
 * An amount on the week's shop that is not an item: delivery, service fees and
 * tip (an Instacart order), a discount, or tax. One amount on the list each,
 * counted in its total and in the budget. The last amount entered is offered
 * as a start.
 */
export function ListFees({ listId, weekStart, amount, label, kind = 'fees' }: ListFeesProps) {
  const { title, amountColumn, labelColumn, labelHeading, placeholder, help } = KINDS[kind]
  const isDiscount = kind === 'discount'
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const [editing, setEditing] = useState(false)
  const [amountText, setAmountText] = useState('')
  const [labelText, setLabelText] = useState('')

  const { data: lastTime } = useQuery({
    queryKey: ['grocery', householdId, `last-${kind}`, weekStart],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('grocery_lists')
        .select('fees_amount, fees_label, discount_amount, discount_label, tax_amount, tax_label, week_start')
        .eq('household_id', householdId!)
        .lt('week_start', weekStart)
        .gt(amountColumn, 0)
        .order('week_start', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return { amount: Number(data[amountColumn]), label: data[labelColumn] }
    },
    enabled: !!householdId,
  })

  const save = useMutation({
    mutationFn: async (next: { amount: number; label: string | null }) => {
      const values = kind === 'fees' ? { fees_amount: next.amount, fees_label: next.label }
        : kind === 'discount' ? { discount_amount: next.amount, discount_label: next.label }
        : { tax_amount: next.amount, tax_label: next.label }
      const { error } = await supabase.from('grocery_lists').update(values).eq('id', listId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['grocery', householdId] })
      setEditing(false)
    },
  })

  function startEditing() {
    setAmountText(amount > 0 ? String(amount) : '')
    setLabelText(label ?? '')
    setEditing(true)
  }

  function handleSave() {
    const value = Number(amountText)
    save.mutate({ amount: Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0, label: labelText.trim() || null })
  }

  const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }

  if (!editing) {
    return (
      <div className="flex items-baseline justify-between gap-3" style={{ padding: '12px 0', borderTop: '1px dashed var(--rule-soft)' }} data-testid={`list-${kind}`}>
        <span>
          <span className="serif" style={{ fontSize: 15 }}>{title}</span>
          {label && <span className="ml-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{label}</span>}
        </span>
        <span className="flex items-baseline gap-3">
          <span className="mono tnum" style={{ fontSize: 13 }}>{amount > 0 ? `${isDiscount ? '−' : ''}${formatCost(amount)}` : 'none'}</span>
          <button onClick={startEditing} className="mono underline" style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>
            {amount > 0 ? 'Change' : 'Add'}
          </button>
        </span>
      </div>
    )
  }

  return (
    <div style={{ padding: 12, border: '1px dashed var(--rule-c)', background: 'var(--paper-2)' }} data-testid={`list-${kind}`}>
      <p className="eyebrow">{title}</p>
      <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: '1fr 2fr' }}>
        <label className="block">
          <span className="eyebrow">Amount</span>
          <input type="number" inputMode="decimal" step="0.01" min={0} value={amountText} onChange={e => setAmountText(e.target.value)} aria-label={`${title} amount`} className="w-full mt-1 mono tnum" style={fieldStyle} />
        </label>
        <label className="block">
          <span className="eyebrow">{labelHeading}</span>
          <input type="text" value={labelText} onChange={e => setLabelText(e.target.value)} maxLength={80} placeholder={placeholder} aria-label={`${title} note`} className="w-full mt-1" style={fieldStyle} />
        </label>
      </div>
      {lastTime && lastTime.amount > 0 && (
        <button
          onClick={() => { setAmountText(String(lastTime.amount)); setLabelText(lastTime.label ?? '') }}
          className="underline mt-2"
          style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 12, color: 'var(--ink-dim)' }}
        >
          Use last time's: {formatCost(lastTime.amount)}{lastTime.label ? ` (${lastTime.label})` : ''}
        </button>
      )}
      <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{help}</p>
      <div className="flex gap-2 mt-3">
        <button onClick={handleSave} disabled={save.isPending} className="btn btn-primary btn-sm">Save</button>
        <button onClick={() => setEditing(false)} className="btn btn-sm">Cancel</button>
      </div>
      {save.isError && <p role="alert" className="mt-2 text-xs text-red-600">Could not save. Try again.</p>}
    </div>
  )
}
