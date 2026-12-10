import { useState } from 'react'
import { useSwapRules, useAddSwapRule, useRemoveSwapRule } from '../../hooks/useSwapRules'

const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '6px 8px', fontSize: 14, color: 'var(--ink)' }
const smallText = { fontSize: 12, color: 'var(--ink-dim)' }

/**
 * Swaps the household always makes (Greek yogurt for sour cream): put on every
 * week's recipes, the planner and the grocery list follow them. A swap made by
 * hand on a recipe card wins.
 */
export function SwapRulesPanel() {
  const { data: rules = [] } = useSwapRules()
  const addRule = useAddSwapRule()
  const removeRule = useRemoveSwapRule()
  const [fromText, setFromText] = useState('')
  const [toText, setToText] = useState('')

  async function add() {
    if (!fromText.trim() || !toText.trim()) return
    try {
      await addRule.mutateAsync({ fromName: fromText, toName: toText })
      setFromText('')
      setToText('')
    } catch {
      // Shown below
    }
  }

  return (
    <div className="mt-5" data-testid="swap-rules">
      <p className="serif-italic" style={{ fontSize: 14 }}>Always swaps</p>
      <p style={smallText}>Foods you always use in place of another. Every week's recipes, the planner and the grocery list follow them.</p>
      {rules.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {rules.map(rule => (
            <li key={rule.id} className="flex items-center gap-2" style={{ fontSize: 14 }}>
              <span>{rule.to_name} for {rule.from_name}</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Stop always using ${rule.to_name} for ${rule.from_name}`}
                disabled={removeRule.isPending}
                onClick={() => removeRule.mutate(rule.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2 flex-wrap mt-2">
        <span style={smallText}>Always use</span>
        <input style={fieldStyle} value={toText} onChange={event => setToText(event.target.value)} placeholder="Greek yogurt" aria-label="Food to use instead" maxLength={100} />
        <span style={smallText}>for</span>
        <input style={fieldStyle} value={fromText} onChange={event => setFromText(event.target.value)} placeholder="sour cream" aria-label="Food the recipe names" maxLength={100} />
        <button type="button" className="btn btn-sm" onClick={add} disabled={addRule.isPending || !fromText.trim() || !toText.trim()}>
          {addRule.isPending ? 'Saving…' : 'Add'}
        </button>
      </div>
      {(addRule.isError || removeRule.isError) && (
        <p className="serif-italic mt-2" style={{ fontSize: 12, color: 'var(--tomato)' }}>
          {addRule.error instanceof Error ? addRule.error.message : 'Could not save. Try again.'}
        </p>
      )}
    </div>
  )
}
