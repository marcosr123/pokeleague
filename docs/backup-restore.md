# Backup and restore

Backups contain personal, financial, and tournament data. Encrypt them, restrict access, retain them only for the approved period, and store copies separately from the production host. Regularly test recovery in an isolated environment.

## PostgreSQL backup

The production database is reachable only inside the Compose network. On the deployment host, create a custom-format dump inside the PostgreSQL container and copy it out:

```sh
docker compose -f docker-compose.production.yml --env-file .env.production exec -T postgres \
  sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB" -f /tmp/pokeleague.dump'
docker compose -f docker-compose.production.yml --env-file .env.production cp \
  postgres:/tmp/pokeleague.dump ./pokeleague.dump
```

Verify the dump is non-empty and record the application/migration version. Store it encrypted and off-host. Avoid logging environment variables or database URLs.

## Local private-file backup

When `S3_BUCKET` is empty, the `pokeleague_production_storage` volume contains private files referenced by database records. Back it up consistently with the database; a database-only backup cannot restore those files.

On a Linux deployment host:

```sh
docker run --rm \
  -v pokeleague_production_storage:/source:ro \
  -v "$PWD:/backup" \
  alpine:3.22 tar -czf /backup/pokeleague-private-storage.tar.gz -C /source .
```

If S3/R2 is used, configure and test provider-side versioning/backup and retention separately. The application does not configure bucket lifecycle or backup policy.

## Restore test

Restore into a fresh, isolated database and storage volume first. Do not run restore commands against the production Compose database or delete named volumes. Create a separate temporary PostgreSQL container and volume for a restore drill:

```sh
docker volume create pokeleague_restore_data
docker run -d --name pokeleague-restore-db \
  -e POSTGRES_USER=restore_user \
  -e POSTGRES_PASSWORD=restore_only_password \
  -e POSTGRES_DB=restore_db \
  -v pokeleague_restore_data:/var/lib/postgresql \
  postgres:18
until docker exec pokeleague-restore-db pg_isready -U restore_user -d restore_db; do sleep 1; done
docker cp ./pokeleague.dump pokeleague-restore-db:/tmp/pokeleague.dump
docker exec pokeleague-restore-db sh -c \
  'pg_restore --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/pokeleague.dump'
```

The example uses a separate database and volume and assumes the restore target is empty. Restore the matching private-file backup into a separate volume or verify the corresponding S3 objects, then validate application reads, authorization, migrations, and data consistency before any cutover. Remove the named restore container only after the drill; keep or remove the isolated restore volume according to the test-data policy.

Define and approve RPO/RTO, encryption/key recovery, retention, access controls, and restore ownership with the service operator. These policies are not configured by this repository.
