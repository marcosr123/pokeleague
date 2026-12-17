WITH candidates AS (
    SELECT
        payment."id",
        payment."registrationId",
        payment."status" AS "previousStatus",
        tournament."storeId"
    FROM "Payment" AS payment
    JOIN "TournamentRegistration" AS registration
      ON registration."id" = payment."registrationId"
    JOIN "Tournament" AS tournament
      ON tournament."id" = registration."tournamentId"
    WHERE registration."status" = 'EXPIRED'
      AND payment."status" IN ('PENDING', 'UNDER_REVIEW')
),
expired AS (
    UPDATE "Payment" AS payment
    SET "status" = 'EXPIRED'
    FROM candidates
    WHERE payment."id" = candidates."id"
      AND payment."status" = candidates."previousStatus"
    RETURNING payment."id", payment."registrationId"
)
INSERT INTO "AuditLog" (
    "id",
    "storeId",
    "actorId",
    "action",
    "entityType",
    "entityId",
    "metadata",
    "createdAt"
)
SELECT
    gen_random_uuid()::text,
    candidates."storeId",
    NULL,
    'PAYMENT_EXPIRED',
    'PAYMENT',
    expired."id",
    jsonb_build_object(
        'registrationId', expired."registrationId",
        'from', candidates."previousStatus",
        'to', 'EXPIRED'
    ),
    CURRENT_TIMESTAMP
FROM expired
JOIN candidates ON candidates."id" = expired."id";
