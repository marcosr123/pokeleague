import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PlatformRole, Prisma, StoreRole } from '../generated/prisma/client.js';

@Injectable()
export class StoreAuthorizationService {
  async assertMembershipRole(
    tx: Prisma.TransactionClient,
    storeId: string,
    userId: string,
    allowedRoles: readonly StoreRole[],
  ): Promise<void> {
    const actor = await tx.user.findUnique({
      where: { id: userId },
      select: { platformRole: true },
    });
    if (actor?.platformRole === PlatformRole.PLATFORM_ADMIN) {
      return;
    }

    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: {
        members: {
          where: { userId },
          select: {
            role: true,
            user: {
              select: { platformRole: true },
            },
          },
        },
      },
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    const membership = store.members[0];
    if (!membership) {
      throw new ForbiddenException('Você não pertence a esta loja.');
    }

    if (membership.user.platformRole === PlatformRole.PLATFORM_ADMIN) {
      return;
    }

    if (!allowedRoles.includes(membership.role)) {
      throw new ForbiddenException(
        'Você não tem permissão para administrar esta loja.',
      );
    }
  }
}
