import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useWeeklySpend } from '../../hooks/useWeeklySpend'
import { isOffTheList } from '../../utils/missingIngredients'
import { formatCost } from '../../utils/cost'

interface BudgetStripProps {
  weeklyBudget: number | null
  weekStart: string
  householdId: string | undefined
  onEditBudget: (newBudget: number | null) => void
}

const SLOTS_PER_WEEK = 28

/**
 * What the week's shopping list still commits: everything on it to buy and not
 * yet recorded as bought (from the plan or added by hand), plus the list's fees and tax,
 * less its discounts. Money not spent yet, but spoken for. The List page
 * shows the same "left after this list".
 */
function useListCommitted(householdId: string | undefined, weekStart: string) {
  return useQuery({
    queryKey: ['grocery', householdId, 'committed', weekStart],
    queryFn: async (): Promise<number> => {
      const { data: list, error: listError } = await supabase
        .from('grocery_lists')
        .select('id, fees_logged_at')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .maybeSingle()
      if (listError) throw listError
      if (!list) return 0
      const [items, charges] = await Promise.all([
        supabase.from('grocery_items').select('estimated_cost, notes').eq('list_id', list.id),
        supabase.from('grocery_list_charges').select('kind, amount').eq('list_id', list.id),
      ])
      if (items.error) throw items.error
      if (charges.error) throw charges.error
      // What is to buy: not covered by the stock, not taken off the list, and not
      // yet recorded as bought (a ticked item is spent only once recorded)
      const toBuy = (items.data ?? []).filter(item => item.notes !== 'inventory-covered' && item.notes !== 'pantry-added' && !isOffTheList(item.notes))
      const itemsCost = toBuy.reduce((sum, item) => sum + (Number(item.estimated_cost) || 0), 0)
      // Fees, tax and discounts are recorded as spend at the first checkout
      const chargesCost = list.fees_logged_at ? 0 : (charges.data ?? []).reduce((sum, charge) => sum + (charge.kind === 'discount' ? -Number(charge.amount) : Number(charge.amount)), 0)
      return Math.max(0, itemsCost + chargesCost)
    },
    enabled: !!householdId,
  })
}

