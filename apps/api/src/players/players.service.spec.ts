import { ConflictException } from '@nestjs/common';
import { RegistrationStatus, StoreRole } from '../generated/prisma/client.js';
import { PlayersService } from './players.service';

describe('PlayersService account anonymization', () => {
  function makeTransaction(overrides: Record<string, unknown> = {}) {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'user-id-12345678',
          deletedAt: null,
          player: { id: 'player-id' },
          storeMemberships: [],
        }),
        update: jest.fn().mockResolvedValue(undefined),
      },
      tournamentRegistration: {
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      storeMember: {
        count: jest.fn().mockResolvedValue(2),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      player: {
        update: jest.fn().mockResolvedValue(undefined),
      },
      refreshSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue(undefined),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      payment: {
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      ...overrides,
    };
    return tx;
  }

  it('anonymizes personal data and preserves registration, payment, and audit history', async () => {
    const tx = makeTransaction();
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new PlayersService(prisma as never);

    await expect(service.deleteAccount('user-id-12345678')).resolves.toEqual({
      message: 'Conta excluída.',
    });

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-id-12345678' },
        data: expect.objectContaining({
          email: 'deleted+user-id-12345678@deleted.pokeleague.invalid',
          deletedAt: expect.any(Date),
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        }),
      }),
    );
    expect(tx.player.update).toHaveBeenCalledWith({
      where: { id: 'player-id' },
      data: {
        firstName: 'Jogador',
        lastName: 'Anonimizado',
        birthYear: 1900,
        playId: null,
      },
    });
    expect(tx.tournamentRegistration.updateMany).toHaveBeenCalledWith({
      where: { playerId: 'player-id' },
      data: {
        firstNameSnapshot: 'Jogador',
        lastNameSnapshot: 'Anonimizado',
        birthYearSnapshot: null,
        playIdSnapshot: null,
      },
    });
    expect(tx.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-id-12345678', revokedAt: null },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorId: 'user-id-12345678',
        action: 'ACCOUNT_ANONYMIZED',
        entityType: 'USER',
        entityId: 'user-id-12345678',
      },
    });
    expect(tx.payment.updateMany).not.toHaveBeenCalled();
    expect(tx.payment.deleteMany).not.toHaveBeenCalled();
    expect(tx.auditLog.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.deleteMany).not.toHaveBeenCalled();
    expect(tx.user.update.mock.invocationCallOrder[0]).toBeLessThan(
      tx.auditLog.create.mock.invocationCallOrder[0],
    );
  });

  it('retains the active-registration safeguard', async () => {
    const tx = makeTransaction();
    tx.tournamentRegistration.count.mockResolvedValue(1);
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new PlayersService(prisma as never);

    await expect(
      service.deleteAccount('user-id-12345678'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('requires ownership transfer before anonymizing the sole store owner', async () => {
    const tx = makeTransaction();
    tx.user.findUnique.mockResolvedValue({
      id: 'user-id-12345678',
      deletedAt: null,
      player: { id: 'player-id' },
      storeMemberships: [
        { storeId: 'store-id', role: StoreRole.STORE_OWNER },
      ],
    });
    tx.storeMember.count.mockResolvedValue(1);
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new PlayersService(prisma as never);

    await expect(
      service.deleteAccount('user-id-12345678'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('does not anonymize an account more than once', async () => {
    const tx = makeTransaction();
    tx.user.findUnique.mockResolvedValue({
      id: 'user-id-12345678',
      deletedAt: new Date(),
      player: null,
      storeMemberships: [],
    });
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new PlayersService(prisma as never);

    await expect(
      service.deleteAccount('user-id-12345678'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.tournamentRegistration.count).not.toHaveBeenCalled();
  });
});
