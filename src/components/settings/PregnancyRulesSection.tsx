import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { queryKeys } from '../../lib/queryKeys'
import { PREGNANCY_CATEGORIES } from '../../../supabase/functions/_shared/pregnancySafety'

interface PregnancyRulesSectionProps {
  householdId: string
  /** The person's nutrition_targets row. */
  targetId: string
  /** Keys of the rules this person has switched off. */
  allowed: string[]
  canEdit: boolean
}

/**
 * The foods the planner keeps out of the week while this person is pregnant,
 * each one a switch on their own profile. The defaults follow common
 * public-health guidance; which to follow is the person's own decision. With
 * more than one pregnant person in a household, a food is allowed in the
 * shared plan only when each of them allows it.
 */
export function PregnancyRulesSection({ householdId, targetId, allowed, canEdit }: PregnancyRulesSectionProps) {
  const queryClient = useQueryClient()

  async function setAvoided(key: string, avoid: boolean) {
    const next = avoid ? allowed.filter(k => k !== key) : [...new Set([...allowed, key])]
    await supabase.from('nutrition_targets').update({ pregnancy_allowed: next }).eq('id', targetId)
    queryClient.invalidateQueries({ queryKey: queryKeys.nutritionTargets.list(householdId) })
    queryClient.invalidateQueries({ queryKey: ['nutrition-target', householdId] })
  }

  return (
    <div data-testid="pregnancy-rules">
      <p className="text-sm font-medium text-text">Foods kept out of the plan during pregnancy</p>
      <p className="text-xs text-text/60 mt-1 mb-2">
        Ticked foods are left out of generated plans. Untick one to allow it. These are the usual public-health
        cautions; which to follow is your decision, with your own doctor or midwife. Changes save straight away
        and apply the next time a plan is generated.
      </p>
      {PREGNANCY_CATEGORIES.map(category => (
        <label key={category.key} className="flex items-start gap-2 cursor-pointer py-1">
          <input
            type="checkbox"
            checked={!allowed.includes(category.key)}
            disabled={!canEdit}
            onChange={e => setAvoided(category.key, e.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="block text-sm text-text">{category.label}</span>
            <span className="block text-xs text-text/50">Avoids: {category.rule}.</span>
          </span>
        </label>
      ))}
    </div>
  )
}
