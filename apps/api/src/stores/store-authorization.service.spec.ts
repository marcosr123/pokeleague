import { ForbiddenException } from '@nestjs/common';
import { PlatformRole, StoreRole } from '../generated/prisma/client.js';
import { StoreAuthorizationService } from './store-authorization.service';

describe('StoreAuthorizationService', () => {
  const service = new StoreAuthorizationService();

  it('allows a platform administrator without store membership', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: PlatformRole.PLATFORM_ADMIN }),
      },
    } as any;

    await expect(
      service.assertMembershipRole(tx, 'store-id', 'admin-id', [StoreRole.STORE_OWNER]),
    ).resolves.toBeUndefined();
  });

  it('rejects a user outside the store', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({ members: [] }),
      },
    } as any;

    await expect(
      service.assertMembershipRole(tx, 'store-id', 'player-id', [StoreRole.STORE_OWNER]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a member with insufficient role', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ platformRole: null }),
      },
      store: {
        findUnique: jest.fn().mockResolvedValue({
          members: [{ role: StoreRole.STORE_JUDGE, user: { platformRole: null } }],
        }),
      },
    } as any;

    await expect(
      service.assertMembershipRole(tx, 'store-id', 'judge-id', [StoreRole.STORE_OWNER]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
