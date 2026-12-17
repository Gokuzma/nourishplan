import { useHousehold, useMemberProfiles } from '../../hooks/useHousehold'
import { useChildReactions, useSaveChildReaction } from '../../hooks/useChildReactions'
import { ChildReactionPicker } from '../feedback/ChildReactionPicker'
import { REACTION_LABEL, summariseChildReactions } from '../../utils/childReactions'
import { localToday } from '../../utils/localDate'

interface ChildReactionsOnRecipeProps {
  recipeId: string
  recipeName: string
}

function shortDate(date: string): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/**
 * Each child's record with this recipe (times served, how it went, notes) and
 * a way to mark today. A record for the family only: the planner never reads it.
 */
export function ChildReactionsOnRecipe({ recipeId, recipeName }: ChildReactionsOnRecipeProps) {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: profiles = [] } = useMemberProfiles()
  const children = profiles.filter(profile => profile.is_child)
  const { data: reactions = [] } = useChildReactions(householdId, recipeId)
  const save = useSaveChildReaction()
  const today = localToday()

  if (!householdId || children.length === 0) return null

  return (
    <div className="flex flex-col gap-3" data-testid="child-reactions-on-recipe">
      {children.map(child => {
        const own = reactions.filter(row => row.member_profile_id === child.id)
        const summary = summariseChildReactions(own)[0]
        const todays = own.find(row => row.eaten_on === today)
        return (
          <div key={child.id} className="flex flex-col gap-1">
            <span className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
              {child.name}
            </span>
            <span style={{ fontSize: 13, color: 'var(--ink-dim)' }}>
              {summary
                ? `Served ${summary.served} time${summary.served === 1 ? '' : 's'}: loved it ${summary.loved}, ate some ${summary.some}, wouldn't eat it ${summary.refused}`
                : 'Not marked yet'}
            </span>
            {summary && (
              <ul className="flex flex-col gap-0.5" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                {summary.entries.slice(0, 5).map(entry => (
                  <li key={entry.eatenOn}>
                    {shortDate(entry.eatenOn)}: {REACTION_LABEL[entry.reaction].toLowerCase()}
                    {entry.note && <span> · {entry.note}</span>}
                  </li>
                ))}
              </ul>
            )}
            <span style={{ fontSize: 12, color: 'var(--ink-soft)' }} className="mt-1">Today:</span>
            <ChildReactionPicker
              label={`${child.name}, ${recipeName}`}
              current={todays && todays.reaction !== 'skipped' ? todays.reaction : null}
              currentNote={todays?.note}
              disabled={save.isPending}
              onPick={(reaction, note) => save.mutate({ householdId, profileId: child.id, recipeId, recipeName, eatenOn: today, reaction, note: note || todays?.note || '' })}
              onSaveNote={note => todays && save.mutate({ householdId, profileId: child.id, recipeId, recipeName, eatenOn: today, reaction: todays.reaction, note })}
            />
          </div>
        )
      })}
      {save.isError && <span className="text-xs text-red-600">That could not be saved. Try again.</span>}
    </div>
  )
}
