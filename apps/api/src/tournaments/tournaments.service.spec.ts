import { PlatformRole, StoreRole } from '../generated/prisma/client.js';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import { TournamentsService } from './tournaments.service';

describe('TournamentsService participant financial details', () => {
  async function getParticipantSelect(
    role: StoreRole,
    platformRole: PlatformRole | null = null,
  ) {
    const tx = {
      tournament: {
        findUnique: jest.fn().mockResolvedValue({ storeId: 'store-id' }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({
          members: [{ role, user: { platformRole: null } }],
        }),
      },
      storeMember: {
        findUnique: jest.fn().mockResolvedValue({ role }),
      },
      tournamentRegistration: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new TournamentsService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    await service.findParticipants('tournament-id', 'member-id');
    return tx.tournamentRegistration.findMany.mock.calls[0][0].select;
  }

  it('omits payment status, proof name, and deadline for store judges', async () => {
    const select = await getParticipantSelect(StoreRole.STORE_JUDGE);

    expect(select).not.toHaveProperty('payments');
    expect(select).not.toHaveProperty('paymentDeadline');
  });

  it('includes payment details for finance members', async () => {
    const select = await getParticipantSelect(StoreRole.STORE_FINANCE);

    expect(select).toHaveProperty('payments');
    expect(select).toHaveProperty('paymentDeadline', true);
  });
});
