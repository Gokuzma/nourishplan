import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import { formatCost } from '../../utils/cost'

interface ListFeesProps {
  listId: string
  weekStart: string
  amount: number
  label: string | null
}

/**
 * Delivery, service fees and tip for the week's shop (an Instacart order).
 * One amount on the list, counted in its total and in the budget like the
 * household's own items. The last amount entered is offered as a start.
 */
export function ListFees({ listId, weekStart, amount, label }: ListFeesProps) {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const [editing, setEditing] = useState(false)
  const [amountText, setAmountText] = useState('')
  const [labelText, setLabelText] = useState('')

  const { data: lastTime } = useQuery({
    queryKey: ['grocery', householdId, 'last-fees', weekStart],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('grocery_lists')
        .select('fees_amount, fees_label, week_start')
        .eq('household_id', householdId!)
        .lt('week_start', weekStart)
        .gt('fees_amount', 0)
        .order('week_start', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data
    },
    enabled: !!householdId,
  })

  const save = useMutation({
    mutationFn: async (next: { amount: number; label: string | null }) => {
      const { error } = await supabase
        .from('grocery_lists')
        .update({ fees_amount: next.amount, fees_label: next.label })
        .eq('id', listId)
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
      <div className="flex items-baseline justify-between gap-3" style={{ padding: '12px 0', borderTop: '1px dashed var(--rule-soft)' }} data-testid="list-fees">
        <span>
          <span className="serif" style={{ fontSize: 15 }}>Fees and tip</span>
          {label && <span className="ml-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>{label}</span>}
        </span>
        <span className="flex items-baseline gap-3">
          <span className="mono tnum" style={{ fontSize: 13 }}>{amount > 0 ? formatCost(amount) : 'none'}</span>
          <button onClick={startEditing} className="mono underline" style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>
            {amount > 0 ? 'Change' : 'Add'}
          </button>
        </span>
      </div>
    )
  }

  return (
    <div style={{ padding: 12, border: '1px dashed var(--rule-c)', background: 'var(--paper-2)' }} data-testid="list-fees">
      <p className="eyebrow">Fees and tip</p>
      <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: '1fr 2fr' }}>
        <label className="block">
          <span className="eyebrow">Amount</span>
          <input type="number" inputMode="decimal" step="0.01" min={0} value={amountText} onChange={e => setAmountText(e.target.value)} aria-label="Fees and tip amount" className="w-full mt-1 mono tnum" style={fieldStyle} />
        </label>
        <label className="block">
          <span className="eyebrow">What it covers</span>
          <input type="text" value={labelText} onChange={e => setLabelText(e.target.value)} maxLength={80} placeholder="e.g. Instacart delivery, service fee and tip" aria-label="What the fees cover" className="w-full mt-1" style={fieldStyle} />
        </label>
      </div>
      {lastTime && Number(lastTime.fees_amount) > 0 && (
        <button
          onClick={() => { setAmountText(String(lastTime.fees_amount)); setLabelText(lastTime.fees_label ?? '') }}
          className="underline mt-2"
          style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 12, color: 'var(--ink-dim)' }}
        >
          Use last time's: {formatCost(Number(lastTime.fees_amount))}{lastTime.fees_label ? ` (${lastTime.fees_label})` : ''}
        </button>
      )}
      <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
        Counts in the list total and comes out of the week's budget. Leave the amount empty for none.
      </p>
      <div className="flex gap-2 mt-3">
        <button onClick={handleSave} disabled={save.isPending} className="btn btn-primary btn-sm">Save</button>
        <button onClick={() => setEditing(false)} className="btn btn-sm">Cancel</button>
      </div>
      {save.isError && <p role="alert" className="mt-2 text-xs text-red-600">Could not save. Try again.</p>}
    </div>
  )
}
