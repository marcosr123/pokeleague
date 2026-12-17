import { ForbiddenException } from '@nestjs/common';
import { PlatformRole, StoreRole } from '../generated/prisma/client.js';
import { StoreAuthorizationService } from './store-authorization.service';
import { StoresService } from './stores.service';

describe('StoresService read authorization', () => {
  it('only lists stores the user belongs to and hides PIX from judges', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'store-1',
            name: 'League Store',
            pixKey: 'private-key',
            pixInstructions: 'private instructions',
            members: [{ role: StoreRole.STORE_JUDGE }],
          },
        ]),
      },
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    const stores = await service.findAll('judge-id');

    expect(prisma.store.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { members: { some: { userId: 'judge-id' } } },
      }),
    );
    expect(stores).toEqual([
      {
        id: 'store-1',
        name: 'League Store',
        memberRole: StoreRole.STORE_JUDGE,
      },
    ]);
  });

  it('returns PIX configuration only to authorized financial roles', async () => {
    const storeRecord = {
      id: 'store-1',
      name: 'League Store',
      pixKey: 'private-key',
      pixInstructions: 'private instructions',
      members: [{ role: StoreRole.STORE_JUDGE }],
    };
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            members: [
              { role: StoreRole.STORE_JUDGE, user: { platformRole: null } },
            ],
          })
          .mockResolvedValueOnce(storeRecord),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    const store = await service.findOne('store-1', 'judge-id');

    expect(store).toEqual({
      id: 'store-1',
      name: 'League Store',
      memberRole: StoreRole.STORE_JUDGE,
    });
  });

  it('includes PIX settings for a store finance member', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            members: [
              { role: StoreRole.STORE_FINANCE, user: { platformRole: null } },
            ],
          })
          .mockResolvedValueOnce({
            id: 'store-1',
            name: 'League Store',
            pixKey: 'private-key',
            pixInstructions: 'private instructions',
            members: [{ role: StoreRole.STORE_FINANCE }],
          }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    await expect(service.findOne('store-1', 'finance-id')).resolves.toMatchObject(
      {
        pixKey: 'private-key',
        pixInstructions: 'private instructions',
      },
    );
  });

  it('rejects users outside a store before returning its details', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({ members: [] }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    await expect(service.findOne('store-1', 'outsider-id')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.store.findUnique).toHaveBeenCalledTimes(1);
  });

  it('rejects store updates by members without the owner role', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({
          members: [
            { role: StoreRole.STORE_JUDGE, user: { platformRole: null } },
          ],
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    await expect(
      service.update('store-1', 'judge-id', { name: 'Alteração indevida' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.store.update).not.toHaveBeenCalled();
  });

  it('does not expose PIX settings to platform-wide store listings', async () => {
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ platformRole: PlatformRole.PLATFORM_ADMIN }),
      },
      store: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'store-1',
            name: 'League Store',
            pixKey: 'private-key',
            pixInstructions: 'private instructions',
            members: [],
          },
        ]),
      },
    };
    const service = new StoresService(
      prisma as never,
      new StoreAuthorizationService(),
    );

    const stores = await service.findAll('admin-id');

    expect(prisma.store.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined }),
    );
    expect(stores[0]).toMatchObject({
      pixKey: 'private-key',
      pixInstructions: 'private instructions',
    });
  });
});
