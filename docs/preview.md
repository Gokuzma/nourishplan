# Trying changes before they go live (the `next` branch)

Bigger changes are built on the `next` branch and tried at
**https://nourishplan-next.gregok.ca** before they are merged to `main`.

The preview address opens only in a browser that is signed in to the Vercel
account that owns the project (it redirects to the Vercel login otherwise).
That is the project's deployment protection; changing it is the account
owner's decision. Without it, try the branch on this computer:
`VITE_PLAN_FN=generate-plan-next npx vite --port 5199`, then open
http://localhost:5199.

## What is separate and what is shared

| | Live site | Preview |
|---|---|---|
| Address | nourishplan.gregok.ca | nourishplan-next.gregok.ca |
| App code | `main` | `next` |
| Planner function | `generate-plan` | `generate-plan-next` (same code as the branch's `generate-plan`) |
| Database, logins, other functions | shared | shared |

The preview signs in with the same accounts and reads and writes the **same
data**. A plan changed in the preview is changed on the live site too. So:

- Database changes must be add-only, and their migration file is committed to
  `main` first (then `db push`), so `main` never misses a migration.
- Every row the preview can write must be something the live code copes with.
- Planner runs from the preview count towards the same 10 a day.

## Rules while on `next`

- Never run `vercel deploy --prod` or `supabase functions deploy generate-plan`
  from a `next` checkout: both ship the branch to the live site.
- Deploy the preview planner: `npx supabase functions deploy generate-plan-next --project-ref qyablbzodmftobjslgri --no-verify-jwt --yes`
- Deploy the preview site: `git push origin next` (Vercel builds the branch and
  the preview address follows it). `npx vercel deploy --yes` also makes a
  preview build, at a `*.vercel.app` address that needs a Vercel login.

## How it is wired

- `supabase/functions/generate-plan-next/index.ts` is one line importing
  `../generate-plan/index.ts`.
- The app calls the function named by `VITE_PLAN_FN` (default `generate-plan`),
  see `src/hooks/usePlanGeneration.ts`.
- Vercel: the `VITE_*` build variables exist for "Preview (next)" with
  `VITE_PLAN_FN=generate-plan-next`; the domain `nourishplan-next.gregok.ca` is
  assigned to the git branch `next`. The project's protection covers every
  deployment except the production domains, so this address needs the Vercel
  login like any other preview (L-075).

## Going live

1. Merge `next` into `main`, run the tests, then the usual deploy: push `main`,
   `npx vercel deploy --prod --yes`, and
   `npx supabase functions deploy generate-plan --project-ref qyablbzodmftobjslgri --no-verify-jwt --yes`.
2. Unlock any empty locked slot that is neither open nor linked (the old live
   code left one behind whenever a locked meal was removed):
   `update public.meal_plan_slots set is_locked = false where is_locked and meal_id is null and not is_placeholder and leftover_of_day is null;`
3. Leave `generate-plan-next` and the preview address in place for the next round.

## Taking the preview down

`npx vercel domains rm nourishplan-next.gregok.ca`, remove the four
"Preview (next)" variables with `npx vercel env rm <name> preview next`, and
`npx supabase functions delete generate-plan-next --project-ref qyablbzodmftobjslgri`.
