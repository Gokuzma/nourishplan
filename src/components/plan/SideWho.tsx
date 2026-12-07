import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import type { SlotSide } from '../../hooks/useSlotSides'

/**
 * Who has something added to a meal: everyone eating the meal unless left
 * off. Each name is a toggle; at least one person keeps it.
 */
export function SideWho({ side, eaters }: { side: SlotSide; eaters: { id: string; name: string }[] }) {
  const queryClient = useQueryClient()
  const { data: membership } = useHousehold()
  if (eaters.length < 2) return null
  const notFor = side.not_for ?? []

  async function toggle(id: string) {
    const next = notFor.includes(id) ? notFor.filter(other => other !== id) : [...notFor, id]
    if (eaters.every(eater => next.includes(eater.id))) return
    await supabase.from('slot_sides').update({ not_for: next } as never).eq('id', side.id)
    queryClient.invalidateQueries({ queryKey: ['slot-sides', membership?.household_id] })
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid="side-who" role="group" aria-label={`Who has ${side.description}`}>
      <span>for</span>
      {eaters.map(eater => {
        const having = !notFor.includes(eater.id)
        return (
          <button
            key={eater.id}
            type="button"
            onClick={() => toggle(eater.id)}
            aria-pressed={having}
            title={having ? `${eater.name} has it. Tap to leave it off.` : `Left off for ${eater.name}. Tap to add.`}
            className="rounded-full border px-1.5 leading-tight"
            style={{ borderColor: 'currentColor', opacity: having ? 1 : 0.45, textDecoration: having ? 'none' : 'line-through', background: 'transparent', font: 'inherit', cursor: 'pointer' }}
          >
            {eater.name}
          </button>
        )
      })}
    </span>
  )
}
