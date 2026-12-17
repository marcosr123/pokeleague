import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PlatformRole,
  PaymentStatus,
  Prisma,
  StoreRole,
  TournamentStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from './store-authorization.service';
import { CreateStoreMemberDto } from './dto/create-store-member.dto';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreMemberDto } from './dto/update-store-member.dto';
import { UpdateStoreDto } from './dto/update-store.dto';

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
  ) {}

  async dashboard(storeId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(tx, storeId, userId, [
        StoreRole.STORE_OWNER, StoreRole.STORE_ORGANIZER, StoreRole.STORE_FINANCE, StoreRole.STORE_JUDGE,
      ]);
      const actor = await tx.user.findUnique({ where: { id: userId }, select: { platformRole: true } });
      const isAdmin = actor?.platformRole === PlatformRole.PLATFORM_ADMIN;
      const membership = isAdmin ? null : await tx.storeMember.findUnique({
        where: { storeId_userId: { storeId, userId } }, select: { role: true },
      });
      const role = membership?.role;
      const canViewDrafts = isAdmin || role === StoreRole.STORE_OWNER || role === StoreRole.STORE_ORGANIZER;
      const canViewFinances = isAdmin || role === StoreRole.STORE_OWNER || role === StoreRole.STORE_FINANCE;
      const canViewDecks = isAdmin || role === StoreRole.STORE_OWNER || role === StoreRole.STORE_ORGANIZER || role === StoreRole.STORE_JUDGE;
      const tournament = { storeId, ...(canViewDrafts ? {} : { status: { not: TournamentStatus.DRAFT } }) };
      const participantCount = await tx.tournamentRegistration.count({ where: { tournament } });
      const payments = canViewFinances ? await tx.tournamentRegistration.findMany({
        where: { tournament, payments: { some: {} } },
        select: { payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } } },
      }) : null;
      const deckListCount = canViewDecks
        ? await tx.deckList.count({ where: { registration: { tournament } } })
        : null;
      return {
        participantCount,
        ...(payments ? { pendingPayments: payments.filter((row) => row.payments[0]?.status === PaymentStatus.UNDER_REVIEW).length } : {}),
        ...(deckListCount !== null ? { deckListCount } : {}),
      };
    });
  }

  async create(dto: CreateStoreDto, userId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const store = await tx.store.create({
          data: {
            name: dto.name.trim(),
            slug: dto.slug,
            description: dto.description,
            logoUrl: dto.logoUrl,
            address: dto.address,
            city: dto.city,
            state: dto.state?.toUpperCase(),
            pixKey: dto.pixKey,
            pixInstructions: dto.pixInstructions,
            status: dto.status,
          },
          select: this.storeSelect,
        });

        await tx.storeMember.create({
          data: {
            storeId: store.id,
            userId,
            role: StoreRole.STORE_OWNER,
          },
        });
        await tx.auditLog.create({
          data: {
            storeId: store.id,
            actorId: userId,
            action: 'STORE_CREATED',
            entityType: 'STORE',
            entityId: store.id,
          },
        });

        return store;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Este slug já está cadastrado.');
      }

      throw error;
    }
  }

  async findAll(userId: string) {
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { platformRole: true },
    });
    if (!actor) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    const isPlatformAdmin = actor.platformRole === PlatformRole.PLATFORM_ADMIN;
    const stores = await this.prisma.store.findMany({
      where: isPlatformAdmin
        ? undefined
        : { members: { some: { userId } } },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        logoUrl: true,
        address: true,
        city: true,
        state: true,
        pixKey: true,
        pixInstructions: true,
        status: true,
        createdAt: true,
        members: {
          where: { userId },
          select: { role: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return stores.map(({ members, ...store }) => {
      const memberRole = members[0]?.role ?? null;
      const canViewFinancialSettings =
        isPlatformAdmin ||
        memberRole === StoreRole.STORE_OWNER ||
        memberRole === StoreRole.STORE_FINANCE;

      if (canViewFinancialSettings) {
        return { ...store, memberRole };
      }

      const { pixKey: _pixKey, pixInstructions: _pixInstructions, ...safeStore } =
        store;
      return { ...safeStore, memberRole };
    });
  }

  async findOne(storeId: string, userId: string) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        userId,
        [
          StoreRole.STORE_OWNER,
          StoreRole.STORE_ORGANIZER,
          StoreRole.STORE_FINANCE,
          StoreRole.STORE_JUDGE,
        ],
      );

      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          logoUrl: true,
          address: true,
          city: true,
          state: true,
          pixKey: true,
          pixInstructions: true,
          status: true,
          createdAt: true,
          members: {
            where: { userId },
            select: { role: true },
          },
        },
      });

      if (!store) {
        throw new NotFoundException('Loja não encontrada.');
      }

      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { platformRole: true },
      });
      const canViewFinancialSettings =
        actor?.platformRole === PlatformRole.PLATFORM_ADMIN ||
        store.members.some(
          ({ role }) =>
            role === StoreRole.STORE_OWNER ||
            role === StoreRole.STORE_FINANCE,
        );

      const { members, ...storeData } = store;
      const memberRole = members[0]?.role ?? null;
      if (canViewFinancialSettings) {
        return { ...storeData, memberRole };
      }

      const {
        pixKey: _pixKey,
        pixInstructions: _pixInstructions,
        ...safeStore
      } = storeData;
      return { ...safeStore, memberRole };
    });
  }

  async update(storeId: string, userId: string, dto: UpdateStoreDto) {
    if (
      dto.name === undefined &&
      dto.slug === undefined &&
      dto.description === undefined &&
      dto.logoUrl === undefined &&
      dto.address === undefined &&
      dto.city === undefined &&
      dto.state === undefined &&
      dto.pixKey === undefined &&
      dto.pixInstructions === undefined &&
      dto.status === undefined
    ) {
      throw new BadRequestException('Informe ao menos um campo para atualizar.');
    }

    return this.runStoreTransaction(
      async (tx) => {
        await this.storeAuthorization.assertMembershipRole(
          tx,
          storeId,
          userId,
          [StoreRole.STORE_OWNER],
        );

        const updated = await tx.store.update({
          where: { id: storeId },
          data: {
            name: dto.name?.trim(),
            slug: dto.slug,
            description: dto.description,
            logoUrl: dto.logoUrl,
            address: dto.address,
            city: dto.city,
            state: dto.state?.toUpperCase(),
            pixKey: dto.pixKey,
            pixInstructions: dto.pixInstructions,
            status: dto.status,
          },
          select: this.storeSelect,
        });
        await tx.auditLog.create({
          data: {
            storeId,
            actorId: userId,
            action: 'STORE_UPDATED',
            entityType: 'STORE',
            entityId: storeId,
            metadata: dto as unknown as Prisma.InputJsonObject,
          },
        });
        return updated;
      },
      'Este slug já está cadastrado.',
    );
  }

  findMembers(storeId: string, userId: string) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        userId,
        [StoreRole.STORE_OWNER],
      );

      return tx.storeMember.findMany({
        where: { storeId },
        select: {
          id: true,
          userId: true,
          role: true,
          createdAt: true,
          user: {
            select: {
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
    });
  }

  findMemberCandidate(storeId: string, actorUserId: string, email: string) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        actorUserId,
        [StoreRole.STORE_OWNER],
      );
      const user = await tx.user.findUnique({
        where: { email: email.toLowerCase() },
        select: {
          id: true,
          name: true,
          email: true,
          deletedAt: true,
          storeMemberships: {
            where: { storeId },
            select: { id: true },
          },
        },
      });
      if (!user || user.deletedAt) {
        throw new NotFoundException('Conta ativa não encontrada.');
      }
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        alreadyMember: user.storeMemberships.length > 0,
      };
    });
  }

  addMember(
    storeId: string,
    actorUserId: string,
    dto: CreateStoreMemberDto,
  ) {
    return this.runStoreTransaction(
      async (tx) => {
        await this.storeAuthorization.assertMembershipRole(
          tx,
          storeId,
          actorUserId,
          [StoreRole.STORE_OWNER],
        );

        const user = await tx.user.findUnique({
          where: { id: dto.userId },
          select: { id: true },
        });
        if (!user) {
          throw new NotFoundException('Usuário não encontrado.');
        }

        const member = await tx.storeMember.create({
          data: {
            storeId,
            userId: dto.userId,
            role: dto.role,
          },
          select: this.storeMemberSelect,
        });
        await tx.auditLog.create({
          data: {
            storeId,
            actorId: actorUserId,
            action: 'STORE_MEMBER_ADDED',
            entityType: 'STORE_MEMBER',
            entityId: member.id,
            metadata: { role: dto.role, memberUserId: dto.userId },
          },
        });
        return member;
      },
      'Este usuário já é membro da loja.',
    );
  }

  updateMember(
    storeId: string,
    memberId: string,
    actorUserId: string,
    dto: UpdateStoreMemberDto,
  ) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        actorUserId,
        [StoreRole.STORE_OWNER],
      );

      const member = await tx.storeMember.findFirst({
        where: { id: memberId, storeId },
        select: { role: true },
      });
      if (!member) {
        throw new NotFoundException('Funcionário não encontrado nesta loja.');
      }

      if (
        member.role === StoreRole.STORE_OWNER &&
        dto.role !== StoreRole.STORE_OWNER
      ) {
        await this.ensureAnotherOwnerExists(tx, storeId);
      }

      const updated = await tx.storeMember.update({
        where: { id: memberId },
        data: { role: dto.role },
        select: this.storeMemberSelect,
      });
      await tx.auditLog.create({
        data: {
          storeId,
          actorId: actorUserId,
          action: 'STORE_MEMBER_ROLE_UPDATED',
          entityType: 'STORE_MEMBER',
          entityId: memberId,
          metadata: { role: dto.role },
        },
      });
      return updated;
    });
  }

  removeMember(storeId: string, memberId: string, actorUserId: string) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        actorUserId,
        [StoreRole.STORE_OWNER],
      );

      const member = await tx.storeMember.findFirst({
        where: { id: memberId, storeId },
        select: { role: true },
      });
      if (!member) {
        throw new NotFoundException('Funcionário não encontrado nesta loja.');
      }

      if (member.role === StoreRole.STORE_OWNER) {
        await this.ensureAnotherOwnerExists(tx, storeId);
      }

      const removed = await tx.storeMember.delete({
        where: { id: memberId },
        select: this.storeMemberSelect,
      });
      await tx.auditLog.create({
        data: {
          storeId,
          actorId: actorUserId,
          action: 'STORE_MEMBER_REMOVED',
          entityType: 'STORE_MEMBER',
          entityId: memberId,
        },
      });
      return removed;
    });
  }

  findAuditLogs(storeId: string, actorUserId: string) {
    return this.runStoreTransaction(async (tx) => {
      await this.storeAuthorization.assertMembershipRole(
        tx,
        storeId,
        actorUserId,
        [StoreRole.STORE_OWNER],
      );
      return tx.auditLog.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  private readonly storeSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    logoUrl: true,
    address: true,
    city: true,
    state: true,
    pixKey: true,
    pixInstructions: true,
    status: true,
    createdAt: true,
  } satisfies Prisma.StoreSelect;

  private readonly storeMemberSelect = {
    id: true,
    storeId: true,
    userId: true,
    role: true,
    createdAt: true,
  } satisfies Prisma.StoreMemberSelect;

  private async ensureAnotherOwnerExists(
    tx: Prisma.TransactionClient,
    storeId: string,
  ) {
    const ownerCount = await tx.storeMember.count({
      where: {
        storeId,
        role: StoreRole.STORE_OWNER,
      },
    });

    if (ownerCount <= 1) {
      throw new ConflictException(
        'A loja precisa manter pelo menos um proprietário.',
      );
    }
  }

  private runStoreTransaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
    uniqueConflictMessage?: string,
  ): Promise<T> {
    return this.prisma
      .$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2034') {
            throw new ConflictException(
              'A operação conflitou com uma alteração simultânea. Tente novamente.',
            );
          }

          if (error.code === 'P2002' && uniqueConflictMessage) {
            throw new ConflictException(uniqueConflictMessage);
          }
        }

        throw error;
      });
  }
}
