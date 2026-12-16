import { useState } from 'react'

export interface RatingFollowUp {
  feedback: string
  deleteRequested: boolean
}

interface MealRatingRowProps {
  recipeId: string
  recipeName: string
  onRate: (recipeId: string, rating: number, followUp?: RatingFollowUp) => void
  saved?: boolean
  /** Shown after the name when the card mixes days ("yesterday"). */
  dayLabel?: string
}

/** At or under this many stars, the row asks what could be better before saving. */
const FOLLOW_UP_AT = 3

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

export function MealRatingRow({ recipeId, recipeName, onRate, saved, dayLabel }: MealRatingRowProps) {
  const [hoveredStar, setHoveredStar] = useState<number | null>(null)
  // A low rating picked and not yet saved: the follow-up is open
  const [picked, setPicked] = useState<number | null>(null)
  const [feedback, setFeedback] = useState('')
  const [deleteRequested, setDeleteRequested] = useState(false)

  if (saved) {
    return (
      <div className="flex items-center justify-between py-2">
        <span className="text-sm font-medium text-text">{recipeName}</span>
        <span className="text-xs text-primary">Saved</span>
      </div>
    )
  }

  function pick(stars: number) {
    if (stars <= FOLLOW_UP_AT) setPicked(stars)
    else onRate(recipeId, stars)
  }

  return (
    <div className="py-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-text flex-1 mr-3">
          {recipeName}
          {dayLabel && <span className="ml-2 text-xs font-normal text-text/60">{dayLabel}</span>}
        </span>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map(n => {
            const isFilled = hoveredStar !== null ? n <= hoveredStar : picked !== null && n <= picked
            return (
              <button
                key={n}
                aria-label={`Rate ${recipeName} ${n} out of 5 stars`}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors ${
                  isFilled ? 'text-primary' : 'text-text/20'
                }`}
                onMouseEnter={() => setHoveredStar(n)}
                onMouseLeave={() => setHoveredStar(null)}
                onFocus={() => setHoveredStar(n)}
                onBlur={() => setHoveredStar(null)}
                onClick={() => pick(n)}
              >
                <StarIcon filled={isFilled} />
              </button>
            )
          })}
        </div>
      </div>
      {picked !== null && (
        <div className="mt-1 flex flex-col gap-2" data-testid="rating-follow-up">
          <label className="text-xs text-text/60" htmlFor={`rating-feedback-${recipeId}`}>What could be improved? (optional)</label>
          <textarea
            id={`rating-feedback-${recipeId}`}
            value={feedback}
            onChange={event => setFeedback(event.target.value)}
            maxLength={1000}
            rows={2}
            className="w-full border border-accent/30 rounded px-2 py-1 text-sm bg-background text-text"
          />
          <label className="flex items-center gap-2 text-sm text-text">
            <input type="checkbox" checked={deleteRequested} onChange={event => setDeleteRequested(event.target.checked)} />
            Ask for this recipe to be deleted
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onRate(recipeId, picked, { feedback: feedback.trim(), deleteRequested })}>
              Save {picked} star{picked === 1 ? '' : 's'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPicked(null)}>Change stars</button>
          </div>
        </div>
      )}
    </div>
  )
}
