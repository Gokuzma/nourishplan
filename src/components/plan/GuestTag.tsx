import { useWeekSides } from './weekSides'
import { guestCount, guestKey, guestsText } from '../../utils/guests'

/** "+3 guests" on a meal with people from outside the household, set on the day's schedule. Nothing at any other meal. */
export function GuestTag({ dayIndex, slotName, className, style }: { dayIndex: number; slotName: string; className?: string; style?: React.CSSProperties }) {
  const guests = useWeekSides()?.guestsByMeal?.get(guestKey(dayIndex, slotName))
  const count = guestCount(guests)
  if (!guests || count === 0) return null
  return (
    <span className={className} style={style} data-testid="guest-tag" title={`Guests: ${guestsText(guests)}. The meal is cooked and bought for them too.`}>
      +{count} guest{count === 1 ? '' : 's'}
    </span>
  )
}
