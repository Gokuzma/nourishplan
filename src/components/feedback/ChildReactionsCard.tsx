import { useHousehold, useMemberProfiles } from '../../hooks/useHousehold'
import { useDueChildReactions, useSaveChildReaction } from '../../hooks/useChildReactions'
import { ChildReactionPicker } from './ChildReactionPicker'
import { localToday } from '../../utils/localDate'
import type { ChildReaction } from '../../types/database'

/**
 * "How did Alex do?": each child's reaction to today's (and, once more,
 * yesterday's) meals. Kept apart from the star ratings, so it never changes
 * what the planner picks; it is a record for the family.
 */
export function ChildReactionsCard() {
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const { data: profiles = [] } = useMemberProfiles()
  const children = profiles.filter(profile => profile.is_child)
  const today = localToday()

  const { data: due = [] } = useDueChildReactions(householdId, children.map(child => child.id), today)
  const save = useSaveChildReaction()

  if (!householdId || due.length === 0) return null

  const nameOf = new Map(children.map(child => [child.id, child.name]))
  const oneChild = new Set(due.map(item => item.profileId)).size === 1
  const heading = oneChild ? `How did ${nameOf.get(due[0].profileId)} do?` : 'How did the kids do?'

  function pick(item: (typeof due)[number], reaction: ChildReaction, note: string) {
    save.mutate({ householdId: householdId!, profileId: item.profileId, recipeId: item.recipeId, recipeName: item.recipeName, eatenOn: item.eatenOn, reaction, note })
  }

  return (
    <div className="bg-secondary rounded-[--radius-card] border border-accent/30 p-4 mt-3" data-testid="child-reactions-card">
      <h3 className="text-base font-semibold text-text">{heading}</h3>
      <p className="text-xs text-text/60 mb-2">Just for your records: this doesn&apos;t change the meal plan.</p>
      <div className="divide-y divide-secondary/50">
        {due.map(item => {
          const childName = nameOf.get(item.profileId) ?? 'Child'
          return (
            <div key={`${item.profileId}:${item.recipeId}`} className="py-2 flex flex-col gap-1">
              <span className="text-sm font-medium text-text">
                {!oneChild && <span className="text-text/60 font-normal">{childName} · </span>}
                {item.recipeName}
                {item.eatenOn !== today && (
                  <span className="ml-2 text-xs font-normal text-text/60">yesterday</span>
                )}
              </span>
              <ChildReactionPicker
                label={`${childName}, ${item.recipeName}`}
                allowSkip
                disabled={save.isPending}
                onPick={(reaction, note) => pick(item, reaction, note)}
              />
            </div>
          )
        })}
      </div>
      {save.isError && <p className="text-xs text-red-600 mt-2">That could not be saved. Try again.</p>}
    </div>
  )
}
