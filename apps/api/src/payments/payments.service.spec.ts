import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StoreRole } from '../generated/prisma/client.js';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import { PaymentsService } from './payments.service';

describe('PaymentsService proof authorization', () => {
  it('does not let a store judge read a payment proof', async () => {
    const prisma = {
      payment: {
        findUnique: jest.fn().mockResolvedValue({
          proofKey: 'private/proof.pdf',
          registration: {
            player: { userId: 'player-user' },
            tournament: { storeId: 'store-id' },
          },
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({
          members: [
            { role: StoreRole.STORE_JUDGE, user: { platformRole: null } },
          ],
        }),
      },
    };
    const storage = { read: jest.fn() };
    const service = new PaymentsService(
      prisma as never,
      new StoreAuthorizationService(),
      storage as never,
    );

    await expect(
      service.proofContent('payment-id', 'judge-user'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('requires a non-empty reason before rejecting a payment', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new PaymentsService(
      prisma as never,
      new StoreAuthorizationService(),
      {} as never,
    );

    await expect(
      service.review('payment-id', 'finance-user', false, '   '),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
