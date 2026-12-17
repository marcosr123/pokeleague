CREATE TABLE "DeckListVersion" (
    "id" TEXT NOT NULL,
    "deckListId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "fileKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sha256" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckListVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeckListVersion_fileSize_check" CHECK ("fileSize" > 0)
);

INSERT INTO "DeckListVersion" (
    "id",
    "deckListId",
    "version",
    "fileKey",
    "originalName",
    "mimeType",
    "fileSize",
    "sha256",
    "uploadedById",
    "createdAt"
)
SELECT
    gen_random_uuid()::text,
    deck."id",
    1,
    deck."fileKey",
    deck."originalName",
    deck."mimeType",
    deck."fileSize",
    NULL,
    uploader."actorId",
    deck."submittedAt"
FROM "DeckList" AS deck
LEFT JOIN LATERAL (
    SELECT audit."actorId"
    FROM "AuditLog" AS audit
    JOIN "User" AS user_account ON user_account."id" = audit."actorId"
    WHERE audit."entityType" = 'DECK_LIST'
      AND audit."entityId" = deck."id"
      AND audit."action" IN ('DECK_LIST_UPLOADED', 'DECK_LIST_REPLACED')
      AND audit."actorId" IS NOT NULL
    ORDER BY audit."createdAt" DESC, audit."id" DESC
    LIMIT 1
) AS uploader ON TRUE;

CREATE UNIQUE INDEX "DeckListVersion_deckListId_version_key"
    ON "DeckListVersion"("deckListId", "version");

CREATE INDEX "DeckListVersion_deckListId_createdAt_idx"
    ON "DeckListVersion"("deckListId", "createdAt");

ALTER TABLE "DeckListVersion"
    ADD CONSTRAINT "DeckListVersion_deckListId_fkey"
    FOREIGN KEY ("deckListId") REFERENCES "DeckList"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DeckListVersion"
    ADD CONSTRAINT "DeckListVersion_uploadedById_fkey"
    FOREIGN KEY ("uploadedById") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
