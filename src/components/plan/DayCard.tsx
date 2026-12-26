import { useDroppable } from '@dnd-kit/core'
import type { MemberPortion } from '../../hooks/useNutritionGaps'
import { calcIngredientNutrition, calcMealNutrition, calcDayNutrition } from '../../utils/nutrition'
import { DEFAULT_SLOTS, dayOfWeekFor, type DefaultSlotName } from '../../utils/mealPlan'
import { ProgressRing } from './ProgressRing'
import { SlotCard } from './SlotCard'
import { slotRecipeId } from '../../utils/slotStates'
import { DropActionMenu } from './DropActionMenu'
import type { NutritionTarget, ScheduleStatus } from '../../types/database'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import type { PortionResult } from '../../utils/portionSuggestions'
import type { SlotSide } from '../../hooks/useSlotSides'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function slotNutrition(slot: SlotWithMeal) {
  const meal = slot.meals
  if (!meal || !meal.meal_items.length) return { calories: 0, protein: 0, fat: 0, carbs: 0 }
  const items = meal.meal_items.map(item => ({
    nutrition: calcIngredientNutrition(
      {
        calories: item.calories_per_100g,
        protein: item.protein_per_100g,
        fat: item.fat_per_100g,
        carbs: item.carbs_per_100g,
      },
      item.quantity_grams,
    ),
  }))
  return calcMealNutrition(items)
}

function DroppableSlot({
  dayIndex,
  slotName,
  children,
  currentSlot,
}: {
  dayIndex: number
  slotName: string
  children: React.ReactNode
  currentSlot: SlotWithMeal | null
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `drop-${dayIndex}-${slotName}`,
    data: { dayIndex, slotName, currentSlot },
  })
  return (
    <div
      ref={setNodeRef}
      className={isOver ? 'ring-2 ring-primary/60 rounded-lg bg-primary/5 transition-all' : 'transition-all'}
    >
      {children}
    </div>
  )
}

interface DayCardProps {
  dayIndex: number
  weekStart: string
  /** The meals shown: no Snacks when the household does not plan them. */
  slotNames?: readonly DefaultSlotName[]
  slots: SlotWithMeal[]
  memberTarget: NutritionTarget | null
  currentUserId?: string
  slotSuggestions?: Map<string, PortionResult | null>
  /** Who is down to have each meal, by slot id, with their servings. */
  eatersBySlotId?: Map<string, MemberPortion[]>
  /** What was added to this day's meals. */
  slotSides?: SlotSide[]
  onAssignSlot: (slotName: string) => void
  onClearSlot: (slotId: string) => void
  onSwapSlot: (slotName: string) => void
  onLogSlot?: (slot: SlotWithMeal, suggestedServings?: number) => void
  onToggleLock?: (slotId: string, isLocked: boolean) => void
  onSuggestAlternative?: (slotName: string) => void
  pendingDropSlotKey?: string | null
  onDropSwap?: () => void
  onDropReplace?: () => void
  onDropCancel?: () => void
  slotViolations?: Map<string, { count: number; hasAllergy: boolean }>
  slotSchedules?: Map<string, ScheduleStatus>
  slotTooltips?: Map<string, string>
  slotFreezerFriendly?: Map<string, boolean>
  onCookSlot?: (slotId: string, mealId: string) => void
  /** Opens a planned meal's recipe. */
  onViewRecipe?: (recipeId: string) => void
  /** Opens a course's recipe, for one made from a recipe. */
  onViewCourse?: (side: SlotSide) => void
  onEditSchedule?: () => void
  /** Opens the form that adds cooking that is not a meal to this day. */
  onAddAlsoMaking?: () => void
  /** What the chosen person eats away from home this day, added to the day's totals. */
  awayTotal?: { calories: number; protein: number; fat: number; carbs: number }
  /** Shown under the meals: the "eating out" entries and their form. */
  footer?: React.ReactNode
  /** Shown on a meal the chosen person is not eating. */
  absentLabel?: string
  /** Moving a meal by tapping (phones cannot drag): starts the move from this meal */
  onMoveSlot?: (slot: SlotWithMeal) => void
  /** The meal being moved, if any: every other slot offers to take it */
  movingSlotId?: string | null
  onMoveHere?: (dayIndex: number, slotName: string, currentSlot: SlotWithMeal | null) => void
}

/** Where a meal being moved can go: "Move here" on an empty slot, "Swap with this" on a meal. */
function MoveHereButton({ occupied, onClick }: { occupied: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn btn-sm w-full mb-1"
      data-testid="move-here"
    >
      {occupied ? 'Swap with this' : 'Move here'}
    </button>
  )
}

/**
 * Single day card with slot list, nutrition total, and progress rings.
 */
