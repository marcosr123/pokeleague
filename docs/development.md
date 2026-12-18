# Local development

## Requirements

- Node.js 24 and npm
- Docker with the Compose plugin, or a separately managed PostgreSQL 18 instance
- Git

## Environment

Copy the development template and replace the local JWT placeholder:

```powershell
Copy-Item .env.example .env
```

`DATABASE_URL` is used by Prisma and the PostgreSQL integration harness. For local processes on Windows, it should connect through `localhost`; Compose containers use the internal `postgres` hostname. `JWT_SECRET` is required even in development. `CORS_ORIGIN` is a comma-separated list of exact browser origins. `PRIVATE_STORAGE_DIR` defaults to `private-storage`.

When `S3_BUCKET` is unset, uploaded private files are stored locally. Configure the `S3_*` variables to use a private S3-compatible bucket. SMTP variables are optional; configure them only when testing email delivery.

Never put production credentials in `.env.example`, source control, build arguments, or logs. `.env` and `.env.production` are ignored by Git and excluded from Docker build contexts.

## Install and run

```powershell
npm ci
docker compose up -d postgres
npm exec -- prisma validate
npm exec -- prisma migrate deploy
npm exec -- prisma generate
```

Start the API and web app in separate terminals:

```powershell
npm exec -- nx run api:serve
npm exec -- nx run web:serve
```

For the complete containerized stack, apply migrations first, then build and start the services:

```powershell
docker compose --profile migrate run --rm migrate
docker compose up -d --build
```

The local Compose database uses the existing `pokeleague_data` volume. Do not remove that volume when troubleshooting unless you explicitly intend to destroy local database data.

## Angular Material visual foundation

The web app uses Angular and Angular Material/CDK 22.2.7. The global theme in
`apps/web/src/_material-theme.scss` applies to the application and CDK overlays;
`apps/web/src/styles.scss` still contains the legacy styles used by unmigrated
screens. Do not remove them until their usages have been migrated.

The dark theme uses the violet Material 3 palette, Inter/system fonts, density
`-2`, and the PokéLeague surface, text, border, status and accent colors.
Reusable CSS variables include `--page`, `--surface`, `--card`, `--text`,
`--muted`, `--purple`, `--red`, `--space-1` through `--space-4`,
`--space-6`, the `--radius-*` values and `--elevation-*` shadows. Material
system and component tokens map to these values. The `--material-primary-gradient`
uses darker violet stops so white button text remains legible; the legacy gradient
is retained for screens not yet migrated.

For new standalone screens, import only the Material modules used by the
component:

- Use `mat-flat-button` for the primary action, `mat-stroked-button` for
  secondary actions and `mat-button` for low-emphasis actions. Use
  `class="button button-primary"` on a flat button when the PokéLeague gradient
  is appropriate. Keep disabled/loading states explicit.
- Use `mat-form-field` with `appearance="outline"`, `mat-label`, `matInput`
  and Reactive Forms. Associate errors through `mat-error`; do not rely on
  placeholder text or color alone. Decorative icons need `aria-hidden="true"`.
- Use `mat-card` for grouped content and the global card tokens for surface,
  border, radius and elevation. Use spacing variables for layout rather than
  adding a shared wrapper solely for presentation.
- Put wide `mat-table` tables inside `.table-scroll` for horizontal scrolling
  on narrow screens. Keep semantic table headers and accessible labels.
- Use `MatDialog` for modal interactions; label dialogs, preserve focus trapping
  and return focus to the trigger. Keep dialog content within the viewport.
  Use `MatSnackBar` for brief feedback; persistent errors need visible text and
  an appropriate `role="alert"`, and success/status updates use `role="status"`.

Material handles hover, focus, disabled and error states through its tokens; keep
visible keyboard focus, sufficient contrast and the default touch targets. Check
at 320px width and with keyboard navigation, zoom and reduced-motion preferences.
The existing login is the reference integration, not a requirement to duplicate
its markup. See the [Angular Material guides](https://material.angular.dev/)
for component APIs and theming.

The authenticated shell is shared by player and store areas. Use its existing
Material toolbar, navigation drawer and user menu rather than adding a second
layout. The drawer is persistent above 700px and opens as a modal drawer on
smaller screens; navigation closes it. Keep navigation filtered through the
existing session permissions, mark the active route with `aria-current`, and
keep the store picker bound to the active session store. Icons in the shell use
local glyphs or inline SVG, so they do not depend on a remote icon font.

Player routes load their shared page on demand. Player screens use Material
cards, form fields, status chips and a horizontally scrollable registrations
table. Tournament details use `MatDialog`; keep focus restoration and report
registration errors inside the dialog. File uploads remain native file inputs
with their existing validation and API handling.

Store administration also loads on demand and shares the authenticated shell.
Its existing forms use Material fields and slide toggles, and its tables use
the same scrollable, labeled regions as player screens. Keep financial and
administrative controls conditional on the existing store permissions, and
retain visible status and error feedback when extending these screens.

## Migrations

Review the Prisma schema and migration SQL before applying schema changes. `prisma migrate deploy` applies checked-in migrations without creating new migrations or resetting the database.

For ordinary development:

```powershell
npm exec -- prisma migrate deploy
npm exec -- prisma generate
```

For production, back up the database first and use the explicit migration service described in [the deployment guide](deployment.md). Do not use `migrate reset`, `db push --force-reset`, or `db push --accept-data-loss` against a persistent database.

## Tests and checks

```powershell
npm exec -- nx run-many -t lint --all
npm exec -- nx run-many -t test -p api web
npm exec -- nx run api-e2e:integration
npm exec -- nx run api:build
npm exec -- nx run web:build:production
npm exec -- nx run-many -t typecheck -p api-e2e web-e2e
npm exec -- nx run web-e2e:e2e --configuration=production
```

The integration harness requires a PostgreSQL administrator connection in `DATABASE_URL`. It creates a fresh `pokeleague_it_*` database, verifies that migrations and API tests target that database, and drops only that database afterward. It does not run migrations against the database named directly in `DATABASE_URL`. Use a disposable local/test PostgreSQL instance and grant the test account `CREATE DATABASE`; never point the harness at production.

The production Cypress configuration starts the Angular static server itself and is used by CI. The generated atomized `e2e-ci` aggregate requires Nx Cloud; this workflow deliberately uses the non-atomized production target so CI does not depend on Nx Cloud credentials.

The GitHub Actions workflow runs for pull requests and pushes to `main` or `homologacao`; it does not deploy. A hosted run requires an authorized GitHub repository remote, permission to push the reviewed changes to `homologacao` or open a pull request, and Actions enabled. This workspace has no configured Git remote, so a hosted result cannot be inferred from local tests.

### Hosted homologation CI (manual, after authorization)

1. Review the worktree and credentials; commit only approved changes. Obtain an existing authorized GitHub repository URL and enable Actions for that repository. Do not create a repository or push without authorization.
2. Verify `git remote -v`; only if the remote is absent and the URL is confirmed, configure it with `git remote add origin <authorized-repository-url>`. Never embed tokens in the URL.
3. Create or switch to the reviewed `homologacao` branch, then push it with `git push -u origin homologacao`. The push trigger runs the existing workflow; pull requests remain enabled. No deployment is configured.
4. Open Actions in the authorized repository, select the run for the exact commit, and inspect each job and its logs. Record its URL, commit, conclusion and any failures; do not include credentials in logs or artifacts. Local results are not a hosted run.
