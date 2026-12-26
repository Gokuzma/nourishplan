import { EaterDots } from './EaterDots'
import type { MemberPortion } from '../../hooks/useNutritionGaps'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { Icon } from '../Icon'
import { Chip } from '../editorial'
import { calcIngredientNutrition, calcMealNutrition } from '../../utils/nutrition'
import { DropActionMenu } from './DropActionMenu'
import { FreezerPortions } from './FreezerPortions'
import { HouseFoodNutrition } from './HouseFoodNutrition'
import { familyServings } from '../../utils/portionShares'
import { slotFillLabels } from '../../utils/slotFill'
import { isOpenSlot, leftoverLink } from '../../utils/slotStates'
import type { SlotWithMeal } from '../../hooks/useMealPlan'
import { SideWho } from './SideWho'
import { SideName } from './SideAmount'
import { GuestTag } from './GuestTag'
import type { SlotSide } from '../../hooks/useSlotSides'
import type { ScheduleStatus } from '../../types/database'

interface PlanCellProps {
  dayIndex: number
  slotName: string
  slot: SlotWithMeal | null
  isToday: boolean
  isLocked: boolean
  scheduleStatus?: ScheduleStatus
  scheduleTooltip?: string
  violationCount?: number
  hasAllergyViolation?: boolean
  isFreezerFriendly?: boolean
  /** The picked person's share of this meal, in servings. */
  portion?: { name: string; servings: number; familyServing?: number | null }
  /** The people eating this meal. */
  eaters?: { id: string; name: string }[]
  /** Who is down to have the meal and how many servings each (a food from the house shows and changes them). */
  portions?: MemberPortion[]
  pendingDrop: boolean
  onAssign: () => void
  onSwap: () => void
  onClear: () => void
  onToggleLock: () => void
  /** Sets the extra servings this meal makes for the freezer; given for a cooked meal. */
  onSetFreezerPortions?: (portions: number) => void
  /** Opens the recipe this meal was planned from. */
  onView?: () => void
  /** What was added to go with this meal (a side dish, a dessert). */
  sides?: SlotSide[]
  /** Opens a course's recipe on the plan, where it can be changed for this week. */
  onViewCourse?: (side: SlotSide) => void
  /** Opens the form that adds something to go with this meal. */
  onAddSide?: () => void
  onRemoveSide?: (sideId: string) => void
  onDropSwap: () => void
  onDropReplace: () => void
  onDropCancel: () => void
}

function calcSlotKcal(slot: SlotWithMeal | null): number {
  const meal = slot?.meals
  if (!meal || !meal.meal_items.length) return 0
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
  return calcMealNutrition(items).calories
}

function ScheduleChip({ status, tooltip }: { status: ScheduleStatus; tooltip?: string }) {
  const aria = `Schedule: ${status}`
  if (status === 'batch') return <Chip kind="plum" ariaLabel={aria} title={tooltip ?? 'Batch cooking — extra for later meals'}>BATCH</Chip>
  if (status === 'consume') return <Chip kind="butter" ariaLabel={aria} title={tooltip ?? 'Eat — leftovers or already-made food, no cooking'}>EAT</Chip>
  if (status === 'quick') return <Chip kind="chart" ariaLabel={aria} title={tooltip ?? 'Quick meal only'}>&lt;20 MIN</Chip>
  if (status === 'packed') return <Chip kind="leaf" ariaLabel={aria} title={tooltip ?? 'Packed — eating away, taking a meal from home'}>PACKED</Chip>
  if (status === 'away') return <Chip kind="sky" ariaLabel={aria} title={tooltip ?? 'Away — no food needed from home'}>AWAY</Chip>
  return null
}

/**
 * Single cell in the desktop 7×4 .plan-grid. Editorial slot view —
 * serif title, mono kcal, optional schedule chip + lock badge.
 * Drag-and-drop wired via dnd-kit (matches SlotCard's pattern).
 * Click occupied → swap; click empty → assign.
 */
