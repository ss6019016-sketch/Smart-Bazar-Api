# Operations

How to run Smart Bazar day to day: deploys, migrations, staging, monitoring, backups and what to do when something
breaks. The frontend is the Vercel project `smart-bazar` and the API is the Vercel project `smart-bazar-api` (region
`sin1`). The database is on Neon (Singapore).

## 1. Deploying a change

1. Work on a branch and open a pull request. CI (`.github/workflows/ci.yml` in both repos) must be green.
2. **When `prisma/migrations` has a new folder**, apply it before the code that needs it:
   1. Apply it to a Neon branch first (section 2), and try the preview deployment against that branch.
   2. Then apply it to production from this folder, with the Neon **direct** string in the shell (not in a file):

      ```powershell
      $env:DIRECT_URL = "<Neon direct connection string>"; npx prisma migrate deploy; Remove-Item Env:DIRECT_URL
      ```

      `prisma migrate deploy` only applies new migrations and never deletes data. Never run `migrate dev`,
      `migrate reset`, `db push` or `npm run seed` against production: the seed wipes every table.
3. Merge to `main`. Vercel deploys both projects on its own. Deploy the API first when the frontend depends on a new
   endpoint.
4. After the deploy, open `https://smart-bazar-api.vercel.app/health` (it answers `{"status":"ok","database":"ok"}`)
   and the shop, then sign in to the admin panel.

**Rollback:** Vercel > the project > Deployments > the last good deployment > **Instant Rollback**. A rollback does
not undo a migration. The migrations here only add columns, tables and checks, so older code keeps working with them.

## 2. Staging with a Neon branch

A Neon branch is a copy of the database that costs almost nothing until it is used, so previews never touch real
customers.

1. Neon console > the project > **Branches** > **Create branch** named `staging`, from `main` (or from an older point in
   time to test a restore).
2. Copy its **pooled** and **direct** connection strings.
3. Vercel > `smart-bazar-api` > Settings > Environment Variables: set `DATABASE_URL` (pooled) and `DIRECT_URL` (direct)
   for the **Preview** environment only, to the staging branch. Production keeps the main branch.
4. Use separate values in Preview for `JWT_SECRET` and `JWT_REFRESH_SECRET` too, so a preview login never works on
   production. Preview deployments of the API then use the staging data.
5. Apply new migrations to staging first (`DIRECT_URL` = staging direct string, `npx prisma migrate deploy`).
6. Reset staging from production whenever it drifts: Neon > Branches > staging > **Reset from parent**.

The Blob stores are shared by every environment. Images uploaded from a preview are real files in the public store;
that is harmless, but delete test documents from the panel.

## 3. Monitoring

### Uptime

Add a free uptime check (for example UptimeRobot, Better Stack or Vercel's own checks if your plan has them):

| Check            | URL                                         | Expect                                  | Every     |
| ---------------- | ------------------------------------------- | --------------------------------------- | --------- |
| API and database | `https://smart-bazar-api.vercel.app/health` | HTTP 200 and the text `"database":"ok"` | 5 minutes |
| Shop             | `https://smart-bazar-henna.vercel.app/`     | HTTP 200                                | 5 minutes |

Send the alerts to the owner's phone (SMS or WhatsApp) and e-mail. `/health` answers 503 when the database is down.

### Errors

- Vercel > `smart-bazar-api` > **Logs**: filter on status `5xx`. Every request is logged as method, path (no query
  string, so no phone numbers or tokens), status and duration. Unexpected errors are logged with their stack; request bodies are not logged, and passwords, tokens and connection strings are redacted by the logger.
- Vercel > **Observability**: watch the error rate and the slowest routes. On a plan with alerts, add one for
  "5xx responses above 1% for 10 minutes" and one for "function duration p95 above 5 s".
- Error reporting to an outside service (Sentry or similar) is not wired in. If you add one, scrub CNIC, phone and
  address from the events before they are sent.

### Daily jobs

The scheduled function `api/daily-jobs.js` runs at 09:00 Pakistan time (Vercel > `smart-bazar-api` > **Schedules**
shows each run). If a run fails, the jobs still run the next time a staff member opens the admin panel. Run it by
hand with `vercel schedules invoke daily-jobs`.

## 4. Backups

Neon keeps a history of the database (point-in-time restore for the plan's retention window). On top of that,
`.github/workflows/backup.yml` makes a weekly encrypted dump:

1. Make an age key pair on your own computer: `age-keygen -o smart-bazar-backup.key`. Keep the `.key` file offline
   (USB drive and a second copy somewhere safe). The line `Public key: age1...` is the public key.
2. GitHub > `smart-bazar-api` > Settings > Secrets and variables > Actions > add:
   - `BACKUP_DATABASE_URL`: the Neon direct connection string (best of a read-only role);
   - `BACKUP_AGE_PUBLIC_KEY`: the `age1...` public key.
3. Actions > **Database backup** > **Run workflow** once to try it. After that it runs every Sunday at 02:30 and keeps
   each dump for 30 days as a workflow artifact.

### Monthly restore drill

A backup is only good if it restores. Once a month:

1. Download the latest artifact from Actions > Database backup.
2. Decrypt it: `age --decrypt -i smart-bazar-backup.key -o restore.dump smart-bazar-YYYYMMDD-HHMM.dump.age`.
3. Restore into a **local** database or a new Neon branch, never into production:

   ```powershell
   createdb -p 5433 -U postgres restore_drill
   pg_restore -p 5433 -U postgres -d restore_drill --no-owner --no-privileges restore.dump
   ```

4. Check it: the number of orders, customers and payments matches the admin panel, and the latest order is there.
5. Delete the local copy (`dropdb -p 5433 -U postgres restore_drill`, delete `restore.dump`): it holds CNIC numbers.
   Write the date and the result in your operations notes.

## 5. Files (Vercel Blob)

- `smart-bazar-images` (public): product, category, banner and logo images. Each upload gets a new random name, so
  a changed image shows on the website at once.
- `smart-bazar-documents` (private): CNIC photos, income proof and other order documents. No public link exists.
  Staff open them through the admin panel, which checks `orders.verify` or `customers.view`.
- Removing a document in the panel hides it; the file stays in the store for the audit trail. Delete files by hand
  only when the retention period in the privacy policy says so (Vercel > Storage > the store > Browser).

## 6. When something breaks

| Symptom                                       | First check                                                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Shop shows "could not load" everywhere        | `/health`. If the database is down, check Neon status; if the API is down, Vercel status and the last deployment (roll back). |
| Image upload fails with 503                   | The store tokens `BLOB_READ_WRITE_TOKEN` / `DOCUMENTS_READ_WRITE_TOKEN` exist in Vercel for Production, then redeploy.        |
| Image upload fails with 413                   | The file is above 4 MB. The panel shrinks photos; PDFs must be smaller.                                                       |
| Staff cannot sign in                          | Five wrong passwords lock an account for 15 minutes. A Super Admin can reset the password, which lifts the lock.              |
| Orders cannot be approved: "Not enough stock" | Stock is held for approved orders. Check Inventory (the "held" figure) and add the purchase.                                  |
| Many 429 answers                              | The rate limits in `.env.example` (`RATE_LIMIT_MAX` and others), or someone is hammering the site: check Vercel Firewall.     |

## 7. Accounts and access

- Only the owner holds the Vercel, Neon, GitHub and domain logins. Turn on two-factor sign-in for all four.
- Staff accounts are personal. Deactivate a leaver's account the same day (Admin > Staff).
- Rotate `JWT_SECRET` and `JWT_REFRESH_SECRET` if they may have leaked: every staff member is signed out.
