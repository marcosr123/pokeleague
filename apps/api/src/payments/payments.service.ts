import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { basename, extname } from 'node:path';
import { PaymentStatus, PlatformRole, RegistrationStatus, StoreRole, TournamentStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import { StorageService } from '../storage/storage.service';
import { lockTournamentForRegistration } from '../tournaments/registration-lock';

@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService, private auth: StoreAuthorizationService, private storage: StorageService) {}

  async storeQueue(storeId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.auth.assertMembershipRole(tx, storeId, userId, [
        StoreRole.STORE_OWNER,
        StoreRole.STORE_FINANCE,
      ]);
      const actor = await tx.user.findUnique({
        where: { id: userId },
        select: { platformRole: true },
      });
      const membership = actor?.platformRole === PlatformRole.PLATFORM_ADMIN
        ? null
        : await tx.storeMember.findUnique({
            where: { storeId_userId: { storeId, userId } },
            select: { role: true },
          });
      const canViewDrafts = actor?.platformRole === PlatformRole.PLATFORM_ADMIN ||
        membership?.role === StoreRole.STORE_OWNER;
      const registrations = await tx.tournamentRegistration.findMany({
        where: {
          tournament: {
            storeId,
            ...(canViewDrafts ? {} : { status: { not: TournamentStatus.DRAFT } }),
          },
          payments: { some: {} },
        },
        select: {
          id: true,
          firstNameSnapshot: true,
          lastNameSnapshot: true,
          entryFeeCents: true,
          player: { select: { firstName: true, lastName: true } },
          tournament: { select: { id: true, name: true, startsAt: true } },
          payments: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true, status: true, proofOriginalName: true, reviewedAt: true },
          },
        },
        orderBy: [{ tournament: { startsAt: 'asc' } }, { createdAt: 'asc' }],
      });
      return registrations.flatMap(({ tournament, payments, ...participant }) =>
        payments.map((payment) => ({
          tournament: { id: tournament.id, name: tournament.name },
          participant,
          payment,
        })),
      );
    });
  }

  async instructions(registrationId: string, userId: string) {
    const registration = await this.prisma.tournamentRegistration.findUnique({
      where: { id: registrationId },
      include: { tournament: { include: { store: true } }, player: true },
    });
    if (!registration || registration.player.userId !== userId) throw new NotFoundException('Inscrição não encontrada.');
    return {
      pixKey: registration.tournament.store.pixKey,
      pixInstructions: registration.tournament.store.pixInstructions,
      amountCents: registration.entryFeeCents,
      paymentDeadline: registration.paymentDeadline,
    };
  }

  async uploadProof(registrationId: string, userId: string, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Comprovante é obrigatório.');
    const mimeType = file.mimetype.split(';', 1)[0].trim().toLowerCase();
    const extension = extname(basename(file.originalname)).toLowerCase();
    const allowedExtensions: Record<string, string[]> = {
      'application/pdf': ['.pdf'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
    };
    if (!allowedExtensions[mimeType]?.includes(extension)) {
      throw new BadRequestException('Formato de comprovante inválido.');
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Arquivo deve ter até 10 MB e não pode ser vazio.');
    }
    try {
      this.storage.validateContent(file.buffer, mimeType);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Conteúdo do comprovante inválido.');
    }

    let savedKey: string | undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const initialRegistration = await tx.tournamentRegistration.findUnique({
          where: { id: registrationId },
          select: { tournamentId: true, player: { select: { userId: true } } },
        });
        if (!initialRegistration || initialRegistration.player.userId !== userId) {
          throw new NotFoundException('Inscrição não encontrada.');
        }
        await lockTournamentForRegistration(tx, initialRegistration.tournamentId);

        const registration = await tx.tournamentRegistration.findUnique({
          where: { id: registrationId },
          include: { player: true, payments: true, tournament: true },
        });
        if (!registration || registration.player.userId !== userId) {
          throw new NotFoundException('Inscrição não encontrada.');
        }
        if (registration.status !== RegistrationStatus.PENDING_PAYMENT) {
          throw new ForbiddenException('Inscrição não está aguardando pagamento.');
        }
        const now = new Date();
        if (
          !registration.reservationExpiresAt ||
          registration.reservationExpiresAt <= now ||
          !registration.paymentDeadline ||
          registration.paymentDeadline <= now
        ) {
          throw new ForbiddenException('O prazo para envio do comprovante expirou.');
        }
        if (
          registration.payments.some(
            (payment) =>
              payment.status === PaymentStatus.UNDER_REVIEW ||
              payment.status === PaymentStatus.APPROVED,
          )
        ) {
          throw new BadRequestException(
            'Já existe um comprovante aguardando revisão ou aprovado.',
          );
        }

        const originalName = basename(file.originalname);
        savedKey = await this.storage.save(
          'payments',
          originalName,
          file.buffer,
        );
        const payment = await tx.payment.create({
          data: {
            registrationId,
            amountCents: registration.entryFeeCents,
            status: PaymentStatus.UNDER_REVIEW,
            proofKey: savedKey,
            proofOriginalName: originalName,
            proofMimeType: mimeType,
            proofSize: file.size,
          },
          select: {
            id: true,
            registrationId: true,
            amountCents: true,
            status: true,
            proofOriginalName: true,
            proofMimeType: true,
            proofSize: true,
            createdAt: true,
            updatedAt: true,
          },
        });
        await tx.auditLog.create({
          data: {
            storeId: registration.tournament.storeId,
            actorId: userId,
            action: 'PAYMENT_PROOF_UPLOADED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: { registrationId, fileName: originalName, fileSize: file.size },
          },
        });
        return payment;
      });
    } catch (error) {
      if (savedKey) await this.storage.remove(savedKey);
      throw error;
    }
  }

  async review(paymentId: string, userId: string, approve: boolean, reason?: string) {
    const normalizedReason = reason?.trim();
    if (!approve && !normalizedReason) {
      throw new BadRequestException('Informe o motivo da rejeição.');
    }

    return this.prisma.$transaction(async (tx) => {
      const initialPayment = await tx.payment.findUnique({
        where: { id: paymentId },
        select: {
          registration: {
            select: {
              tournamentId: true,
              tournament: { select: { storeId: true } },
            },
          },
        },
      });
      if (!initialPayment) throw new NotFoundException('Pagamento não encontrado.');
      await this.auth.assertMembershipRole(
        tx,
        initialPayment.registration.tournament.storeId,
        userId,
        [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
      );
      await lockTournamentForRegistration(
        tx,
        initialPayment.registration.tournamentId,
      );

      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          registration: {
            include: { tournament: true },
          },
        },
      });
      if (!payment) throw new NotFoundException('Pagamento não encontrado.');
      await this.auth.assertMembershipRole(
        tx,
        payment.registration.tournament.storeId,
        userId,
        [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
      );
      if (payment.status !== PaymentStatus.UNDER_REVIEW) {
        throw new BadRequestException(
          'Este pagamento não está aguardando revisão.',
        );
      }
      const registration = await tx.tournamentRegistration.findUniqueOrThrow({
        where: { id: payment.registrationId },
        select: {
          status: true,
          reservationExpiresAt: true,
          paymentDeadline: true,
        },
      });
      const now = new Date();
      if (
        registration.status !== RegistrationStatus.PENDING_PAYMENT ||
        !registration.reservationExpiresAt ||
        registration.reservationExpiresAt <= now ||
        !registration.paymentDeadline ||
        registration.paymentDeadline <= now
      ) {
        throw new BadRequestException(
          'A inscrição não possui uma reserva válida para revisão.',
        );
      }

      const status = approve ? PaymentStatus.APPROVED : PaymentStatus.REJECTED;
      await tx.paymentReview.create({
        data: {
          paymentId,
          reviewerId: userId,
          status,
          reason: approve ? null : normalizedReason,
        },
      });
      const updated = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status,
          reviewedAt: new Date(),
          reviewedBy: userId,
          rejectionReason: approve ? null : normalizedReason,
        },
        select: {
          id: true,
          registrationId: true,
          amountCents: true,
          status: true,
          proofOriginalName: true,
          proofMimeType: true,
          proofSize: true,
          reviewedAt: true,
          rejectionReason: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      await tx.tournamentRegistration.update({
        where: { id: payment.registrationId },
        data: { status: approve ? RegistrationStatus.CONFIRMED : RegistrationStatus.PENDING_PAYMENT },
      });
      await tx.auditLog.create({
        data: {
          storeId: payment.registration.tournament.storeId,
          actorId: userId,
          action: approve ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
          entityType: 'PAYMENT',
          entityId: paymentId,
          metadata: { reason: normalizedReason || null, registrationId: payment.registrationId },
        },
      });
      return updated;
    });
  }

  async proof(paymentId: string, userId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { registration: { include: { player: true, tournament: true } } } });
    if (!payment) throw new NotFoundException('Comprovante não encontrado.');
    const isOwner = payment.registration.player.userId === userId;
    if (!isOwner) {
      await this.auth.assertMembershipRole(
        this.prisma,
        payment.registration.tournament.storeId,
        userId,
        [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
      );
    }
    if (!payment.proofKey) throw new NotFoundException('Comprovante não enviado.');
    await this.prisma.auditLog.create({
      data: {
        storeId: payment.registration.tournament.storeId,
        actorId: userId,
        action: 'PAYMENT_PROOF_DOWNLOADED',
        entityType: 'PAYMENT',
        entityId: paymentId,
      },
    });
    return { key: payment.proofKey, name: payment.proofOriginalName, mime: payment.proofMimeType };
  }

  async proofContent(paymentId: string, userId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { registration: { include: { player: true, tournament: true } } },
    });
    if (!payment) throw new NotFoundException('Comprovante não encontrado.');
    const isOwner = payment.registration.player.userId === userId;
    if (!isOwner) {
      await this.auth.assertMembershipRole(
        this.prisma,
        payment.registration.tournament.storeId,
        userId,
        [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
      );
    }
    if (!payment.proofKey) throw new NotFoundException('Comprovante não enviado.');
    return {
      buffer: await this.storage.read(payment.proofKey),
      name: payment.proofOriginalName || 'comprovante',
      mime: payment.proofMimeType || 'application/octet-stream',
    };
  }

  async reviews(paymentId: string, userId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { registration: { include: { tournament: true } } },
    });
    if (!payment) throw new NotFoundException('Pagamento não encontrado.');
    await this.auth.assertMembershipRole(
      this.prisma,
      payment.registration.tournament.storeId,
      userId,
      [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
    );
    return this.prisma.paymentReview.findMany({
      where: { paymentId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async history(registrationId: string, userId: string) {
    const registration = await this.prisma.tournamentRegistration.findUnique({
      where: { id: registrationId },
      include: { player: true },
    });
    if (!registration || registration.player.userId !== userId) {
      throw new NotFoundException('Inscrição não encontrada.');
    }
    return this.prisma.payment.findMany({
      where: { registrationId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        amountCents: true,
        status: true,
        proofOriginalName: true,
        proofMimeType: true,
        proofSize: true,
        reviewedAt: true,
        rejectionReason: true,
        createdAt: true,
        updatedAt: true,
        reviews: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            reviewerId: true,
            status: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    });
  }
}
