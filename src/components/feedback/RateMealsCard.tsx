import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { useHousehold } from '../../hooks/useHousehold'
import { useUnratedCookedMeals, useRateMeal } from '../../hooks/useRatings'
import { MealRatingRow, type RatingFollowUp } from './MealRatingRow'
import { useQueryClient } from '@tanstack/react-query'
import { postSystemNote } from '../../utils/systemNote'
import { localToday } from '../../utils/localDate'

export function RateMealsCard() {
  const { session } = useAuth()
  const { data: membership } = useHousehold()
  const householdId = membership?.household_id
  const userId = session?.user.id

  // The household's own day (L-095): cooks and ratings are dated by it
  const today = localToday()

  const { data: unratedMeals = [] } = useUnratedCookedMeals(householdId, userId, today)
  const rateMeal = useRateMeal()
  const queryClient = useQueryClient()

  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [fadeOut, setFadeOut] = useState(false)
  const [hidden, setHidden] = useState(false)

  const allRated = unratedMeals.length > 0 && unratedMeals.every(m => savedIds.has(m.recipeId))

  // Once every meal is rated the card fades away
  if (allRated && !fadeOut) setFadeOut(true)

  function handleTransitionEnd() {
    if (fadeOut) {
      setHidden(true)
    }
  }

  function handleRate(recipeId: string, rating: number, followUp?: RatingFollowUp) {
    if (!householdId || !userId) return
    const meal = unratedMeals.find(m => m.recipeId === recipeId)
    if (!meal) return
    rateMeal.mutate(
      { householdId, recipeId, recipeName: meal.recipeName, rating, userId, feedback: followUp?.feedback, deleteRequested: followUp?.deleteRequested },
      {
        onSuccess: () => {
          setSavedIds(prev => new Set([...prev, recipeId]))
          // Asking for a recipe to go is said to the household, with the reason given
          if (followUp?.deleteRequested) {
            postSystemNote(householdId, userId, `asked to delete recipe: ${meal.recipeName}${followUp.feedback ? ` (${followUp.feedback.slice(0, 300)})` : ''}`)
              .then(() => queryClient.invalidateQueries({ queryKey: ['household-notes', householdId] }))
          }
        },
      }
    )
  }

  // A meal not rated on its own day is asked about once more the next day
  const hasYesterday = unratedMeals.some(meal => meal.eatenOn !== today)
  const hasToday = unratedMeals.some(meal => meal.eatenOn === today)
  const heading = hasYesterday
    ? (hasToday ? "How were yesterday's and today's meals?" : "How were yesterday's meals?")
    : "How were today's meals?"

  if (hidden) return null
  if (unratedMeals.length === 0 && savedIds.size === 0) return null

  return (
    <div
      className={`bg-secondary rounded-[--radius-card] border border-accent/30 p-4 transition-opacity duration-300 ${fadeOut ? 'opacity-0' : 'opacity-100'}`}
      onTransitionEnd={handleTransitionEnd}
    >
      <h3 className="text-base font-semibold text-text mb-3">{heading}</h3>
      <div className="divide-y divide-secondary/50">
        {unratedMeals.map(meal => (
          <MealRatingRow
            key={meal.recipeId}
            recipeId={meal.recipeId}
            recipeName={meal.recipeName}
            onRate={handleRate}
            saved={savedIds.has(meal.recipeId)}
            dayLabel={hasYesterday && hasToday && meal.eatenOn !== today ? 'yesterday' : undefined}
          />
        ))}
      </div>
    </div>
  )
}