export function DayCard({
  dayIndex,
  weekStart,
  slotNames = DEFAULT_SLOTS,
  slots,
  memberTarget,
  currentUserId,
  slotSuggestions,
  eatersBySlotId,
  slotSides,
  onAssignSlot,
  onClearSlot,
  onSwapSlot,
  onLogSlot,
  onToggleLock,
  onSuggestAlternative,
  pendingDropSlotKey,
  onDropSwap,
  onDropReplace,
  onDropCancel,
  slotViolations,
  slotSchedules,
  slotTooltips,
  slotFreezerFriendly,
  onCookSlot,
  onViewRecipe,
  onViewCourse,
  onEditSchedule,
  onAddAlsoMaking,
  awayTotal,
  footer,
  absentLabel,
  onMoveSlot,
  movingSlotId,
  onMoveHere,
}: DayCardProps) {
  const weekStartDate = new Date(weekStart + 'T00:00:00Z')
  const dayDate = new Date(weekStartDate)
  dayDate.setUTCDate(weekStartDate.getUTCDate() + dayIndex)

  const dayName = DAY_NAMES[dayOfWeekFor(weekStart, dayIndex)]
  const dateLabel = dayDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

  const slotMap = new Map<string, SlotWithMeal>()
  for (const s of slots) {
    slotMap.set(s.slot_name, s)
  }

  const customSlots = slots.filter(s => !DEFAULT_SLOTS.includes(s.slot_name as typeof DEFAULT_SLOTS[number]))

  // What the chosen person gets from the day: each meal at their own portion,
  // and nothing from a meal they are not at. With no portions worked out yet
  // (no targets), one serving of each.
  function servingsOf(slotName: string): number {
    const result = slotSuggestions?.get(slotName)
    if (!result) return 1
    return result.suggestions.find(s => s.memberId === currentUserId)?.servings ?? 0
  }

  // A meal not shown (a past day's snack, with snacks off) is not in the day's total
  const filledSlots = slots.filter(s => s.meals !== null && (slotNames.includes(s.slot_name as DefaultSlotName) || customSlots.includes(s)))
  const dayTotal = calcDayNutrition([
    ...filledSlots.map(s => {
      const one = slotNutrition(s)
      const servings = servingsOf(s.slot_name)
      return { calories: one.calories * servings, protein: one.protein * servings, fat: one.fat * servings, carbs: one.carbs * servings }
    }),
    ...(awayTotal ? [awayTotal] : []),
  ])

  function getSuggestedServings(slotName: string): number | undefined {
    if (!currentUserId || !slotSuggestions) return undefined
    const result = slotSuggestions.get(slotName)
    if (!result) return undefined
    const suggestion = result.suggestions.find(s => s.memberId === currentUserId)
    return suggestion?.servings
  }

  return (
    <div className="rounded-[--radius-card] border border-accent/30 bg-surface shadow-sm p-4 font-sans">
      {/* Day header */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <span className="text-base font-semibold text-text">{dayName}</span>
          <span className="ml-2 text-sm text-text/50">{dateLabel}</span>
          {onEditSchedule && (
            <button
              type="button"
              onClick={onEditSchedule}
              aria-label={`Edit who's around on ${dayName} ${dateLabel}`}
              title="Who's around this day?"
              className="ml-2 text-xs text-text/40 hover:text-primary transition-colors underline decoration-dotted underline-offset-2"
            >
              schedule
            </button>
          )}
          {onEditSchedule && onAddAlsoMaking && <span className="ml-2 text-xs text-text/30" aria-hidden="true">·</span>}
          {onAddAlsoMaking && (
            <button
              type="button"
              onClick={onAddAlsoMaking}
              aria-label={`Add something to make on ${dayName} ${dateLabel}`}
              title="Add something to make: sauce, bread, baking"
              className="ml-2 text-xs text-text/40 hover:text-primary transition-colors underline decoration-dotted underline-offset-2"
            >
              + make
            </button>
          )}
        </div>
        <div className="text-sm font-medium text-text/70">
          {Math.round(dayTotal.calories)} kcal
        </div>
      </div>

      {/* Slots */}
      <div className="flex flex-col gap-2">
        {slotNames.map((slotName) => {
          const s = slotMap.get(slotName) ?? null
          const dropKey = `${dayIndex}:${slotName}`
          return (
            <DroppableSlot key={slotName} dayIndex={dayIndex} slotName={slotName} currentSlot={s}>
              {movingSlotId && onMoveHere && s?.id !== movingSlotId && !s?.is_locked && (
                <MoveHereButton occupied={!!s?.meal_id} onClick={() => onMoveHere(dayIndex, slotName, s)} />
              )}
              <SlotCard
                slotName={slotName}
                dayIndex={dayIndex}
                slot={s}
                suggestions={slotSuggestions?.get(slotName) ?? null}
                sides={slotSides?.filter(side => side.slot_name === slotName)}
                onViewCourse={onViewCourse}
                eaters={s ? eatersBySlotId?.get(s.id) : undefined}
                currentUserId={currentUserId}
                absentLabel={absentLabel}
                memberTarget={memberTarget}
                onAssign={() => onAssignSlot(slotName)}
                onClear={() => {
                  if (s) onClearSlot(s.id)
                }}
                onSwap={() => onSwapSlot(slotName)}
                onLog={s?.meals && onLogSlot
                  ? () => onLogSlot(s, getSuggestedServings(slotName))
                  : undefined}
                onSuggestAlternative={s?.meals && s.leftover_of_day == null && onSuggestAlternative
                  ? () => onSuggestAlternative(slotName)
                  : undefined}
                isLocked={s?.is_locked}
                onToggleLock={s && onToggleLock ? () => onToggleLock(s.id, !s.is_locked) : undefined}
                violationCount={slotViolations?.get(slotName)?.count}
                hasAllergyViolation={slotViolations?.get(slotName)?.hasAllergy}
                scheduleStatus={slotSchedules?.get(slotName) ?? undefined}
                scheduleTooltip={slotTooltips?.get(slotName) ?? undefined}
                isFreezerFriendly={slotFreezerFriendly?.get(slotName) ?? false}
                onCook={s?.meal_id && onCookSlot ? () => onCookSlot(s!.id, s!.meal_id!) : undefined}
                onView={slotRecipeId(s) && onViewRecipe ? () => onViewRecipe(slotRecipeId(s)!) : undefined}
                onMove={s?.meal_id && !s.is_locked && onMoveSlot ? () => onMoveSlot(s) : undefined}
              />
              {pendingDropSlotKey === dropKey && onDropSwap && onDropReplace && onDropCancel && (
                <DropActionMenu onSwap={onDropSwap} onReplace={onDropReplace} onCancel={onDropCancel} />
              )}
            </DroppableSlot>
          )
        })}

        {/* Custom slots */}
        {customSlots.map(s => {
          const dropKey = `${dayIndex}:${s.slot_name}`
          return (
            <DroppableSlot key={s.id} dayIndex={dayIndex} slotName={s.slot_name} currentSlot={s}>
              {movingSlotId && onMoveHere && s.id !== movingSlotId && !s.is_locked && (
                <MoveHereButton occupied={!!s.meal_id} onClick={() => onMoveHere(dayIndex, s.slot_name, s)} />
              )}
              <SlotCard
                slotName={s.slot_name}
                slot={s}
                suggestions={slotSuggestions?.get(s.slot_name) ?? null}
                sides={slotSides?.filter(side => side.slot_name === s.slot_name)}
                onViewCourse={onViewCourse}
                eaters={eatersBySlotId?.get(s.id)}
                currentUserId={currentUserId}
                absentLabel={absentLabel}
                memberTarget={memberTarget}
                onAssign={() => onAssignSlot(s.slot_name)}
                onClear={() => onClearSlot(s.id)}
                onSwap={() => onSwapSlot(s.slot_name)}
                onLog={s.meals && onLogSlot
                  ? () => onLogSlot(s, getSuggestedServings(s.slot_name))
                  : undefined}
                onSuggestAlternative={s.meals && s.leftover_of_day == null && onSuggestAlternative
                  ? () => onSuggestAlternative(s.slot_name)
                  : undefined}
                isLocked={s.is_locked}
                onToggleLock={onToggleLock ? () => onToggleLock(s.id, !s.is_locked) : undefined}
                violationCount={slotViolations?.get(s.slot_name)?.count}
                hasAllergyViolation={slotViolations?.get(s.slot_name)?.hasAllergy}
                scheduleStatus={slotSchedules?.get(s.slot_name) ?? undefined}
                scheduleTooltip={slotTooltips?.get(s.slot_name) ?? undefined}
                isFreezerFriendly={slotFreezerFriendly?.get(s.slot_name) ?? false}
                onCook={s.meal_id && onCookSlot ? () => onCookSlot(s.id, s.meal_id!) : undefined}
                onView={slotRecipeId(s) && onViewRecipe ? () => onViewRecipe(slotRecipeId(s)!) : undefined}
                onMove={s?.meal_id && !s.is_locked && onMoveSlot ? () => onMoveSlot(s) : undefined}
              />
              {pendingDropSlotKey === dropKey && onDropSwap && onDropReplace && onDropCancel && (
                <DropActionMenu onSwap={onDropSwap} onReplace={onDropReplace} onCancel={onDropCancel} />
              )}
            </DroppableSlot>
          )
        })}
      </div>

      {footer}

      {/* Day nutrition bar */}
      <div className="mt-4 pt-3 border-t border-accent/20">
        <div className="flex items-center justify-around">
          <div className="flex flex-col items-center gap-0.5">
            <ProgressRing value={dayTotal.calories} target={memberTarget?.calories ?? 0} size={44} strokeWidth={4} color="#A8C5A0" showValue />
            <span className="text-[10px] text-text/50">E</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <ProgressRing value={dayTotal.protein} target={memberTarget?.protein_g ?? 0} size={36} strokeWidth={4} color="#93C5FD" showValue />
            <span className="text-[10px] text-text/50">P</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <ProgressRing value={dayTotal.carbs} target={memberTarget?.carbs_g ?? 0} size={36} strokeWidth={4} color="#FCD34D" showValue />
            <span className="text-[10px] text-text/50">C</span>
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <ProgressRing value={dayTotal.fat} target={memberTarget?.fat_g ?? 0} size={36} strokeWidth={4} color="#F9A8D4" showValue />
            <span className="text-[10px] text-text/50">F</span>
          </div>
        </div>
      </div>
    </div>
  )
}
