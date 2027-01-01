# Smart Bazar API

Backend for the Smart Bazar storefront and admin panel (the Angular app in `../Smart Bazar`). It sells electronics on monthly installments.

- **Stack:** Node.js 22+, Express 5, strict TypeScript, PostgreSQL, Prisma 7, Zod.
- **Security and auth:** bcrypt, JWT access tokens + rotating refresh tokens, helmet, CORS, express-rate-limit.
- **Logging and docs:** pino (with morgan request logs), Swagger UI.
- **Uploads:** multer + Cloudinary, with a local-disk fallback.
- **Tests:** Vitest + Supertest.

The JSON shapes are the frontend's own models (`src/contracts/*.model.ts` are copies of `src/app/core/models`). The API follows `../Smart Bazar/docs/API_CONTRACT.md`. To switch the frontend over, set `USE_MOCK_DATA: false` and point `apiBaseUrl` at this server.

## Contents

1. [Run it on Windows](#run-it-on-windows)
2. [Environment variables](#environment-variables)
3. [Database: migrations and seed](#database-migrations-and-seed)
4. [Demo logins](#demo-logins)
5. [Scripts](#scripts)
6. [Tests](#tests)
7. [Deploying (Render or Railway + Neon)](#deploying-render-or-railway--neon)
8. [How the code is organised](#how-the-code-is-organised)
9. [Rules the server enforces](#rules-the-server-enforces)
10. [All endpoints](#all-endpoints)

Running it in production (deploys, migrations, staging, monitoring, backups): [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Run it on Windows

You need **Node.js 22 or newer** and a **PostgreSQL** database. Use one of these two options.

**Option A: local PostgreSQL**

1. Install PostgreSQL 16+ from postgresql.org (the installer asks for a password for the `postgres` user).
2. Open _SQL Shell (psql)_ or pgAdmin and run `CREATE DATABASE smart_bazar;`, then
   `ALTER DATABASE smart_bazar SET timezone TO 'UTC';` (do the same for `smart_bazar_test`). Neon runs in UTC, and
   Prisma sends dates as UTC: a server set to your local timezone compares them several hours off.
3. Your connection string is `postgresql://postgres:<your password>@localhost:5432/smart_bazar`.

**Option B: Neon (free hosted PostgreSQL, nothing to install)**

1. Create a project at neon.tech.
2. Copy the connection string from _Connection details_. It ends in `?sslmode=require`.

**Then, in PowerShell:**

```powershell
cd C:\Projects\smart-bazar-api
npm install
copy .env.example .env
# Edit .env: set DATABASE_URL (and DIRECT_URL for Neon), and replace both JWT secrets with long random strings:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

npx prisma migrate deploy   # create the tables
npm run seed                # load the demo data
npm run dev                 # http://localhost:3000
```

Check that it works:

- http://localhost:3000/health returns `{"status":"ok","database":"ok",…}`.
- http://localhost:3000/api/docs is the Swagger UI (development only; it is not served when `NODE_ENV=production`).
- http://localhost:3000/api/products is the catalog (`/api/v1/...` works too).

To use it from the Angular app:

1. `src/environments/environment.development.ts` already has `USE_MOCK_DATA: false` and `apiBaseUrl: 'http://localhost:3000/api'`.
2. Run `ng serve` (port 4200). Add any other port you use to `CORS_ORIGINS`.

## Environment variables

All of them are in `.env.example`. They are validated with Zod when the app starts, so a missing or wrong value stops the server with a clear message.

| Variable                                                                                    | Default                                       | Meaning                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                                  | `development`                                 | `production` on the server.                                                                                                                                                                                |
| `PORT`                                                                                      | `3000`                                        | HTTP port (Render and Railway set it themselves).                                                                                                                                                          |
| `PUBLIC_URL`                                                                                | `http://localhost:3000`                       | Public URL of the API, used for links to locally stored uploads.                                                                                                                                           |
| `CORS_ORIGINS`                                                                              | `http://localhost:4200,http://localhost:4300` | Frontend origins allowed to call the API (comma list). Add your Vercel URL in production.                                                                                                                  |
| `APP_TIMEZONE`                                                                              | `Asia/Karachi`                                | "Today", due dates and date ranges follow this calendar.                                                                                                                                                   |
| `LOG_LEVEL`                                                                                 | `info`                                        | pino level (`debug`, `info`, `warn`, `error`, `silent`).                                                                                                                                                   |
| `DATABASE_URL`                                                                              | —                                             | PostgreSQL connection string the running app uses (required). On Neon: the **pooled** string (host contains `-pooler`).                                                                                    |
| `DIRECT_URL`                                                                                | `DATABASE_URL`                                | Direct (unpooled) connection for migrations and the seed. On Neon: the string without `-pooler`. Leave empty for a local database.                                                                         |
| `DATABASE_POOL_MAX`                                                                         | `10`                                          | Connections the app keeps open in its pool.                                                                                                                                                                |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`                                                          | —                                             | Two different random strings, at least 32 characters (required). The older name `JWT_ACCESS_SECRET` is still accepted for `JWT_SECRET`.                                                                    |
| `ACCESS_TOKEN_TTL_MINUTES`                                                                  | `15`                                          | Access token lifetime.                                                                                                                                                                                     |
| `REFRESH_TOKEN_TTL_DAYS` / `REFRESH_TOKEN_TTL_HOURS_SHORT`                                  | `7` / `8`                                     | Refresh token lifetime with / without "Remember me".                                                                                                                                                       |
| `BCRYPT_ROUNDS`                                                                             | `12`                                          | Password hashing cost.                                                                                                                                                                                     |
| `RATE_LIMIT_WINDOW_MINUTES`, `RATE_LIMIT_MAX`                                               | `15`, `600`                                   | General limit per IP.                                                                                                                                                                                      |
| `LOGIN_RATE_LIMIT_MAX`, `TRACK_RATE_LIMIT_MAX`                                              | `10`, `20`                                    | Stricter limits for sign-in and order tracking (same window).                                                                                                                                              |
| `BLOB_READ_WRITE_TOKEN`                                                                     | empty                                         | Vercel Blob **public** store for product, banner and logo images (store `smart-bazar-images`). Set by `vercel storage connect`. Used first when set.                                                       |
| `DOCUMENTS_READ_WRITE_TOKEN`                                                                | empty                                         | Vercel Blob **private** store for CNIC photos and other documents (store `smart-bazar-documents`). Files there have no public link; staff open them through `GET /admin/documents/:id/file`.               |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER` | empty                                         | When all three keys are set, uploads go to Cloudinary. Otherwise they are saved under `UPLOAD_DIR` and served from `/uploads` (fine for development; on Render/Railway the disk is wiped on every deploy). |
| `UPLOAD_DIR`, `UPLOAD_MAX_MB`                                                               | `uploads`, `5`                                | Local upload folder and size limit. Allowed types: PNG, JPG, GIF, WebP, SVG, PDF (checked by content, not by file name).                                                                                   |
| `ALLOW_DEMO_RESET`                                                                          | `false`                                       | Enables `POST /admin/demo/reset`. The server refuses to start with it in production.                                                                                                                       |
| `TEST_DATABASE_URL`                                                                         | `DATABASE_URL` + `_test` (local only)         | Database used (and wiped) by `npm test`. Required when `DATABASE_URL` is not on localhost: the tests refuse to touch a remote database.                                                                    |

## Database: migrations and seed

**Neon (pooled + direct).** Prisma 7 no longer accepts `url` / `directUrl` in `schema.prisma`, so the two URLs are wired up in code instead:

- `prisma.config.ts` gives the Prisma CLI (`migrate`, `studio`) `DIRECT_URL`, or `DATABASE_URL` when it is empty. Migrations need a direct connection; they fail through PgBouncer.
- The running app connects with `DATABASE_URL` (the pooled one) through the `@prisma/adapter-pg` driver adapter.
- `npm run seed` uses `DIRECT_URL` when set.
- Connection strings are never logged: the logger redacts them and the seed prints only the error message.

- The schema is `prisma/schema.prisma`; migrations are in `prisma/migrations/`.
- `npx prisma migrate deploy` applies the migrations (use this on servers).
- `npm run db:migrate` (`prisma migrate dev`) creates a new migration after you change the schema. Run `npx prisma generate` afterwards.
- `npm run seed` **wipes every table** and loads the demo data. It is the same data as the frontend's mock backend:
  - 7 staff, 8 categories, 78 products with plans and specs, 12 banners and the mega-deal campaign;
  - about 94 customers and 97 orders in every status, with their installment schedules, payments, stock history, notifications and activity log.
- `npm run db:reset` drops the database, re-applies all migrations and seeds again.

The demo order for Track Order is **SB-261210-4821** with mobile **03001234567**.

## Demo logins

`npm run seed` creates 7 demo staff (Super Admin `admin@smartbazar.pk`, Manager `manager@smartbazar.pk`, Verification
Officer `verify@smartbazar.pk`, Sales Staff `sales@smartbazar.pk`, Recovery Officer `recovery@smartbazar.pk` and two
more officers). Their passwords are in `prisma/seed-data/seed-types.ts` and are for a **local** database only.

**Sign-in protection:** 5 wrong passwords in a row lock an account for 15 minutes (activity log + a `SECURITY`
notification for staff managers; a password reset lifts it). Sign-in, order look-up and form rate limits are counted
in PostgreSQL (`RateLimitHit`, `src/middlewares/rate-limit-store.ts`) so all serverless instances share them.

**Database guard:** `npm run seed`, `npm run db:reset` and `npm run db:migrate` refuse to run when the database is not on
this computer (for example the live Neon database) or when `NODE_ENV=production` (`src/config/db-guard.ts`). Set
`ALLOW_REMOTE_DB_WIPE=yes` only if you really mean to wipe that database. A live database must never have the demo
accounts: create real staff and deactivate any demo ones.

## Scripts

| Script                                                          | What it does                                                    |
| --------------------------------------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                                                   | Start with reload on save (tsx watch).                          |
| `npm run build`                                                 | Generate the Prisma client and compile to `dist/`.              |
| `npm start`                                                     | Run the compiled server (`dist/src/server.js`).                 |
| `npm run typecheck` / `npm run lint` / `npm run format`         | TypeScript, ESLint and Prettier.                                |
| `npm run db:migrate` / `npm run db:deploy` / `npm run db:reset` | Migrations (see above).                                         |
| `npm run seed` / `npm run seed:prod`                            | Load the demo data, from TypeScript or from the compiled build. |
| `npm test`                                                      | Integration tests.                                              |

## Tests

`npm test` runs the Vitest + Supertest integration tests against a separate database: `TEST_DATABASE_URL`, or your `DATABASE_URL` with `_test` added to the name. Create that database once (`CREATE DATABASE smart_bazar_test;`). The tests apply the migrations themselves, and each test file reseeds it.

| File                     | What it covers                                                                                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth.test.ts`     | Login, wrong password, validation, 401/403, `/auth/me`, refresh rotation and reuse detection, logout, change password.                                                                                                                                   |
| `tests/orders.test.ts`   | Checkout with server-side pricing (client prices ignored), custom advance, phone/CNIC/address validation, stock and tenure checks, customer merge by phone, blacklist flag and notification, Track Order (safe fields, same 404), admin list/counts/CSV. |
| `tests/workflow.test.ts` | Invalid moves, role checks, verification call, required checks, approve → schedule, dispatch → stock, deliver → advance payment + ledger, reject reason, bulk status.                                                                                    |
| `tests/payments.test.ts` | Installment lists and recovery, partial + full payment, overpayment / future date / zero / duplicate receipt, late fee, permissions, promise-to-pay, finance summary, customer ledger.                                                                   |
| `tests/contract.test.ts` | Every endpoint in the contract is mounted. Dashboard, reports, catalog and health shapes.                                                                                                                                                                |

## Deploying on Vercel (live)

Live at **https://smart-bazar-api.vercel.app** (Vercel project `smart-bazar-api`, region `sin1` next to the Neon database in Singapore).

- `api/index.js` is the Vercel entry: it exports the compiled Express app from `dist/` as one Node.js function. `vercel.json` runs `npm run build`, sends every path to that function and pins the region.
- `.vercelignore` keeps `.env`, `node_modules`, `dist` and the tests out of the upload.
- Production variables are set in Vercel (Project → Settings → Environment Variables): `DATABASE_URL` (Neon pooled), `DIRECT_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET` (own random values, not the ones in your local `.env`), `NODE_ENV=production`, `CORS_ORIGINS` (the frontend's Vercel domains), `APP_TIMEZONE`, `LOG_LEVEL`, `ALLOW_DEMO_RESET=false`.
- Redeploy after a change: `npx vercel deploy --prod` from this folder. Run migrations yourself first when the schema changes (`npx prisma migrate deploy`, it uses `DIRECT_URL`).
- **Uploads** go to Vercel Blob: images to the public store `smart-bazar-images` (`BLOB_READ_WRITE_TOKEN`), CNIC photos and documents to the private store `smart-bazar-documents` (`DOCUMENTS_READ_WRITE_TOKEN`). Both stores are connected to the project in every environment. Without a store the upload answers 503 with a clear message (there is no lasting disk on Vercel). A request body is at most 4.5 MB on Vercel, so the limit there is 4 MB; the admin panel shrinks large photos before sending them.
- **Daily jobs** (overdue reminders, installment statuses) run from the private scheduled function `api/daily-jobs.js` (Vercel Schedules, `schedules.daily-jobs` in `vercel.json`, 09:00 Asia/Karachi). They also still run when the admin panel loads its notifications, and a `JobRun` row makes sure they run once a day. Run it by hand with `vercel schedules invoke daily-jobs`.
- **Migrations before the deploy**: when `prisma/migrations` has new folders, run `npx prisma migrate deploy` with `DIRECT_URL` set to the Neon direct string first (best on a Neon branch, then on the main branch), then deploy the code.

## Deploying (Render or Railway + Neon)

1. **Database:** create a Neon project and copy its connection string (with `?sslmode=require`).
2. **Render:** New → _Web Service_ from your Git repository.
   - Runtime: Node.
   - Build command: `npm ci --include=dev && npm run build && npx prisma migrate deploy`
   - Start command: `npm start`
   - Health check path: `/health`
   - **Railway:** same commands. Set them in the service settings, or rely on the `build` and `start` scripts.
3. **Environment:** set these on the service:
   - `NODE_ENV=production`, `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct), `JWT_SECRET`, `JWT_REFRESH_SECRET`;
   - `PUBLIC_URL=https://<your-api-host>`;
   - `CORS_ORIGINS=https://<your-frontend>.vercel.app` (plus your own domain);
   - the Cloudinary keys (needed because the server disk is temporary).
   - Keep `ALLOW_DEMO_RESET=false`.
4. **Seed once, if you want the demo data:** run `npm run seed:prod` from the Render shell, or `railway run npm run seed:prod`. It wipes the database, so never run it on real data; with `NODE_ENV=production` it refuses unless `ALLOW_REMOTE_DB_WIPE=yes` is set.
5. **Frontend:** in the Vercel project settings, set the environment variable `API_BASE_URL=https://<your-api-host>/api` and redeploy. `npm run build` bakes it into the bundle.

The app trusts one proxy hop (`trust proxy = 1`), which is right for Render and Railway, so rate limits see the real client IP. It shuts down cleanly on SIGTERM.

## How the code is organised

```
prisma/
  schema.prisma          31 models, 15 enums, indexes, unique constraints
  migrations/            SQL migrations
  seed.ts                npm run seed
  seed-data/             demo data (same generator as the frontend mock) + loader
src/
  server.ts              starts HTTP, the daily-jobs timer, graceful shutdown
  app.ts                 helmet, CORS, JSON, logging, rate limit, routers, Swagger, errors
  config/                env (Zod), logger (pino), time zone
  contracts/             the frontend models (response and request types)
  domain/                shared business rules (permissions, schedule, statuses, delivery charge)
  middlewares/           authenticate / authorize, validate (Zod), rate limits, error handler
  modules/<feature>/     <feature>.routes.ts → .controller.ts → .service.ts (+ .schema.ts, mappers)
  prisma/client.ts       Prisma client (pg adapter) and transaction helper
  utils/                 dates, text, CSV, pagination, Zod helpers, HttpError
  docs/                  endpoint table + OpenAPI document for /api/docs
tests/                   integration tests
```

Each request flows in one direction: **route** (permission + Zod validation) → **controller** (reads the validated input, sends the response) → **service** (all business logic, transactions) → **Prisma**. Controllers contain no business logic.

## Rules the server enforces

- **Never trusts the client:**
  - Order prices, plans, advance, monthly, totals and delivery charge are recomputed from the database and settings.
  - Stock is checked when the order is placed and again on dispatch.
  - Stock changes use a conditional update, so stock can never go negative.
- **Order workflow:**
  - Allowed moves come from `ORDER_TRANSITIONS`.
  - Each status needs the matching permission, the six required verification checks, a reason for reject/cancel/return, and no blacklisted customer on approve.
  - Every change writes history, an activity entry and a notification in one transaction.
  - A status change that races another one gets 409 instead of overwriting it.
- **Installments:**
  - The schedule is created in the same transaction as APPROVED.
  - On DELIVERED it moves to the delivery date and the advance + delivery charge is recorded as a payment.
  - Unpaid installments are removed on cancel/return.
  - Statuses (UPCOMING, DUE, PARTIAL, OVERDUE, PAID) are refreshed daily and on every payment.
- **Payments:**
  - Whole rupees only; never more than what is left; no future dates.
  - The optional late fee comes from settings.
  - Receipt numbers are `RCP-YYMMDD-NNNN` and unique (409 on reuse).
  - Concurrent payments on one installment cannot both succeed.
- **Customers:**
  - Matched by phone, then CNIC, when an order comes in.
  - Duplicates are flagged and can be merged (the merged customer is soft-deleted).
  - The blacklist raises a notification on new orders.
- **Public data:**
  - Track Order and the order success page never return the CNIC, the address, internal notes or staff names.
  - The phone number is masked.
  - Wrong-phone and unknown-order requests get the same 404.
- **Auth:**
  - bcrypt password hashes.
  - 15-minute HS256 access tokens checked against the database on every request (a deactivated user is out immediately).
  - Hashed, rotating refresh tokens with reuse detection. Every sign-in is one token "family".
  - Grace window: a token that was rotated less than 30 seconds ago, while its family still has a live token, gets a fresh pair (two browser tabs refreshing at the same moment). Any later reuse revokes the whole family.
  - Logout revokes the whole family, so tokens handed to other tabs of that sign-in stop working too.
  - Login has timing protection against user enumeration.
- **Errors:**
  - Always `{ statusCode, message, errors? }`.
  - 422 for validation and business rules, 404, 409 for duplicates and conflicts, 401/403, 429 for rate limits.
  - 500s are logged and never leak details.
- **Soft delete:**
  - Products (orders keep their snapshot), merged customers and order documents.

## All endpoints

The base path is `/api` (the frontend's `apiBaseUrl`); `/api/v1` is an alias that serves the same routes. The request and response types are the frontend models; see `../Smart Bazar/docs/API_CONTRACT.md` for details, or open `/api/docs`.

- Lists return `{ items, total, page, pageSize, totalPages }`.
- Creates return 201; `void` responses return 204.
- Exports accept `?format=csv`.
- Also available: `GET /health` (no prefix); outside production also `GET /api/docs` (Swagger UI) and `GET /api/docs.json`.

### Storefront

| Method | Path                      | Access | Returns                        |
| ------ | ------------------------- | ------ | ------------------------------ |
| GET    | `/products`               | public | `ProductListResponse<Product>` |
| GET    | `/products/suggestions`   | public | `ProductSuggestion[]`          |
| GET    | `/products/:slug`         | public | `Product`                      |
| GET    | `/products/:slug/related` | public | `Product[]`                    |
| GET    | `/categories`             | public | `Category[]`                   |
| GET    | `/categories/:slug`       | public | `Category`                     |
| GET    | `/banners`                | public | `Banner[]`                     |
| GET    | `/campaigns/active`       | public | `SaleCampaign \| null`         |
| GET    | `/settings`               | public | `SiteSettings`                 |
| GET    | `/pages`                  | public | `PagesContent`                 |
| POST   | `/contact`                | public | `ContactReceipt` (201)         |

Public product responses include `campaignBadgeImage` and `campaignDiscountPercent` for products in active campaigns. The percentage is a promotional label only; it does not change product or installment prices. If a product belongs to overlapping campaigns, the one ending first supplies its offer.

### Orders (public)

| Method | Path                   | Access | Returns       |
| ------ | ---------------------- | ------ | ------------- |
| POST   | `/orders`              | public | `Order` (201) |
| GET    | `/orders/:orderNumber` | public | `Order`       |
| POST   | `/orders/track`        | public | `Order`       |

### Auth

| Method | Path                    | Access    | Returns                                            |
| ------ | ----------------------- | --------- | -------------------------------------------------- |
| POST   | `/auth/login`           | public    | `AuthSession & { refreshToken, refreshExpiresAt }` |
| POST   | `/auth/refresh`         | public    | `AuthSession & { refreshToken, refreshExpiresAt }` |
| POST   | `/auth/logout`          | public    | `void` (204)                                       |
| GET    | `/auth/me`              | signed in | `StaffUser`                                        |
| PATCH  | `/auth/me`              | signed in | `StaffUser`                                        |
| POST   | `/auth/change-password` | signed in | `void` (204)                                       |

### Admin: orders

| Method | Path                                               | Access                     | Returns               |
| ------ | -------------------------------------------------- | -------------------------- | --------------------- |
| GET    | `/admin/orders`                                    | orders.view                | `Page<AdminOrder>`    |
| GET    | `/admin/orders/counts`                             | orders.view                | `OrderStatusCounts`   |
| GET    | `/admin/orders/export`                             | orders.export              | `AdminOrder[] \| CSV` |
| POST   | `/admin/orders`                                    | orders.create              | `AdminOrder` (201)    |
| POST   | `/admin/orders/bulk/status`                        | orders.view (+ per-status) | `BulkResult`          |
| POST   | `/admin/orders/bulk/assign`                        | orders.edit                | `BulkResult`          |
| GET    | `/admin/orders/:orderNumber`                       | orders.view                | `AdminOrder`          |
| GET    | `/admin/orders/:orderNumber/ledger`                | orders.view                | `Ledger`              |
| PATCH  | `/admin/orders/:orderNumber/status`                | orders.view (+ per-status) | `AdminOrder`          |
| PATCH  | `/admin/orders/:orderNumber/verification`          | orders.verify              | `AdminOrder`          |
| POST   | `/admin/orders/:orderNumber/calls`                 | orders.verify              | `AdminOrder`          |
| POST   | `/admin/orders/:orderNumber/documents`             | orders.verify              | `AdminOrder`          |
| DELETE | `/admin/orders/:orderNumber/documents/:documentId` | orders.verify              | `AdminOrder`          |
| POST   | `/admin/orders/:orderNumber/notes`                 | orders.view                | `AdminOrder`          |

### Admin: finance

| Method | Path                                            | Access                                             | Returns             |
| ------ | ----------------------------------------------- | -------------------------------------------------- | ------------------- |
| GET    | `/admin/installments`                           | installments.view (customers.view with customerId) | `Page<Installment>` |
| POST   | `/admin/installments/:installmentId/follow-ups` | recovery.manage                                    | `Installment`       |
| GET    | `/admin/recovery`                               | recovery.manage                                    | `Page<Installment>` |
| POST   | `/admin/payments`                               | payments.record                                    | `Payment` (201)     |
| GET    | `/admin/payments/:paymentId`                    | signed in                                          | `Payment`           |
| GET    | `/admin/finance/summary`                        | finance.view                                       | `FinanceSummary`    |

### Admin: customers

| Method | Path                                  | Access         | Returns                    |
| ------ | ------------------------------------- | -------------- | -------------------------- |
| GET    | `/admin/customers`                    | customers.view | `Page<CustomerSummary>`    |
| GET    | `/admin/customers/export`             | orders.export  | `CustomerSummary[] \| CSV` |
| GET    | `/admin/customers/lookup`             | orders.create  | `CustomerLookup`           |
| GET    | `/admin/customers/duplicates`         | customers.view | `DuplicateGroup[]`         |
| GET    | `/admin/customers/:customerId`        | customers.view | `CustomerProfile`          |
| PATCH  | `/admin/customers/:customerId`        | customers.edit | `CustomerProfile`          |
| GET    | `/admin/customers/:customerId/ledger` | customers.view | `Ledger`                   |
| POST   | `/admin/customers/:customerId/notes`  | customers.view | `CustomerProfile`          |
| POST   | `/admin/customers/:customerId/merge`  | customers.edit | `CustomerProfile`          |

### Admin: catalog

| Method | Path                                   | Access                                    | Returns                 |
| ------ | -------------------------------------- | ----------------------------------------- | ----------------------- |
| GET    | `/admin/products`                      | products.view                             | `Page<AdminProduct>`    |
| GET    | `/admin/products/export`               | products.view                             | `AdminProduct[] \| CSV` |
| POST   | `/admin/products`                      | products.edit                             | `AdminProduct` (201)    |
| POST   | `/admin/products/bulk`                 | products.edit (products.delete to delete) | `number`                |
| POST   | `/admin/products/import`               | products.edit                             | `ImportResult`          |
| GET    | `/admin/products/:productId`           | products.view                             | `AdminProduct`          |
| PUT    | `/admin/products/:productId`           | products.edit                             | `AdminProduct`          |
| DELETE | `/admin/products/:productId`           | products.delete                           | `void` (204)            |
| POST   | `/admin/products/:productId/duplicate` | products.edit                             | `AdminProduct` (201)    |
| GET    | `/admin/categories`                    | signed in                                 | `AdminCategory[]`       |
| POST   | `/admin/categories`                    | catalog.manage                            | `AdminCategory` (201)   |
| PUT    | `/admin/categories/order`              | catalog.manage                            | `AdminCategory[]`       |
| PUT    | `/admin/categories/:categoryId`        | catalog.manage                            | `AdminCategory`         |
| DELETE | `/admin/categories/:categoryId`        | catalog.manage                            | `void` (204)            |
| GET    | `/admin/brands`                        | signed in                                 | `Brand[]`               |
| POST   | `/admin/brands`                        | catalog.manage                            | `Brand` (201)           |
| PUT    | `/admin/brands/:brandId`               | catalog.manage                            | `Brand`                 |
| DELETE | `/admin/brands/:brandId`               | catalog.manage                            | `void` (204)            |
| GET    | `/admin/campaigns`                     | products.view                             | `AdminCampaign[]`       |
| POST   | `/admin/campaigns`                     | catalog.manage                            | `AdminCampaign` (201)   |
| PUT    | `/admin/campaigns/:campaignId`         | catalog.manage                            | `AdminCampaign`         |
| DELETE | `/admin/campaigns/:campaignId`         | catalog.manage                            | `void` (204)            |
| GET    | `/admin/banners`                       | products.view                             | `AdminBanner[]`         |
| POST   | `/admin/banners`                       | catalog.manage                            | `AdminBanner` (201)     |
| PUT    | `/admin/banners/order`                 | catalog.manage                            | `AdminBanner[]`         |
| PUT    | `/admin/banners/:bannerId`             | catalog.manage                            | `AdminBanner`           |
| DELETE | `/admin/banners/:bannerId`             | catalog.manage                            | `void` (204)            |
| POST   | `/admin/inventory/adjustments`         | inventory.manage                          | `AdminProduct`          |
| GET    | `/admin/inventory/movements`           | products.view                             | `Page<StockMovement>`   |
| GET    | `/admin/inventory/low-stock`           | products.view                             | `AdminProduct[]`        |
| POST   | `/admin/uploads`                       | signed in                                 | `{ url }` (201)         |
| POST   | `/admin/uploads/from-url`              | signed in                                 | image bytes             |

### Admin: insights

| Method | Path                   | Access         | Returns         |
| ------ | ---------------------- | -------------- | --------------- |
| GET    | `/admin/dashboard`     | dashboard.view | `DashboardData` |
| GET    | `/admin/reports/:type` | reports.view   | `Report \| CSV` |
| GET    | `/admin/search`        | signed in      | `SearchHit[]`   |

### Admin: system

| Method | Path                                   | Access          | Returns                  |
| ------ | -------------------------------------- | --------------- | ------------------------ |
| GET    | `/admin/settings`                      | settings.manage | `SiteSettings`           |
| PUT    | `/admin/settings`                      | settings.manage | `SiteSettings`           |
| GET    | `/admin/pages`                         | content.manage  | `PagesContent`           |
| PUT    | `/admin/pages/about`                   | content.manage  | `PagesContent`           |
| PUT    | `/admin/pages/faqs`                    | content.manage  | `PagesContent`           |
| PUT    | `/admin/pages/info/:key`               | content.manage  | `PagesContent`           |
| GET    | `/admin/staff`                         | staff.manage    | `StaffUser[]`            |
| GET    | `/admin/staff/options`                 | signed in       | `StaffOption[]`          |
| POST   | `/admin/staff`                         | staff.manage    | `StaffUser` (201)        |
| PATCH  | `/admin/staff/:staffId`                | staff.manage    | `StaffUser`              |
| POST   | `/admin/staff/:staffId/reset-password` | staff.manage    | `{ temporaryPassword }`  |
| GET    | `/admin/activity`                      | activity.view   | `Page<ActivityEntry>`    |
| GET    | `/admin/activity/export`               | activity.view   | `ActivityEntry[] \| CSV` |
| GET    | `/admin/notifications`                 | signed in       | `NotificationPage`       |
| POST   | `/admin/notifications/read`            | signed in       | `number`                 |
| POST   | `/admin/demo/reset`                    | settings.manage | `void` (204)             |
