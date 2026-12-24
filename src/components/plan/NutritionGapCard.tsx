import { useState } from 'react'
import type { WeeklyGap } from '../../utils/nutritionGaps'
import type { MemberPortion, NamedLightMeal } from '../../hooks/useNutritionGaps'

export interface SwapSuggestion {
  memberId: string
  memberName: string
  dayIndex: number
  dayName: string
  slotName: string
  recipeName: string
  nutrientGain: number
  nutrient: string
  mealId: string
}

interface NutritionGapCardProps {
  gaps: WeeklyGap[]
  /** Each member's portion for the week; listed under the gaps. */
  members?: MemberPortion[]
  /** Main meals still to come that are light at a normal portion: a side or a snack makes up the rest. */
  lightMeals?: NamedLightMeal[]
  /** The first day of the week, for the days' names. */
  weekStart?: string
  /** Meals left open to decide on the day: they are not counted for or against anyone. */
  openMeals?: number
  swapSuggestions?: SwapSuggestion[]
  onApplySwap?: (swap: SwapSuggestion) => void
}

function dayName(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00')
  date.setDate(date.getDate() + dayIndex)
  return date.toLocaleDateString('en-CA', { weekday: 'long' })
}

function balanceText(member: MemberPortion): string {
  const parts: string[] = []
  if (member.percent.protein !== null) parts.push(`protein ${Math.round(member.percent.protein * 100)}%`)
  if (member.percent.carbs !== null) parts.push(`carbs ${Math.round(member.percent.carbs * 100)}%`)
  if (member.percent.fat !== null) parts.push(`fat ${Math.round(member.percent.fat * 100)}%`)
  return parts.length > 0 ? `${parts.join(' · ')} of target` : ''
}

export function NutritionGapCard({ gaps, members = [], lightMeals = [], weekStart, openMeals = 0, swapSuggestions = [], onApplySwap }: NutritionGapCardProps) {
  const [expanded, setExpanded] = useState(false)

  if (gaps.length === 0 && members.length === 0 && lightMeals.length === 0) return null

  const memberCount = new Set(gaps.map(g => g.memberId)).size
  const memberLabel = `${memberCount} member${memberCount !== 1 ? 's' : ''}`

  return (
    <div className={expanded ? 'bg-secondary border border-accent/30 rounded-[--radius-card] p-2' : ''}>
      <button
        className="w-full px-4 py-3 bg-secondary rounded-[--radius-card] flex items-center justify-between"
        onClick={() => setExpanded(e => !e)}
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2">
          {(gaps.length > 0 || lightMeals.length > 0) && (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-amber-500 shrink-0">
              <path d="M8 2L1 14h14L8 2z" />
              <path d="M8 6v4" strokeLinecap="round" />
              <circle cx="8" cy="12" r="0.5" fill="currentColor" stroke="none" />
            </svg>
          )}
          <span className="text-sm font-semibold text-text">
            {gaps.length > 0 ? `${memberLabel} below nutrition target this week` : lightMeals.length > 0 ? `${lightMeals.length} light meal${lightMeals.length === 1 ? '' : 's'} this week` : 'Portions for this week'}
          </span>
        </div>
        <svg
          width="14"
          height="14"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className={`transition-transform text-text/50 ${expanded ? 'rotate-180' : ''}`}
        >
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>

      {expanded && (
        <div className="mt-2 flex flex-col gap-2 px-2">
          {gaps.map((gap, i) => {
            const pct = Math.round(gap.percentOfTarget * 100)
            const deficit = Math.round(gap.weeklyTarget - gap.weeklyActual)
            const swap = swapSuggestions.find(
              s => s.memberId === gap.memberId && s.nutrient === gap.nutrient,
            )

            return (
              <div key={`${gap.memberId}-${gap.nutrient}-${i}`} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text font-sans">{gap.memberName}</span>
                  <span className="text-xs text-amber-500 font-semibold font-sans">
                    {gap.nutrient} {pct}% of target
                  </span>
                </div>
                <p className="text-xs text-text/50 font-sans">
                  {deficit > 0 ? `${deficit}${gap.nutrient === 'calories' ? ' kcal' : 'g'} short this week` : ''}
                </p>
                {swap && onApplySwap && (
                  <button
                    onClick={() => onApplySwap(swap)}
                    aria-label={`Swap ${swap.dayName} ${swap.slotName} to ${swap.recipeName} to close ${gap.memberName} ${gap.nutrient} gap`}
                    className="text-primary text-xs underline text-left font-sans"
                  >
                    Swap {swap.dayName} {swap.slotName} to {swap.recipeName} (+{swap.nutrientGain}g {swap.nutrient})
                  </button>
                )}
              </div>
            )
          })}

          {lightMeals.length > 0 && (
            <div className="flex flex-col gap-1" data-testid="light-meals">
              <p className="text-xs text-text/50 font-sans">
                Light at a normal portion. Add a side on the meal’s card, or a snack that day.
              </p>
              {lightMeals.map(meal => (
                <div key={`${meal.dayIndex}-${meal.slotName}`} className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-text font-sans">{weekStart ? `${dayName(weekStart, meal.dayIndex)} ` : ''}{meal.slotName.toLowerCase()}: {meal.mealName}</span>
                  <span className="text-xs text-amber-500 font-semibold font-sans whitespace-nowrap">{meal.calories} of {meal.wanted} kcal</span>
                </div>
              ))}
            </div>
          )}

          {members.length > 0 && (
            <div className={`flex flex-col gap-1.5 ${gaps.length > 0 || lightMeals.length > 0 ? 'pt-2 border-t border-accent/20' : ''}`} data-testid="member-portions">
              <p className="text-xs text-text/50 font-sans">
                Everyone gets a normal portion of each meal, or their share of one. The grocery list buys for these portions.
                {openMeals > 0 && ` ${openMeals} meal${openMeals === 1 ? ' is' : 's are'} left open to decide on the day and not counted here.`}
              </p>
              {members.map(member => (
                <div key={member.memberId} className="flex flex-col">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text font-sans">{member.memberName}</span>
                    <span className="text-xs text-text font-sans">
                      {member.servings.toFixed(1)} serving{member.servings.toFixed(1) === '1.0' ? '' : 's'} of each meal
                    </span>
                  </div>
                  <p className="text-xs text-text/50 font-sans">{balanceText(member)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
