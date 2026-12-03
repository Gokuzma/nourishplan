-- 112: a shopping entry recorded by mistake (the wrong butter ticked off) can
-- be taken off the week's spend by a member of the household it belongs to.
-- Mirrors the rule for cooked entries in 088; other households' rows and
-- other kinds of spend are not touched by it.

create policy "household members delete grocery spend_logs"
  on public.spend_logs for delete to authenticated
  using (
    source = 'grocery'
    and household_id in (
      select household_id from public.household_members
      where user_id = (select auth.uid())
    )
  );
