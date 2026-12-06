import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

interface HouseholdAppliancesProps {
  householdId: string
  isAdmin: boolean
}

const COMMON = ['Rice cooker', 'Instant Pot', 'Slow cooker', 'Air fryer', 'Microwave', 'Oven', 'Stovetop', 'Toaster oven', 'Blender', 'Food processor', 'Stand mixer', 'Barbecue']

// The kitchen's appliances: written cooking steps use them where they suit the dish
export function HouseholdAppliances({ householdId, isAdmin }: HouseholdAppliancesProps) {
  const queryClient = useQueryClient()
  // Read on its own: before migration 119 the column is missing, and the section stays hidden
  const { data: appliances, isError } = useQuery({
    queryKey: ['household-appliances', householdId],
    queryFn: async (): Promise<string[]> => {
      const { data, error: readError } = await supabase.from('households').select('appliances' as 'id').eq('id', householdId).single()
      if (readError) throw readError
      return ((data as unknown as { appliances: string[] | null }).appliances) ?? []
    },
    retry: false,
  })
  const [other, setOther] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = appliances ?? []
  const has = (name: string) => list.some(a => a.toLowerCase() === name.toLowerCase())
  const shown = [...COMMON, ...list.filter(a => !COMMON.some(c => c.toLowerCase() === a.toLowerCase()))]

  async function save(next: string[]) {
    setSaving(true)
    setError(null)
    const { error: saveError } = await supabase.from('households').update({ appliances: next } as never).eq('id', householdId)
    // The saved list is shown at once, so a quick second tap builds on it
    if (!saveError) queryClient.setQueryData(['household-appliances', householdId], next)
    setSaving(false)
    if (saveError) setError('Could not save. Try again.')
  }

  function toggle(name: string) {
    save(has(name) ? list.filter(a => a.toLowerCase() !== name.toLowerCase()) : [...list, name])
  }

  function addOther() {
    const name = other.trim().slice(0, 40)
    if (!name || has(name)) return
    save([...list, name])
    setOther('')
  }

  if (isError || !appliances) return null

  return (
    <div style={{ padding: '14px 0', borderBottom: '1px dashed var(--rule-soft)' }} data-testid="household-appliances">
      <span className="eyebrow block mb-1">Kitchen appliances</span>
      <div className="flex gap-1.5 flex-wrap">
        {shown.map(name => (
          <button
            key={name}
            type="button"
            disabled={!isAdmin || saving}
            aria-pressed={has(name)}
            onClick={() => toggle(name)}
            className={`btn btn-sm ${has(name) ? 'btn-primary' : ''}`}
          >
            {name}
          </button>
        ))}
      </div>
      {isAdmin && (
        <div className="flex gap-2 mt-2">
          <input
            type="text"
            value={other}
            onChange={e => setOther(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') addOther() }}
            maxLength={40}
            placeholder="Something else, e.g. bread machine"
            aria-label="Another appliance"
            className="flex-1 min-w-0"
            style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '5px 6px', fontSize: 13, color: 'var(--ink)' }}
          />
          <button type="button" onClick={addOther} disabled={saving || !other.trim()} className="btn btn-sm">Add</button>
        </div>
      )}
      {error && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{error}</p>}
      <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
        Cooking steps are written to use these where they suit the dish (rice in the rice cooker). Steps written from now on use them. To redo a recipe's steps, use Regenerate from ingredients on its page.
      </p>
    </div>
  )
}
