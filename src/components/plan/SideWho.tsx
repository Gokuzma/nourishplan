import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useHousehold } from '../../hooks/useHousehold'
import type { SlotSide } from '../../hooks/useSlotSides'

/**
 * Who has something added to a meal: everyone eating the meal unless left
 * off. Each name (or, compact, each initial in a circle) is a toggle; at
 * least one person keeps it.
 */
export function SideWho({ side, eaters, compact = false }: { side: SlotSide; eaters: { id: string; name: string }[]; compact?: boolean }) {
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
      {!compact && <span>for</span>}
      {eaters.map(eater => {
        const having = !notFor.includes(eater.id)
        return (
          <button
            key={eater.id}
            type="button"
            onClick={() => toggle(eater.id)}
            aria-pressed={having}
            title={having ? `${eater.name} has it. Tap to leave it off.` : `Left off for ${eater.name}. Tap to add.`}
            className={compact
              ? 'inline-flex items-center justify-center rounded-full bg-primary/15 text-primary font-sans font-semibold'
              : 'rounded-full border px-1.5 leading-tight'}
            style={compact
              ? { minWidth: 16, height: 16, padding: '0 3px', fontSize: 9, lineHeight: 1, border: 0, opacity: having ? 1 : 0.3, textDecoration: having ? 'none' : 'line-through', cursor: 'pointer' }
              : { borderColor: 'currentColor', opacity: having ? 1 : 0.45, textDecoration: having ? 'none' : 'line-through', background: 'transparent', font: 'inherit', cursor: 'pointer' }}
          >
            {compact ? (eater.name.trim()[0] ?? '?').toUpperCase() : eater.name}
          </button>
        )
      })}
    </span>
  )
}
