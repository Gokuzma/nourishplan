import { DEFAULT_SLOTS, dayOfWeekFor, type DefaultSlotName } from '../../utils/mealPlan'
import type { MemberPortion } from '../../hooks/useNutritionGaps'
import { PlanCell } from './PlanCell'
import { isCookedSlot, slotRecipeId } from '../../utils/slotStates'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import type { SlotSide } from '../../hooks/useSlotSides'
import type { ScheduleStatus } from '../../types/database'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const DAY_COUNT = 7

interface DesktopPlanGridProps {
  weekStart: string
  /** The meals shown as columns: no Snacks when the household does not plan them. */
  slotNames?: readonly DefaultSlotName[]
  slotsByDay: Record<number, SlotWithMeal[]>
  todayDateStr: string
  weekNumber: number
  weekRange: string
  slotSchedulesByDay?: Map<number, Map<string, ScheduleStatus>>
  slotTooltipsByDay?: Map<number, Map<string, string>>
  slotViolationsByDay?: Map<number, Map<string, { count: number; hasAllergy: boolean }>>
  getSlotFreezerFriendly: (slot: SlotWithMeal) => boolean
  /** The picked person's share of a planned meal, when they are eating it. */
  getSlotPortion?: (slot: SlotWithMeal) => { name: string; servings: number } | undefined
  /** The people eating a planned meal. */
  getSlotEaters?: (slot: SlotWithMeal) => { id: string; name: string }[]
  /** Who is down to have the meal and how many servings each (a food from the house shows and changes them). */
  getSlotPortions?: (slot: SlotWithMeal) => MemberPortion[] | undefined
  pendingDropSlotKey: string | null
  onAssign: (dayIndex: number, slotName: string) => void
  onSwap: (dayIndex: number, slotName: string) => void
  onClear: (slotId: string) => void
  onToggleLock: (slotId: string, isLocked: boolean) => void
  /** Sets the extra servings a cooked meal makes for the freezer. */
  onSetFreezerPortions?: (slotId: string, portions: number) => void
  onDropSwap: () => void
  onDropReplace: () => void
  onDropCancel: () => void
  onEditDay?: (dayIndex: number) => void
  /** Opens a planned meal's recipe. */
  onViewRecipe?: (recipeId: string) => void
  /** What was added to go with a planned meal (a side dish, a dessert). */
  getSlotSides?: (slot: SlotWithMeal) => SlotSide[]
  /** Opens the form that adds something to go with a planned meal. */
  onAddSide?: (dayIndex: number, slotName: string) => void
  onRemoveSide?: (sideId: string) => void
  /** Opens a course's recipe on the plan, where it can be changed for this week. */
  onViewCourse?: (side: SlotSide) => void
  /** The day's "Also making" list, shown in a row under its meals. */
  renderAlsoMaking?: (dayIndex: number) => React.ReactNode
  /** Opens the form that adds cooking that is not a meal to a day. */
  onAddAlsoMaking?: (dayIndex: number) => void
}

function dayDateLabel(weekStart: string, dayIndex: number): string {
  const d = new Date(weekStart + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + dayIndex)
  return String(d.getUTCDate())
}

function dayDateStr(weekStart: string, dayIndex: number): string {
  const d = new Date(weekStart + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + dayIndex)
  return d.toISOString().slice(0, 10)
}

/**
 * Desktop ruled meal-plan grid (Gazette editorial style): one row for each
 * day, one column for each meal, so a meal's name and its labels have room
 * and the week never runs wider than the page.
 * Header row: corner block + the 4 meals. Each day row: the day (today
 * highlighted) + 4 PlanCell cells, then a full-width row for what else is
 * being made that day.
 */
