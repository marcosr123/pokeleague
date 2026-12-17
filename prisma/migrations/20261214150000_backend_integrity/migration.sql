ALTER TABLE "User"
ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

ALTER TABLE "Player"
ADD CONSTRAINT "Player_birthYear_check"
CHECK ("birthYear" BETWEEN 1900 AND EXTRACT(YEAR FROM CURRENT_DATE)::integer);

ALTER TABLE "Tournament"
ADD CONSTRAINT "Tournament_maxParticipants_check"
CHECK ("maxParticipants" > 0),
ADD CONSTRAINT "Tournament_entryFeeCents_check"
CHECK ("entryFeeCents" >= 0);

ALTER TABLE "TournamentRegistration"
ADD CONSTRAINT "TournamentRegistration_tournamentPlayer_key"
UNIQUE ("tournamentId", "playerId");

ALTER TABLE "Payment"
ADD CONSTRAINT "Payment_amountCents_check"
CHECK ("amountCents" >= 0),
ADD CONSTRAINT "Payment_proofSize_check"
CHECK ("proofSize" IS NULL OR "proofSize" > 0);

ALTER TABLE "DeckList"
ADD CONSTRAINT "DeckList_fileSize_check"
CHECK ("fileSize" > 0);
