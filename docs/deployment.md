# Production deployment

The repository includes `docker-compose.production.yml` as a starting point for a single-host deployment. It does not provision cloud infrastructure, TLS certificates, monitoring, external secrets, or automated deployments. Validate the design against the hosting provider's security, availability, and backup requirements before production use.

## Prepare environment

1. Copy `.env.production.example` to `.env.production`.
2. Generate unique values, for example `openssl rand -hex 32` for `JWT_SECRET` and a separate database password. Replace every `change-*` placeholder.
3. If the database password contains URL-reserved characters, URL-encode it in `DATABASE_URL`; keep the decoded password in `POSTGRES_PASSWORD`.
4. Set `CORS_ORIGIN` and `APP_URL` to the exact public HTTPS origin. Set `NG_ALLOWED_HOSTS` to a comma-separated list containing the public hostname and `127.0.0.1` for the internal health check. Do not use a wildcard.
5. Choose either a private S3/R2 bucket or the persistent private-storage volume. Configure SMTP only if required.
6. Restrict `.env.production` permissions and keep it outside version control and image build contexts.

The template's JWT value is intentionally rejected by the production API until replaced. Do not consider example credentials suitable for production.

## Build, migrate, and start

On the deployment host, from the repository root:

```sh
docker compose -f docker-compose.production.yml --env-file .env.production up -d postgres
docker compose -f docker-compose.production.yml --env-file .env.production --profile migrate run --rm migrate
docker compose -f docker-compose.production.yml --env-file .env.production up -d --build
```

Review migration SQL and take a verified backup before applying migrations. The migration command applies checked-in Prisma migrations only; it does not perform an automatic deployment. The API, SSR web app, and gateway run as non-root users where supported. PostgreSQL and the API are not directly published to the host; only the gateway port is published.

Put the gateway behind a TLS-terminating reverse proxy/load balancer with suitable request timeouts and upload-size limits. The included gateway listens on HTTP and does not issue TLS certificates. Restrict the host firewall and management access; use secure secret storage and rotate credentials according to operational policy.

The production stack has separate named volumes (`pokeleague_production_data` and `pokeleague_production_storage`) and does not reuse the development `pokeleague_data` volume. Do not remove volumes during updates. Test restore procedures before production and monitor container health, logs, database capacity, storage capacity, and backup completion.

The gateway resolves upstream container addresses using Docker's embedded DNS (`127.0.0.11`); a different runtime must provide a suitable resolver configuration. The API and SSR containers allow 30 seconds for shutdown. The API closes its HTTP server before disconnecting Prisma; the SSR server stops accepting requests and drains existing connections. A forced termination is still possible if work exceeds the grace period.

## Storage choices

With an empty `S3_BUCKET`, private files are stored in the `pokeleague_production_storage` Docker volume. Back it up alongside the database and protect the archive as sensitive data. If using S3/R2, create a private bucket and grant only the application the required object read/write/delete permissions; do not enable public access. Use a provider-managed role or secret store for credentials where possible.

Real S3/R2 upload, read, and delete validation remains a release prerequisite. Mock tests do not prove provider-side IAM, bucket policy, encryption, lifecycle, CORS, or endpoint compatibility.

For an authorized isolated test bucket, set `S3_BUCKET`, `S3_REGION`, and, for compatible providers, `S3_ENDPOINT` and the provider-appropriate `S3_FORCE_PATH_STYLE`. Supply `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` via a secret manager, or leave both unset for the AWS SDK credential chain. For AWS S3, use a dedicated test identity restricted to `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` on the `payments/*` and `deck-lists/*` prefixes of that bucket. R2's documented [Object Read & Write token](https://developers.cloudflare.com/r2/api/tokens/) can be scoped to specific buckets and also permits object listing; use a dedicated bucket, do not assume prefix-level restrictions. Do not grant public or unrelated bucket access. Enforce private access, TLS, encryption, retention and backup policies in the provider. Run authorized upload, download, delete, denied cross-user access and provider-error checks with fictional files; inspect provider settings without recording secrets or object keys in public logs.

**R2 compatibility blocker:** the current upload always sends `ServerSideEncryption: AES256`. Cloudflare's [S3 API compatibility matrix](https://developers.cloudflare.com/r2/api/s3/api/) lists the `x-amz-server-side-encryption` PutObject header as unsupported. R2 provides its own encryption at rest, but this implementation must be adapted and tested against an authorized real R2 bucket before R2 can be used. Do not assume the S3 mocks validate this behavior.

## Known release risks

- The two known advisories affecting `xlsx@0.18.5` have version thresholds below the pinned vendor release. See the [risk assessment](xlsx-risk-assessment.md) for audit limitations and residual risks.
- CSV and XLSX exports now record their respective audit events. Older events may contain incorrect formats and have not been rewritten; handle any historical reconciliation under a reviewed remediation plan.
- The financial queue and dashboard use store-scoped requests instead of one request per tournament. The queue is not paginated; validate large stores and request rates before release. Rate limiting remains enabled.

## Rollback and change management

Take backups before upgrading. Do not assume database schema downgrades are safe; application rollback must be compatible with already-applied migrations. Follow a reviewed forward-fix or a tested restore plan. CI validates code but does not deploy or migrate production automatically.
