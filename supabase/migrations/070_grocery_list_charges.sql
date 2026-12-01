-- 070: fees, tax and discounts as separate lines on a list, each with its
-- store, so two orders in one week (Superstore and Costco on Instacart) keep
-- their own amounts. Replaces the single amounts of migrations 063, 068, 069,
-- whose values are copied over; those columns are left in place, unused.

create table public.grocery_list_charges (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.grocery_lists(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('fees', 'tax', 'discount')),
  store text check (store is null or char_length(store) <= 60),
  amount numeric not null check (amount > 0 and amount < 100000),
  label text check (label is null or char_length(label) <= 80),
  created_at timestamptz not null default now()
);

create index grocery_list_charges_list_id_idx on public.grocery_list_charges (list_id);
create index grocery_list_charges_household_id_idx on public.grocery_list_charges (household_id);

alter table public.grocery_list_charges enable row level security;

create policy "household members read grocery_list_charges"
  on public.grocery_list_charges for select to authenticated
  using (household_id = (select get_user_household_id()));

-- A line can only be put on a list of the member's own household
create policy "household members insert grocery_list_charges"
  on public.grocery_list_charges for insert to authenticated
  with check (
    household_id = (select get_user_household_id())
    and exists (
      select 1 from public.grocery_lists l
      where l.id = list_id and l.household_id = (select get_user_household_id())
    )
  );

create policy "household members update grocery_list_charges"
  on public.grocery_list_charges for update to authenticated
  using (household_id = (select get_user_household_id()))
  with check (
    household_id = (select get_user_household_id())
    and exists (
      select 1 from public.grocery_lists l
      where l.id = list_id and l.household_id = (select get_user_household_id())
    )
  );

create policy "household members delete grocery_list_charges"
  on public.grocery_list_charges for delete to authenticated
  using (household_id = (select get_user_household_id()));

insert into public.grocery_list_charges (list_id, household_id, kind, amount, label)
select id, household_id, 'fees', fees_amount, fees_label from public.grocery_lists where fees_amount > 0
union all
select id, household_id, 'tax', tax_amount, tax_label from public.grocery_lists where tax_amount > 0
union all
select id, household_id, 'discount', discount_amount, discount_label from public.grocery_lists where discount_amount > 0;
