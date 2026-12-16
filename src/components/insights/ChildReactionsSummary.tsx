import { Link } from 'react-router-dom'
import { useMemberProfiles } from '../../hooks/useHousehold'
import { useChildReactions } from '../../hooks/useChildReactions'
import { REACTION_LABEL, summariseChildReactions } from '../../utils/childReactions'
import { SectionHead, Rule } from '../editorial'

interface ChildReactionsSummaryProps {
  householdId: string | undefined
}

function shortDate(date: string): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Each child's record at the table, recipe by recipe, most recently eaten first. */
export function ChildReactionsSummary({ householdId }: ChildReactionsSummaryProps) {
  const { data: profiles = [] } = useMemberProfiles()
  const { data: reactions = [] } = useChildReactions(householdId)
  const children = profiles.filter(profile => profile.is_child)

  if (children.length === 0) return null

  return (
    <div className="mt-8">
      {children.map(child => {
        const summaries = summariseChildReactions(reactions.filter(row => row.member_profile_id === child.id))
        return (
          <section key={child.id} aria-label={`How ${child.name} takes to meals`} className="mb-6">
            <SectionHead label={`${child.name} at the Table`} aux="for your records · not used for planning" />
            {summaries.length === 0 ? (
              <p className="serif-italic text-sm mt-3" style={{ color: 'var(--ink-dim)' }}>
                Nothing marked yet. After a meal is cooked, the Today page asks how {child.name} did.
              </p>
            ) : (
              <div role="list" className="mt-1">
                {summaries.map(summary => {
                  const latest = summary.entries[0]
                  const note = summary.entries.find(entry => entry.note)?.note
                  return (
                    <div key={summary.recipeId ?? summary.recipeName} role="listitem">
                      <div className="py-2 px-1">
                        <div className="flex items-baseline justify-between gap-3">
                          {summary.recipeId ? (
                            <Link to={`/recipes/${summary.recipeId}`} className="serif text-base min-w-0 no-underline" style={{ color: 'var(--ink)' }}>
                              {summary.recipeName}
                            </Link>
                          ) : (
                            <span className="serif text-base min-w-0">{summary.recipeName}</span>
                          )}
                          <span className="mono tnum shrink-0" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                            {summary.loved}·{summary.some}·{summary.refused}
                          </span>
                        </div>
                        <p className="mt-0.5" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                          Served {summary.served}× · last {shortDate(latest.eatenOn)}: {REACTION_LABEL[latest.reaction].toLowerCase()}
                          {note && <span> · “{note}”</span>}
                        </p>
                      </div>
                      <Rule variant="soft" />
                    </div>
                  )
                })}
                <p className="mt-2" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>Numbers are loved it · ate some · wouldn&apos;t eat it.</p>
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