export function PlanCell({
  dayIndex,
  slotName,
  slot,
  isToday,
  isLocked,
  scheduleStatus,
  scheduleTooltip,
  violationCount,
  hasAllergyViolation,
  isFreezerFriendly,
  portion,
  eaters,
  portions,
  pendingDrop,
  onAssign,
  onSwap,
  onClear,
  onToggleLock,
  onSetFreezerPortions,
  onView,
  sides,
  onViewCourse,
  onAddSide,
  onRemoveSide,
  onDropSwap,
  onDropReplace,
  onDropCancel,
}: PlanCellProps) {
  const [hovered, setHovered] = useState(false)

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop-${dayIndex}-${slotName}`,
    data: { dayIndex, slotName, currentSlot: slot },
  })

  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: `slot-${slot?.id ?? `empty-${dayIndex}-${slotName}`}`,
    data: { slot },
    disabled: !slot?.meal_id,
  })

  const kcal = calcSlotKcal(slot)
  const occupied = slot?.meal_id != null && slot?.meals != null
  const houseFoodItem = slot?.meals?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  const fillLabels = occupied ? slotFillLabels(slot) : []
  // Held by hand with no meal in it: left open, or leftovers of a meal not planned yet
  const heldOpen = !occupied && isOpenSlot(slot)
  const heldLeftover = !occupied && !heldOpen && leftoverLink(slot) !== null
  // What the open meal should give: the range across the people eating it
  const openKcals = heldOpen ? (slot?.open_targets ?? []).map(t => Math.round(t.calories ?? 0)) : []
  const openAim = openKcals.length === 0
    ? 'nothing planned or bought'
    : Math.min(...openKcals) === Math.max(...openKcals)
      ? `aim ~${openKcals[0]} kcal a person`
      : `aim ${Math.min(...openKcals)}–${Math.max(...openKcals)} kcal a person`
  const openDetail = (slot?.open_targets ?? []).map(t => `${t.memberName}: ${Math.round(t.calories ?? 0)} kcal`).join(', ')

  return (
    <div
      ref={setDropRef}
      className={`gcell ${isToday ? 'today-col' : ''}`}
      style={{
        background: isOver ? 'rgba(217, 232, 90, 0.12)' : undefined,
        outline: isOver ? '1px solid var(--chartreuse)' : undefined,
        outlineOffset: '-2px',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {occupied ? (
        <div
          ref={setDragRef}
          {...attributes}
          {...listeners}
          className="slot"
          style={{ opacity: isDragging ? 0.4 : 1 }}
          onDoubleClick={onSwap}
          title={scheduleTooltip}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 4 }}>
            <button
              type="button"
              onClick={onSwap}
              className="slot-title"
              style={{ background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer', flex: 1, minWidth: 0 }}
              aria-label={`Change ${slot.meals!.name}`}
            >
              <span style={{ display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }}>
                {slot.meals!.name}
              </span>
            </button>
            {/* A quick second tap on + must not open the meal picker */}
            {onAddSide && (
              <button
                type="button"
                onClick={onAddSide}
                onDoubleClick={e => e.stopPropagation()}
                style={{ background: 'none', border: 0, padding: '0 2px', color: 'var(--ink-soft)', font: 'inherit', fontSize: 13, lineHeight: 1, cursor: 'pointer', opacity: 0.7 }}
                aria-label="Add something to go with this meal"
                title="Add something to go with this meal"
              >
                +
              </button>
            )}
            {(hovered || isLocked) && (
              <button
                type="button"
                onClick={onToggleLock}
                style={{
                  background: isLocked ? 'var(--tomato)' : 'none',
                  border: 0,
                  borderRadius: 3,
                  padding: 3,
                  color: isLocked ? 'var(--on-accent)' : 'var(--ink-soft)',
                  cursor: 'pointer',
                  lineHeight: 0,
                }}
                aria-label={isLocked ? 'Unlock slot' : 'Lock slot'}
                aria-pressed={isLocked}
                title={isLocked ? 'Locked: Generate keeps this meal. Click to unlock.' : 'Lock this meal so Generate keeps it'}
              >
                <Icon name={isLocked ? 'lock' : 'unlock'} size={13} />
              </button>
            )}
          </div>
          {sides && sides.length > 0 && (
            <div data-testid="cell-sides" onDoubleClick={e => e.stopPropagation()}>
              {sides.map(side => (
                <div key={side.id} className="slot-meta">
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <span
                    style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={`${side.description}: ${Math.round(side.calories)} kcal a serving`}
                  >
                    +{' '}
                    {side.recipe_id && onViewCourse
                      ? <button type="button" onClick={() => onViewCourse(side)} style={{ color: 'inherit', textDecoration: 'underline', background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', textAlign: 'left' }}>{side.description}</button>
                      : side.recipe_id
                      ? <Link to={`/recipes/${side.recipe_id}`} style={{ color: 'inherit', textDecoration: 'underline' }}>{side.description}</Link>
                      : <SideName side={side} eaterIds={(eaters ?? []).map(eater => eater.id)} />}
                  </span>
                  {onRemoveSide && (
                    <button
                      type="button"
                      onClick={() => onRemoveSide(side.id)}
                      style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink-soft)', font: 'inherit', lineHeight: 1, cursor: 'pointer' }}
                      aria-label={`Remove ${side.description}`}
                      title="Remove"
                    >
                      &times;
                    </button>
                  )}
                  </div>
                  {/* Who has it, on a line of its own so a narrow cell never cuts it off */}
                  {eaters && <SideWho side={side} eaters={eaters} compact />}
                </div>
              ))}
            </div>
          )}
          <div className="slot-meta tnum">
            {Math.round(kcal)} kcal
            {isFreezerFriendly && <span style={{ marginLeft: 6, color: 'var(--sky)' }} title="Freezer-friendly">❄</span>}
            {onView && (
              <button
                type="button"
                onClick={onView}
                style={{ marginLeft: 8, background: 'none', border: 0, padding: 0, color: 'var(--ink-dim)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
                aria-label={`View recipe for ${slot.meals!.name}`}
              >
                view recipe
              </button>
            )}
            {!onView && houseFoodItem && <HouseFoodNutrition item={houseFoodItem} name={slot.meals!.name} slot={slot} plannedServings={eaters?.length} eaters={portions} />}
          </div>
          {eaters && eaters.length > 0 && (
            <div style={{ marginTop: 3 }}><EaterDots eaters={eaters} /></div>
          )}
          {portion && (
            <div className="slot-meta tnum" data-testid="cell-portion">
              {portion.servings > 0
                ? `${portion.name}: ${familyServings(portion.servings, portion.familyServing)} serv = ${Math.round(kcal * portion.servings)} kcal`
                : `${portion.name}: away for this meal`}
            </div>
          )}
          <GuestTag dayIndex={dayIndex} slotName={slotName} className="slot-meta" style={{ display: 'block', fontWeight: 600 }} />
          {(fillLabels.length > 0 || (scheduleStatus && scheduleStatus !== 'prep')) && (
            <div className="slot-tags">
              {fillLabels.map(l => (
                <Chip key={l.text} kind="butter" ariaLabel={l.tooltip} title={l.tooltip}>{l.text.toUpperCase()}</Chip>
              ))}
              {scheduleStatus && scheduleStatus !== 'prep' && !(scheduleStatus === 'consume' && fillLabels.length > 0) && (
                <ScheduleChip status={scheduleStatus} tooltip={scheduleTooltip} />
              )}
            </div>
          )}
          {/* The link to start making extra shows on hover; once set, the number stays in view.
              A quick second tap on − or + must not open the meal picker. */}
          {onSetFreezerPortions && ((slot.freezer_portions ?? 0) > 0 || hovered) && (
            <div style={{ marginTop: 5 }} onDoubleClick={e => e.stopPropagation()}>
              <FreezerPortions portions={slot.freezer_portions ?? 0} onChange={onSetFreezerPortions} />
            </div>
          )}
          {violationCount != null && violationCount > 0 && (
            <div style={{ marginTop: 4 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 9,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: hasAllergyViolation ? 'var(--tomato)' : 'var(--butter)',
                  fontWeight: 600,
                }}
                title={hasAllergyViolation ? 'Contains allergen' : 'Conflicts with restrictions'}
              >
                ⚠ {violationCount}
              </span>
            </div>
          )}
          {hovered && !isLocked && (
            <button
              type="button"
              onClick={onClear}
              style={{
                position: 'absolute',
                bottom: 4,
                right: 4,
                background: 'none',
                border: 0,
                padding: 2,
                color: 'var(--ink-soft)',
                cursor: 'pointer',
                lineHeight: 0,
                opacity: 0.7,
              }}
              aria-label="Clear slot"
              title="Clear"
            >
              <Icon name="x" size={11} />
            </button>
          )}
        </div>
      ) : heldOpen || heldLeftover ? (
        <div className="slot" data-testid={heldOpen ? 'open-slot' : 'leftover-slot'}>
          <button
            type="button"
            onClick={onAssign}
            className="slot-title"
            style={{ background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', fontStyle: 'italic', textAlign: 'left', cursor: 'pointer' }}
            aria-label={`Choose a meal for ${slotName}`}
          >
            {heldOpen ? 'Decide on the day' : 'Leftovers'}
          </button>
          <div className="slot-meta tnum" title={heldOpen ? openDetail : undefined}>
            {heldOpen ? openAim : `${slot?.fill_note ?? ''} · not planned yet`}
          </div>
          <GuestTag dayIndex={dayIndex} slotName={slotName} className="slot-meta" style={{ display: 'block', fontWeight: 600 }} />
          <div className="slot-tags">
            <Chip kind="butter" ariaLabel="Kept when the plan is generated" title="Kept when the plan is generated">{heldOpen ? 'OPEN' : 'LEFTOVERS'}</Chip>
          </div>
          {hovered && (
            <button
              type="button"
              onClick={onClear}
              style={{ position: 'absolute', bottom: 4, right: 4, background: 'none', border: 0, padding: 2, color: 'var(--ink-soft)', cursor: 'pointer', lineHeight: 0, opacity: 0.7 }}
              aria-label="Clear slot"
              title="Clear"
            >
              <Icon name="x" size={11} />
            </button>
          )}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onAssign}
            className="slot empty"
            style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', width: '100%' }}
            aria-label={`Add meal to ${slotName}`}
          >
            add
          </button>
          <GuestTag dayIndex={dayIndex} slotName={slotName} className="slot-meta" style={{ display: 'block', fontWeight: 600 }} />
          {scheduleStatus && scheduleStatus !== 'prep' && (
            <div className="slot-tags" style={{ marginTop: 4 }}>
              <ScheduleChip status={scheduleStatus} tooltip={scheduleTooltip} />
            </div>
          )}
        </>
      )}

      {pendingDrop && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 30 }}>
          <DropActionMenu onSwap={onDropSwap} onReplace={onDropReplace} onCancel={onDropCancel} />
        </div>
      )}
    </div>
  )
}
