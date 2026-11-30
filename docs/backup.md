# Backups and reverting

The Supabase project has no automatic backups (free plan, no point-in-time
recovery). Take a restore point before any change that alters or rewrites data.

## Take a restore point

1. Tag the live commit and push the tag: `git tag -a backup-YYYY-MM-DD <commit> -m "..." && git push origin backup-YYYY-MM-DD`.
2. Note the live Vercel deployment: `npx vercel inspect nourishplan.gregok.ca`.
3. Dump the data to a folder **outside the repo**, then check it:

   ```
   node scripts/backup-db.mjs dump   C:/Claude/nourishplan-backups/YYYY-MM-DD
   node scripts/backup-db.mjs verify C:/Claude/nourishplan-backups/YYYY-MM-DD
   ```

   `dump` writes one JSON file per table (every `public` table plus
   `auth.users` and `auth.identities`) and a `manifest.json` with row counts
   and the commit. `verify` loads the dump into a temporary side schema,
   compares every row with the live table and drops the schema. Each table is
   read in its own query, so dump when nobody is using the app.

On Windows, limit the backup folder to your own account (done once for
`C:\Claude\nourishplan-backups`; new dumps inside it inherit this):
`icacls "C:\Claude\nourishplan-backups" /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F" /T`

The dump holds every household's real data and login records. It never goes in
git, and its contents are not to be read or printed (L-062): the script prints
row counts only.

## Revert

- **Site:** `npx vercel rollback <deployment-url>`.
- **Edge functions:** check out the tag and redeploy each function changed since.
- **Database structure:** migrations only go forward. Write a new migration that undoes the change.
- **Data:** `node scripts/backup-db.mjs load <dir> restore_YYYYMMDD` loads the
  dump into a side schema (tables named `public__recipes`, `auth__users`, …)
  without touching live tables. Copy back what is needed with SQL written for
  the incident, for example
  `update public.recipes r set servings = b.servings from restore_YYYYMMDD.public__recipes b where b.id = r.id`,
  then `drop schema restore_YYYYMMDD cascade`. The side schema is not exposed
  through the API.

Not covered: file storage (one object at the time of writing) and auth tables
other than users and identities (sessions and tokens; people sign in again).

## Restore points

| Date | Tag | Commit | Vercel deployment | Data dump |
|---|---|---|---|---|
| 2026-11-30 | `backup-2026-11-30` | `e4cebce` | `nourishplan-5l1bvl0mb-gokuzmas-projects.vercel.app` | `C:\Claude\nourishplan-backups\2026-11-30` (35 tables, 7,563 rows, verified against live) |
| 2026-11-30, before `next` went live | `backup-2026-11-30-golive` | `6be270d` | `nourishplan-eyposte0l-gokuzmas-projects.vercel.app` | `C:\Claude\nourishplan-backups\2026-11-30-golive` (35 tables, 10,784 rows) |