export function BudgetStrip({ weeklyBudget, weekStart, householdId, onEditBudget }: BudgetStripProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState('')

  const { data: spendData } = useWeeklySpend(householdId, weekStart)
  const totalSpend = spendData?.totalSpend ?? 0
  const grocerySpend = spendData?.grocerySpend ?? 0
  const cookSpend = spendData?.cookSpend ?? 0
  const { data: onList = 0 } = useListCommitted(householdId, weekStart)

  // The week's shopping entries, to look over and to take one off when it was recorded by mistake
  const queryClient = useQueryClient()
  const [showBought, setShowBought] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const [removeFailed, setRemoveFailed] = useState(false)
  const { data: bought = [] } = useQuery({
    queryKey: ['spend-entries', householdId, weekStart, 'grocery'],
    queryFn: async (): Promise<{ id: string; amount: number; created_at: string }[]> => {
      const { data, error } = await supabase
        .from('spend_logs')
        .select('id, amount, created_at')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .eq('source', 'grocery')
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []).map(row => ({ id: row.id, amount: Number(row.amount), created_at: row.created_at }))
    },
    enabled: !!householdId && showBought,
  })
  async function takeOff(id: string) {
    setRemoveFailed(false)
    const { data, error } = await supabase.from('spend_logs').delete().eq('id', id).select('id')
    setRemoving(null)
    if (error || (data ?? []).length === 0) {
      setRemoveFailed(true)
      return
    }
    queryClient.invalidateQueries({ queryKey: ['spend-entries', householdId] })
    queryClient.invalidateQueries({ queryKey: ['weekly-spend'] })
  }

  function handleEditStart() {
    setEditValue(weeklyBudget != null ? String(weeklyBudget) : '')
    setIsEditing(true)
  }

  function handleEditSave() {
    const trimmed = editValue.trim()
    if (trimmed === '') {
      onEditBudget(null)
    } else {
      const parsed = parseFloat(trimmed)
      onEditBudget(isNaN(parsed) ? null : parsed)
    }
    setIsEditing(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') handleEditSave()
    if (e.key === 'Escape') setIsEditing(false)
  }

  // What is left after money spent and money the shopping list has spoken for
  const remaining = weeklyBudget != null ? weeklyBudget - totalSpend - onList : null
  const perMeal = weeklyBudget != null ? weeklyBudget / SLOTS_PER_WEEK : null
  const isOver = weeklyBudget != null && totalSpend + onList > weeklyBudget

  return (
    <div className="budget-strip">
      {/* Weekly cap — editable */}
      <div>
        <div className="blabel">This week&apos;s purse</div>
        {isEditing ? (
          <input
            type="number"
            min="0"
            step="0.01"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={handleEditSave}
            onKeyDown={handleKeyDown}
            autoFocus
            className="bnum tnum"
            style={{
              background: 'transparent',
              border: '1px dashed var(--rule-soft)',
              color: 'var(--ink)',
              outline: 'none',
              width: '100%',
              padding: '2px 4px',
            }}
            aria-label="Edit weekly budget"
          />
        ) : (
          <button
            type="button"
            onClick={handleEditStart}
            className="bnum tnum"
            style={{
              background: 'transparent',
              border: 0,
              padding: 0,
              cursor: 'pointer',
              textAlign: 'left',
              color: 'inherit',
              fontFamily: 'inherit',
              fontStyle: 'inherit',
              fontSize: 'inherit',
              letterSpacing: 'inherit',
            }}
            aria-label={weeklyBudget == null ? 'Set weekly budget' : 'Edit weekly budget'}
          >
            {weeklyBudget == null ? <em>—</em> : formatCost(weeklyBudget)}
          </button>
        )}
      </div>

      {/* Spent — once grocery spend is recorded, receipts are the truth and
          cooking is shown as context (never added on top) */}
      <div>
        <div className="blabel">Spent</div>
        <div className="bnum tnum">
          {formatCost(totalSpend)}
          {weeklyBudget != null && (
            <span className="of"> / {formatCost(weeklyBudget)}</span>
          )}
        </div>
        {spendData?.hasEstimates && (
          <div className="mono" style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginTop: 4 }}>
            includes estimates
          </div>
        )}
        {grocerySpend > 0 && (
          <button
            type="button"
            onClick={() => setShowBought(shown => !shown)}
            aria-expanded={showBought}
            className="mono"
            style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginTop: 4, background: 'none', border: 0, padding: 0, textDecoration: 'underline', cursor: 'pointer', display: 'block' }}
          >
            {showBought ? 'Hide what was bought' : 'What was bought'}
          </button>
        )}
        {showBought && (
          <ul data-testid="spend-entries" style={{ fontSize: 12, marginTop: 4 }}>
            {bought.map(entry => (
              <li key={entry.id} className="flex items-center gap-2 flex-wrap" style={{ padding: '3px 0' }}>
                <span className="tnum">{formatCost(entry.amount)}</span>
                <span style={{ color: 'var(--ink-dim)' }}>{new Date(entry.created_at).toLocaleString('en-CA', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                {removing === entry.id ? (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => takeOff(entry.id)}>Yes, take it off</button>
                    <button type="button" className="btn btn-sm" onClick={() => setRemoving(null)}>Keep it</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setRemoving(entry.id)} aria-label={`Take ${formatCost(entry.amount)} off what was spent`} style={{ background: 'none', border: 0, padding: 0, textDecoration: 'underline', cursor: 'pointer', color: 'var(--ink-dim)' }}>take off</button>
                )}
              </li>
            ))}
            {bought.length === 0 && <li style={{ color: 'var(--ink-dim)' }}>Nothing recorded as bought this week.</li>}
            {removeFailed && <li role="alert" style={{ color: 'var(--tomato)' }}>Could not take it off. Try again.</li>}
          </ul>
        )}
        {grocerySpend > 0 && cookSpend > 0 && (
          <div className="mono" style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginTop: 4 }}>
            bought {formatCost(grocerySpend)} · cooked {formatCost(cookSpend)}
          </div>
        )}
      </div>

      {/* Remaining (accent red if over budget, chartreuse if comfortable) */}
      <div>
        <div className="blabel">Remaining</div>
        <div className={`bnum tnum ${isOver ? 'accent' : 'chart'}`}>
          {remaining == null ? <em>—</em> : (isOver ? `−${formatCost(Math.abs(remaining))}` : formatCost(remaining))}
        </div>
        {onList > 0 && (
          <div className="mono" style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginTop: 4 }}>
            after {formatCost(totalSpend)} spent and {formatCost(onList)} still to buy on the list
          </div>
        )}
      </div>

      {/* Per meal */}
      <div>
        <div className="blabel">Per meal</div>
        <div className="bnum tnum">
          {perMeal == null ? <em>—</em> : formatCost(perMeal)}
        </div>
      </div>
    </div>
  )
}
