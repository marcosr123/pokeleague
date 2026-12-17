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