export function DesktopPlanGrid({
  weekStart,
  slotNames = DEFAULT_SLOTS,
  slotsByDay,
  todayDateStr,
  weekNumber,
  weekRange,
  slotSchedulesByDay,
  slotTooltipsByDay,
  slotViolationsByDay,
  getSlotFreezerFriendly,
  getSlotPortion,
  getSlotEaters,
  getSlotPortions,
  pendingDropSlotKey,
  onAssign,
  onSwap,
  onClear,
  onToggleLock,
  onSetFreezerPortions,
  onDropSwap,
  onDropReplace,
  onDropCancel,
  onEditDay,
  onViewRecipe,
  getSlotSides,
  onAddSide,
  onRemoveSide,
  onViewCourse,
  renderAlsoMaking,
  onAddAlsoMaking,
}: DesktopPlanGridProps) {
  return (
    <div className={slotNames.length === 3 ? 'plan-grid three-meals' : 'plan-grid'} data-testid="desktop-plan-grid">
      {/* Corner header */}
      <div className="ghead" style={{ borderRight: '2px solid var(--rule-c)' }}>
        <div className="dn">Week {weekNumber}</div>
        <div className="dd" style={{ fontSize: 14, fontStyle: 'italic' }}>{weekRange}</div>
      </div>

      {/* The meals across the top */}
      {slotNames.map(slotName => (
        <div key={slotName} className="ghead">
          <div className="lab">{slotName}</div>
        </div>
      ))}

      {/* One row for each day */}
      {Array.from({ length: DAY_COUNT }, (_, di) => {
        const dayOfWeek = dayOfWeekFor(weekStart, di)
        const dayName = DAY_NAMES[dayOfWeek]
        const isToday = dayDateStr(weekStart, di) === todayDateStr
        return (
          <DayRow
            key={di}
            dayIndex={di}
            slotNames={slotNames}
            dayName={dayName}
            dateLabel={dayDateLabel(weekStart, di)}
            isToday={isToday}
            slots={slotsByDay[di] ?? []}
            slotSchedules={slotSchedulesByDay?.get(dayOfWeek)}
            slotTooltips={slotTooltipsByDay?.get(dayOfWeek)}
            slotViolations={slotViolationsByDay?.get(di)}
            getSlotFreezerFriendly={getSlotFreezerFriendly}
            getSlotPortion={getSlotPortion}
            getSlotEaters={getSlotEaters}
            getSlotPortions={getSlotPortions}
            pendingDropSlotKey={pendingDropSlotKey}
            onAssign={onAssign}
            onSwap={onSwap}
            onClear={onClear}
            onToggleLock={onToggleLock}
            onSetFreezerPortions={onSetFreezerPortions}
            onDropSwap={onDropSwap}
            onDropReplace={onDropReplace}
            onDropCancel={onDropCancel}
            onEditDay={onEditDay}
            onViewRecipe={onViewRecipe}
            getSlotSides={getSlotSides}
            onAddSide={onAddSide}
            onRemoveSide={onRemoveSide}
            onViewCourse={onViewCourse}
            alsoMaking={renderAlsoMaking?.(di)}
            onAddAlsoMaking={onAddAlsoMaking}
          />
        )
      })}
    </div>
  )
}

interface DayRowProps {
  dayIndex: number
  slotNames: readonly DefaultSlotName[]
  dayName: string
  dateLabel: string
  isToday: boolean
  slots: SlotWithMeal[]
  slotSchedules?: Map<string, ScheduleStatus>
  slotTooltips?: Map<string, string>
  slotViolations?: Map<string, { count: number; hasAllergy: boolean }>
  getSlotFreezerFriendly: (slot: SlotWithMeal) => boolean
  /** The picked person's share of a planned meal, when they are eating it. */
  getSlotPortion?: (slot: SlotWithMeal) => { name: string; servings: number } | undefined
  /** The people eating a planned meal. */
  getSlotEaters?: (slot: SlotWithMeal) => { id: string; name: string }[]
  /** Who is down to have the meal and how many servings each (a food from the house shows and changes them). */
  getSlotPortions?: (slot: SlotWithMeal) => MemberPortion[] | undefined
  pendingDropSlotKey: string | null
  onAssign: (dayIndex: number, slotName: string) => void
  onSwap: (dayIndex: number, slotName: string) => void
  onClear: (slotId: string) => void
  onToggleLock: (slotId: string, isLocked: boolean) => void
  /** Sets the extra servings a cooked meal makes for the freezer. */
  onSetFreezerPortions?: (slotId: string, portions: number) => void
  onDropSwap: () => void
  onDropReplace: () => void
  onDropCancel: () => void
  onEditDay?: (dayIndex: number) => void
  /** Opens a planned meal's recipe. */
  onViewRecipe?: (recipeId: string) => void
  /** What was added to go with a planned meal (a side dish, a dessert). */
  getSlotSides?: (slot: SlotWithMeal) => SlotSide[]
  /** Opens the form that adds something to go with a planned meal. */
  onAddSide?: (dayIndex: number, slotName: string) => void
  onRemoveSide?: (sideId: string) => void
  /** Opens a course's recipe on the plan, where it can be changed for this week. */
  onViewCourse?: (side: SlotSide) => void
  /** The day's "Also making" list. */
  alsoMaking?: React.ReactNode
  onAddAlsoMaking?: (dayIndex: number) => void
}

