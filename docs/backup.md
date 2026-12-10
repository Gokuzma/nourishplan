# Backups and reverting

The Supabase project has no automatic backups (free plan, no point-in-time
recovery). A copy of the data is taken every night on the Mac (below). Still
take a restore point before any change that alters or rewrites data.

## Nightly copy (Mac, since 2026-12-10)

A launch agent, `~/Library/LaunchAgents/ca.gregok.nourishplan.backup.plist`,
runs `node scripts/backup-db.mjs nightly ~/NourishPlan(Mac)/nourishplan-backups --catch-up`
at 3:00 and at login. It dumps into a folder named for the date and keeps the
newest 14; `--catch-up` skips the run when today's copy is already there.
If the Mac is asleep at 3:00 it runs on waking; if it was off, the copy is
taken at the next login. The folder is readable by the Mac account only (mode 700).

Each night also writes `nourishplan-<date>.json.gz` to iCloud Drive, folder
`NourishPlan Backups` (newest 14 kept): the app's tables without the login
records, so losing the Mac does not lose every copy. To use one, turn it back
into a dump folder, then `load` or `verify` it as below:
`node scripts/backup-db.mjs unpack <file.json.gz> <empty dir>`. Without the
login records, households re-attach to their people by user id, which stays
the same as long as the accounts themselves were not deleted.

- Did it run? `tail ~/NourishPlan\(Mac\)/nourishplan-backups/backup.log`
  (one `ok` or `FAILED` line a night; a failure also shows a notification).
- Run it now: `launchctl kickstart gui/$(id -u)/ca.gregok.nourishplan.backup`.
- Stop it: `launchctl bootout gui/$(id -u)/ca.gregok.nourishplan.backup`.
- Check a copy loads back: `node scripts/backup-db.mjs verify <folder>`
  (done for the first one: every table loaded back and matched live, except one
  sign-in time that changed after the copy was taken; and for the first iCloud
  copy, unpacked: every table matched).

The full copies stay on this Mac only, since they include login records.
Supabase's Pro plan (daily backups kept 7 days, restored from the dashboard)
would cover the times the Mac is off for days; it is a paid upgrade.

## Take a restore point

1. Tag the live commit and push the tag: `git tag -a backup-YYYY-MM-DD <commit> -m "..." && git push origin backup-YYYY-MM-DD`.
2. Note the live Vercel deployment: `npx vercel inspect nourishplan.gregok.ca`.
3. Dump the data to a folder **outside the repo**, then check it:

   ```
   node scripts/backup-db.mjs dump   ~/NourishPlan\(Mac\)/nourishplan-backups/restore-YYYY-MM-DD
   node scripts/backup-db.mjs verify ~/NourishPlan\(Mac\)/nourishplan-backups/restore-YYYY-MM-DD
   ```

   `dump` writes one JSON file per table (every `public` table plus
   `auth.users` and `auth.identities`) and a `manifest.json` with row counts
   and the commit. `verify` loads the dump into a temporary side schema,
   compares every row with the live table and drops the schema. Each table is
   read in its own query, so dump when nobody is using the app. The management
   API limits how many queries a minute it takes: the script waits and retries.
   A restore point folder is not named like a date, so the nightly clean-up
   leaves it alone.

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
