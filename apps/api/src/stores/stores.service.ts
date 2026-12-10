import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StoreRole } from '../generated/prisma/client.js';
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

  async create(dto: CreateStoreDto, userId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const store = await tx.store.create({
          data: {
            name: dto.name.trim(),
            slug: dto.slug,
            description: dto.description,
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

  findAll() {
    return this.prisma.store.findMany({
      select: this.storeSelect,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: this.storeSelect,
    });

    if (!store) {
      throw new NotFoundException('Loja não encontrada.');
    }

    return store;
  }

  async update(storeId: string, userId: string, dto: UpdateStoreDto) {
    if (
      dto.name === undefined &&
      dto.slug === undefined &&
      dto.description === undefined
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

        return tx.store.update({
          where: { id: storeId },
          data: {
            name: dto.name?.trim(),
            slug: dto.slug,
            description: dto.description,
          },
          select: this.storeSelect,
        });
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

        return tx.storeMember.create({
          data: {
            storeId,
            userId: dto.userId,
            role: dto.role,
          },
          select: this.storeMemberSelect,
        });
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

      return tx.storeMember.update({
        where: { id: memberId },
        data: { role: dto.role },
        select: this.storeMemberSelect,
      });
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

      return tx.storeMember.delete({
        where: { id: memberId },
        select: this.storeMemberSelect,
      });
    });
  }

  private readonly storeSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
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
