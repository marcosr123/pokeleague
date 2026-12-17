import { Prisma } from '../generated/prisma/client.js';

export async function lockTournamentForRegistration(
  tx: Prisma.TransactionClient,
  tournamentId: string,
) {
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "Tournament"
    WHERE "id" = ${tournamentId}
    FOR UPDATE
  `;
}
