-- 088: "Mark as cooked" can be undone. The cook's spend row keeps what was
-- taken out of the inventory (item and amount, in the item's unit), and a
-- household member may update or delete a cook row of their household.
-- Grocery spend rows stay insert-only.

alter table public.spend_logs add column deductions jsonb;

create policy "household members update cook spend_logs"
  on public.spend_logs for update to authenticated
  using (
    source = 'cook'
    and household_id in (
      select household_id from public.household_members
      where user_id = (select auth.uid())
    )
  )
  with check (
    source = 'cook'
    and household_id in (
      select household_id from public.household_members
      where user_id = (select auth.uid())
    )
  );

create policy "household members delete cook spend_logs"
  on public.spend_logs for delete to authenticated
  using (
    source = 'cook'
    and household_id in (
      select household_id from public.household_members
      where user_id = (select auth.uid())
    )
  );
