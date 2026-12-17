# Architecture

## Workspace

- `apps/api`: NestJS API, Prisma client integration, authentication, business modules, private file storage, and exports.
- `apps/web`: Angular application rendered with Angular SSR.
- `apps/api-e2e`: Jest API tests, including the isolated PostgreSQL integration runner.
- `apps/web-e2e`: Cypress end-to-end tests.
- `prisma/schema.prisma` and `prisma/migrations`: database schema and forward migrations.

Nx targets are the supported entry point for build, lint, test, typecheck, and E2E commands. The GitHub Actions workflow runs those same targets and does not deploy.

## Runtime routing

The API listens on port 3000 and uses the `/api` global prefix. In Compose, Nginx routes `/api` and `/docs` to the API and other paths to the Angular SSR server on port 4000. PostgreSQL is not published by the production Compose stack. Local development may access the API directly on port 3000.

The Angular application and browser API services must use the same public origin or a specifically allowed CORS origin. The production API rejects missing, wildcard, or malformed `CORS_ORIGIN` values. Swagger is enabled only outside production.

## Data and files

PostgreSQL is the source of truth for users, stores, tournaments, registrations, payments, and deck-list metadata. Database changes are managed through Prisma migrations.

Uploaded files are private. Local storage uses a dedicated directory/volume and validates keys before filesystem access. S3-compatible storage uses object keys rather than public URLs and does not set a public ACL. The API performs authorization before returning file content. S3/R2 has only been tested with mocked SDK calls; real provider permissions, lifecycle, encryption, and network behavior remain to be verified.

## Trust boundaries

The API is authoritative for authentication, store membership, roles, ownership, payment review, and file access. Frontend route guards and hidden actions are usability controls, not security controls. Do not expose private object keys, credentials, or unrestricted download URLs in public responses.

Production deployment should terminate TLS at a trusted reverse proxy or load balancer in front of the HTTP gateway, restrict operational access, and use managed secret storage where available.
