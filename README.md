# PokéLeague

PokéLeague is an Nx monorepo for managing Pokémon TCG leagues and tournaments. It contains a NestJS API, an Angular SSR web application, PostgreSQL/Prisma persistence, and Jest/Cypress test projects.

## Quick start

### Local development

1. Copy `.env.example` to `.env` and set a local `JWT_SECRET`.
2. Install dependencies and start PostgreSQL:

   ```powershell
   npm ci
   docker compose up -d postgres
   ```

3. Validate Prisma, apply existing migrations, and generate the client:

   ```powershell
   npm exec -- prisma validate
   npm exec -- prisma migrate deploy
   npm exec -- prisma generate
   ```

4. In separate terminals, start the API and web app:

   ```powershell
   npm exec -- nx run api:serve
   npm exec -- nx run web:serve
   ```

The API is at `http://localhost:3000/api`, Swagger at `http://localhost:3000/docs`, and the web app at `http://localhost:4200`.

### Full Docker stack

Copy `.env.example` to `.env`, then run:

```powershell
docker compose --profile migrate run --rm migrate
docker compose up -d --build
```

The frontend is served through the gateway at `http://localhost:4200`; the API is also available directly at `http://localhost:3000/api`. The existing PostgreSQL volume remains `pokeleague_data`.

## Guides

- [Local installation, environment variables, migrations, and tests](docs/development.md)
- [Architecture and security boundaries](docs/architecture.md)
- [Production deployment](docs/deployment.md)
- [Backup and restore](docs/backup-restore.md)
- [Privacy and LGPD operational considerations](docs/privacy-lgpd.md)

## Quality commands

```powershell
npm exec -- nx run-many -t lint --all
npm exec -- nx run-many -t test -p api web
npm exec -- nx run api-e2e:integration
npm exec -- nx run api:build
npm exec -- nx run web:build:production
npm exec -- nx run-many -t typecheck -p api-e2e web-e2e
npm exec -- nx run web-e2e:e2e --configuration=production
```

The PostgreSQL integration runner provisions a uniquely named `pokeleague_it_*` database from `DATABASE_URL`, verifies its identity before migrations and cleanup, then removes only that isolated database. The configured database account therefore needs `CREATE DATABASE` permission. Never point it at a production system.

## Production readiness

The production Compose file is a deployment template, not an automated deploy. It uses separate named volumes (`pokeleague_production_data` and `pokeleague_production_storage`), keeps PostgreSQL private to the Compose network, and requires explicit production environment values. See [the deployment guide](docs/deployment.md) before use.

S3/R2 behavior is covered with mocked provider tests, but no real provider credentials were available for end-to-end validation. Dependency audit findings and other production limitations must be reviewed before launch.
