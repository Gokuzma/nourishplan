import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

interface HouseholdAppliancesProps {
  householdId: string
  isAdmin: boolean
}

export interface Appliance {
  name: string
  /** Its attachments, or what it can do */
  has?: string
}

const COMMON = ['Rice cooker', 'Instant Pot', 'Slow cooker', 'Air fryer', 'Microwave', 'Oven', 'Stovetop', 'Toaster oven', 'Blender', 'Food processor', 'Stand mixer', 'Barbecue']

const fieldStyle = { background: 'transparent', border: '1px solid var(--rule-c)', padding: '5px 6px', fontSize: 13, color: 'var(--ink)' }

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// The kitchen's appliances: written cooking steps use them where they suit the dish
export function HouseholdAppliances({ householdId, isAdmin }: HouseholdAppliancesProps) {
  const queryClient = useQueryClient()
  // Read on its own: before migration 119 the column is missing, and the section stays hidden
  const { data: appliances, isError } = useQuery({
    queryKey: ['household-appliances', householdId],
    queryFn: async (): Promise<Appliance[]> => {
      const { data, error: readError } = await supabase.from('households').select('appliances' as 'id').eq('id', householdId).single()
      if (readError) throw readError
      const saved = (data as unknown as { appliances: Appliance[] | null }).appliances
      return Array.isArray(saved) ? saved : []
    },
    retry: false,
  })
  const [other, setOther] = useState('')
  const [hasDrafts, setHasDrafts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = appliances ?? []
  const has = (name: string) => list.some(a => same(a.name, name))
  const shown = [...COMMON, ...list.map(a => a.name).filter(name => !COMMON.some(c => same(c, name)))]

  async function save(next: Appliance[]) {
    setSaving(true)
    setError(null)
    const { error: saveError } = await supabase.from('households').update({ appliances: next } as never).eq('id', householdId)
    // The saved list is shown at once, so a quick second tap builds on it
    if (!saveError) queryClient.setQueryData(['household-appliances', householdId], next)
    setSaving(false)
    if (saveError) setError('Could not save. Try again.')
  }

  function toggle(name: string) {
    save(has(name) ? list.filter(a => !same(a.name, name)) : [...list, { name }])
  }

  function addOther() {
    const name = other.trim().slice(0, 40)
    if (!name || has(name)) return
    save([...list, { name }])
    setOther('')
  }

  function saveHas(name: string) {
    const draft = hasDrafts[name]
    if (draft === undefined) return
    const text = draft.trim().slice(0, 120)
    const current = list.find(a => same(a.name, name))
    if (!current || (current.has ?? '') === text) return
    save(list.map(a => (same(a.name, name) ? (text ? { name: a.name, has: text } : { name: a.name }) : a)))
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
            style={fieldStyle}
          />
          <button type="button" onClick={addOther} disabled={saving || !other.trim()} className="btn btn-sm">Add</button>
        </div>
      )}
      {list.length > 0 && (
        <div className="mt-3 flex flex-col gap-1.5" data-testid="appliance-attachments">
          <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>Attachments or what each can do (optional)</span>
          {list.map(appliance => (
            <label key={appliance.name} className="flex items-center gap-2" style={{ fontSize: 13 }}>
              <span className="shrink-0" style={{ width: 110 }}>{appliance.name}</span>
              {isAdmin ? (
                <input
                  type="text"
                  value={hasDrafts[appliance.name] ?? appliance.has ?? ''}
                  onChange={e => setHasDrafts(drafts => ({ ...drafts, [appliance.name]: e.target.value }))}
                  onBlur={() => saveHas(appliance.name)}
                  onKeyDown={e => { if (e.key === 'Enter') saveHas(appliance.name) }}
                  maxLength={120}
                  placeholder="e.g. dough hook, whisk, shredder"
                  aria-label={`${appliance.name}: attachments`}
                  className="flex-1 min-w-0"
                  style={fieldStyle}
                />
              ) : (
                <span style={{ color: 'var(--ink-dim)' }}>{appliance.has ?? ''}</span>
              )}
            </label>
          ))}
        </div>
      )}
      {error && <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--tomato)' }}>{error}</p>}
      <p className="serif-italic mt-1" style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
        Cooking steps use these where they save real work (rice in the rice cooker), and small jobs stay by hand. Steps written from now on use them. To redo a recipe's steps, use Regenerate from ingredients on its page; to change one step, use Another way beside it.
      </p>
    </div>
  )
}
