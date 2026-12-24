# Deploying to Vercel and Neon

The site is a Next.js app on Vercel with a Neon Postgres database. Development has its own Neon database, `south-glos-aos-league-dev`.

## Environment variables

Set these in Vercel under **Settings > Environment Variables**.

| Variable | Needed | Where it comes from |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon, connection pooling **on** |
| `DATABASE_URL_UNPOOLED` | Yes | Neon, connection pooling **off** |
| `ADMIN_PASSWORD` | Yes | Choose a long password. It's the admin password until it's changed on /admin |
| `SESSION_SECRET` | Yes | At least 32 random characters |
| `CRON_SECRET` | For backups | Random string |
| `BACKUP_BLOB_READ_WRITE_TOKEN` | For backups | Token from a **private** Blob store |
| `BLOB_READ_WRITE_TOKEN` | For screenshots | Token from a **public** Blob store |

Generate a secret with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Vercel hides Production secrets, so they can't be viewed or pulled with `vercel env pull` or `vercel env run`. Those commands fall back to `.env.local`, which is the **dev** database. Get the live connection string from Neon instead.

## First deploy

1. Create the Neon database and the Vercel project, and set the variables above.
2. Apply the schema and load the data, following [Updating the live database](#updating-the-live-database).
3. Deploy `main`.
4. Sign in at `/admin` and check that `/aos/games`, `/aos/stats` and `/spearhead/stats` show data.

## Updating the live database

**If a change includes a new file in `drizzle/`, migrate the live database before merging.** The deployed code expects the new schema as soon as it goes live.

Use `pnpm db:migrate`, **not** `pnpm db:push`. Some migrations move existing data, such as linking games to reference battleplans. `db:push` compares only the schema, so it skips those steps and doesn't record the migration as applied.

Run this in a separate PowerShell window from an up-to-date `main`:

```powershell
git switch main
git pull
pnpm install
$env:DATABASE_URL = (Read-Host "Paste the live connection string").Trim()
```

Paste the Neon string with pooling **off** at the prompt. Then run:

```powershell
$env:DATABASE_URL_UNPOOLED = $env:DATABASE_URL
([uri]$env:DATABASE_URL_UNPOOLED).Host
```

Check that the host is **not** the dev host, which is `PGHOST_UNPOOLED` in `.env.local`. Then run:

```powershell
pnpm db:migrate
pnpm seed
Remove-Item Env:DATABASE_URL, Env:DATABASE_URL_UNPOOLED
```

A production build checks this for you. `pnpm build` runs `scripts/check-migrations.ts` first, and when `VERCEL_ENV` is `production` it stops the build if the live database is missing any migration in `drizzle/`. The site keeps running the previous deployment. Migrate live, then use **Redeploy** on the failed deployment in Vercel. Preview and local builds skip the check.

`pnpm seed` and `pnpm units:sync` end with a line such as `Units matched for 520 of 520 list entries.`. If any are missing, run `pnpm units:sync`. `/admin` shows the same warning.

After the migration that adds planned games (`0007_planned_games`), sign in and set the league code on `/admin`, so players can plan games.

Public pages use a cached copy of the data, so after `pnpm seed` or `pnpm units:sync` against live, sign in and press **Refresh site data** on `/admin`. Otherwise the changes show within an hour.

`pnpm seed` is safe to repeat. It updates reference data and adds new games and lists, and leaves existing ones alone. It also matches every list entry to a unit and works out first appearances, so run it after a migration that adds the unit tables. `pnpm units:sync` does only that step and prints the name review report. **Don't use `pnpm seed --force` on live** unless you mean to replace admin edits with the contents of `data/`.

## Reference data

Handbooks, battleplans and tactic cards change only through `data/gh_battleplans_and_tactics.json`. Update the file, merge it, and run `pnpm seed` against the live database.

## Nightly backups

Vercel Cron calls `/api/cron/backup` at 03:00 UTC. It writes these files to `backups/YYYY-MM-DD/`:

- `all.json`, with every table except those below
- one CSV per table
- `manifest.json`, with row counts, written last

A folder with no `manifest.json` is an incomplete backup. Login counters, planned games and their lists, and secret settings (the password and league code) aren't included. A planned game is backed up once it's scored, as an ordinary game.

To turn backups on:

1. In Vercel, go to **Storage** and create a new Blob store with **private** access. Don't reuse the public screenshot store.
2. Add its read/write token to Production as `BACKUP_BLOB_READ_WRITE_TOKEN`.
3. Add `CRON_SECRET` to Production.
4. Redeploy, then run the job once from **Settings > Cron Jobs**.
5. Check that `backups/<today>/manifest.json` is in the store.

Failures show in the Vercel logs for `/api/cron/backup`.

After each successful backup, folders older than 60 days are deleted (`BACKUP_RETENTION_DAYS` in `src/lib/backup.ts`). Only `backups/YYYY-MM-DD/` folders are touched, and the newest backup with a manifest is always kept, so a run of failed nights never deletes the last good copy. A failed clean-up is logged but doesn't fail the backup.


### Restoring

There's no one-click restore. To undo a recent mistake, use Neon's point-in-time restore, within the history window of your Neon plan. The JSON and CSV files are for recovering specific rows by hand or moving the data elsewhere.

## Checks

Pull requests run lint, typecheck, unit tests and browser tests in GitHub Actions. To run them locally:

```sh
pnpm verify      # lint, typecheck and unit tests
pnpm verify:all  # the above, plus browser tests on a production build
```

Browser tests use a throwaway local database. Its driver is kept out of deployed functions, and the app refuses to use it on Vercel.

## Admin password

The admin password starts as `ADMIN_PASSWORD`. Once it's changed on `/admin`, a hash stored in the database replaces it, and `ADMIN_PASSWORD` no longer works.

If the new password is forgotten, delete that row so `ADMIN_PASSWORD` works again. Use the same live connection steps as above, then run:

```powershell
node -e "const {neon}=require('@neondatabase/serverless');neon(process.env.DATABASE_URL)`delete from site_settings where key = 'admin_password_hash'`.then(()=>console.log('Reset'))"
```

Then sign in with `ADMIN_PASSWORD` and set a new password on `/admin`.
