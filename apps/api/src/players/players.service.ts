import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { RegistrationStatus, StoreRole } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PlayersService {
  constructor(private prisma: PrismaService) {}

  async me(userId: string) {
    const player = await this.prisma.player.findUnique({ where: { userId }, include: { user: { select: { id: true, name: true, email: true } } } });
    if (!player) throw new NotFoundException('Perfil de jogador não encontrado.');
    return player;
  }

  async update(userId: string, dto: { firstName?: string; lastName?: string; birthYear?: number; playId?: string }) {
    if (!dto.firstName && !dto.lastName && dto.birthYear === undefined && dto.playId === undefined) throw new BadRequestException('Informe ao menos um campo.');
    try {
      return await this.prisma.player.update({
        where: { userId },
        data: {
          firstName: dto.firstName?.trim(),
          lastName: dto.lastName?.trim(),
          birthYear: dto.birthYear,
          playId: dto.playId?.trim() || null,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new BadRequestException('Este Player ID já está cadastrado.');
      throw error;
    }
  }

  registrations(userId: string) {
    return this.prisma.tournamentRegistration.findMany({
      where: { player: { userId } },
      include: { tournament: { include: { store: { select: { id: true, name: true, slug: true } } } }, payments: { orderBy: { createdAt: 'desc' } }, deckList: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async exportData(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        player: {
          include: {
            registrations: {
              include: {
                tournament: { include: { store: { select: { name: true, slug: true } } } },
                payments: true,
                deckList: true,
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        storeMemberships: {
          include: { store: { select: { id: true, name: true, slug: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    return {
      exportedAt: new Date(),
      identity: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
      player: user.player,
      storeMemberships: user.storeMemberships,
    };
  }

  async deleteAccount(userId: string) {
    const anonymizedPasswordHash = await bcrypt.hash(
      randomBytes(48).toString('hex'),
      12,
    );
    return this.prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            deletedAt: true,
            player: { select: { id: true } },
            storeMemberships: {
              select: { storeId: true, role: true },
            },
          },
        });
        if (!user) {
          throw new NotFoundException('Usuário não encontrado.');
        }
        if (user.deletedAt) {
          throw new ConflictException('Esta conta já foi excluída.');
        }

        const activeRegistration = await tx.tournamentRegistration.count({
          where: {
            player: { userId },
            status: {
              in: [
                RegistrationStatus.PENDING_PAYMENT,
                RegistrationStatus.CONFIRMED,
                RegistrationStatus.WAITLIST,
              ],
            },
          },
        });
        if (activeRegistration > 0) {
          throw new ConflictException(
            'Cancele suas inscrições ativas antes de excluir a conta.',
          );
        }

        const ownedStoreIds = user.storeMemberships
          .filter((membership) => membership.role === StoreRole.STORE_OWNER)
          .map((membership) => membership.storeId);
        for (const storeId of ownedStoreIds) {
          const ownerCount = await tx.storeMember.count({
            where: { storeId, role: StoreRole.STORE_OWNER },
          });
          if (ownerCount <= 1) {
            throw new ConflictException(
              'Transfira a propriedade das lojas antes de excluir a conta.',
            );
          }
        }

        const anonymizedName = `Conta removida ${user.id.slice(0, 8)}`;
        await tx.user.update({
          where: { id: userId },
          data: {
            name: anonymizedName,
            email: `deleted+${user.id}@deleted.pokeleague.invalid`,
            passwordHash: anonymizedPasswordHash,
            deletedAt: new Date(),
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
          },
        });

        if (user.player) {
          await tx.player.update({
            where: { id: user.player.id },
            data: {
              firstName: 'Jogador',
              lastName: 'Anonimizado',
              birthYear: 1900,
              playId: null,
            },
          });
          await tx.tournamentRegistration.updateMany({
            where: { playerId: user.player.id },
            data: {
              firstNameSnapshot: 'Jogador',
              lastNameSnapshot: 'Anonimizado',
              birthYearSnapshot: null,
              playIdSnapshot: null,
            },
          });
        }

        await tx.storeMember.deleteMany({ where: { userId } });
        await tx.refreshSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            action: 'ACCOUNT_ANONYMIZED',
            entityType: 'USER',
            entityId: userId,
          },
        });

        return { message: 'Conta excluída.' };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
