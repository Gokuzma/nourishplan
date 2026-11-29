-- 046: 'packed' schedule status (eating away from home, taking a meal along)
-- + what the planner packs for those members on a plan slot

alter table public.member_schedule_slots
  drop constraint member_schedule_slots_status_check;
alter table public.member_schedule_slots
  add constraint member_schedule_slots_status_check
  check (status in ('prep', 'batch', 'consume', 'quick', 'packed', 'away'));

alter table public.member_schedule_exceptions
  drop constraint member_schedule_exceptions_status_check;
alter table public.member_schedule_exceptions
  add constraint member_schedule_exceptions_status_check
  check (status in ('prep', 'batch', 'consume', 'quick', 'packed', 'away'));

alter table public.meal_plan_slots
  add column packed_source text check (packed_source in ('leftover', 'ready_meal', 'none')),
  add column packed_for text check (char_length(packed_for) <= 120),
  add column packed_note text check (char_length(packed_note) <= 200);