function DayRow({
  dayIndex,
  slotNames,
  dayName,
  dateLabel,
  isToday,
  slots,
  slotSchedules,
  slotTooltips,
  slotViolations,
  getSlotFreezerFriendly,
  getSlotPortion,
  getSlotEaters,
  getSlotPortions,
  pendingDropSlotKey,
  onAssign,
  onSwap,
  onClear,
  onToggleLock,
  onSetFreezerPortions,
  onDropSwap,
  onDropReplace,
  onDropCancel,
  onEditDay,
  onViewRecipe,
  getSlotSides,
  onAddSide,
  onRemoveSide,
  onViewCourse,
  alsoMaking,
  onAddAlsoMaking,
}: DayRowProps) {
  return (
    <>
      <div className={`gday ${isToday ? 'today' : ''} ${alsoMaking ? 'with-extras' : ''}`}>
        <div className="dn">{dayName.toUpperCase()}</div>
        <div className="dd">{dateLabel}</div>
        {onEditDay && (
          <button
            type="button"
            onClick={() => onEditDay(dayIndex)}
            aria-label={`Edit who's around on ${dayName} ${dateLabel}`}
            title="Who's around this day?"
            className="gday-schedule text-[10px] transition-colors underline decoration-dotted underline-offset-2"
          >
            schedule
          </button>
        )}
        {onAddAlsoMaking && (
          <button
            type="button"
            onClick={() => onAddAlsoMaking(dayIndex)}
            aria-label={`Add something to make on ${dayName} ${dateLabel}`}
            title="Add something to make: sauce, bread, baking"
            className="gday-schedule block mt-1 text-[10px] transition-colors underline decoration-dotted underline-offset-2"
          >
            + make
          </button>
        )}
      </div>
      {slotNames.map(slotName => {
        const slot = slots.find(s => s.slot_name === slotName) ?? null
        return (
          <PlanCell
            key={slotName}
            dayIndex={dayIndex}
            slotName={slotName}
            slot={slot}
            isToday={isToday}
            isLocked={!!slot?.is_locked}
            scheduleStatus={slotSchedules?.get(slotName)}
            scheduleTooltip={slotTooltips?.get(slotName)}
            violationCount={slotViolations?.get(slotName)?.count}
            hasAllergyViolation={slotViolations?.get(slotName)?.hasAllergy}
            isFreezerFriendly={slot ? getSlotFreezerFriendly(slot) : false}
            portion={slot && getSlotPortion ? getSlotPortion(slot) : undefined}
            eaters={slot && slot.meals && getSlotEaters ? getSlotEaters(slot) : undefined}
            portions={slot && getSlotPortions ? getSlotPortions(slot) : undefined}
            pendingDrop={pendingDropSlotKey === `${dayIndex}:${slotName}`}
            onAssign={() => onAssign(dayIndex, slotName)}
            onSwap={() => onSwap(dayIndex, slotName)}
            onClear={() => slot && onClear(slot.id)}
            onToggleLock={() => slot && onToggleLock(slot.id, !slot.is_locked)}
            onSetFreezerPortions={slot && isCookedSlot(slot) && onSetFreezerPortions
              ? portions => onSetFreezerPortions(slot.id, portions)
              : undefined}
            onView={slotRecipeId(slot) && onViewRecipe ? () => onViewRecipe(slotRecipeId(slot)!) : undefined}
            sides={slot && slot.meals && getSlotSides ? getSlotSides(slot) : undefined}
            onAddSide={onAddSide ? () => onAddSide(dayIndex, slotName) : undefined}
            onRemoveSide={onRemoveSide}
            onViewCourse={onViewCourse}
            onDropSwap={onDropSwap}
            onDropReplace={onDropReplace}
            onDropCancel={onDropCancel}
          />
        )
      })}
      {alsoMaking && <div className="gextras">{alsoMaking}</div>}
    </>
  )
}
