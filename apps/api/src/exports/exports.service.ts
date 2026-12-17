import { Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus, RegistrationStatus, StoreRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import { StorageService } from '../storage/storage.service';
import * as XLSX from 'xlsx';
import { PassThrough, Readable } from 'stream';

@Injectable()
export class ExportsService {
  constructor(private prisma: PrismaService, private auth: StoreAuthorizationService, private storage: StorageService) {}

  private async participants(
    tournamentId: string,
    userId: string,
    registrationStatus?: RegistrationStatus,
    paymentStatus?: PaymentStatus,
  ) {
    const tournament = await this.prisma.tournament.findUnique({ where: { id: tournamentId } });
    if (!tournament) throw new NotFoundException('Torneio não encontrado.');
    await this.auth.assertMembershipRole(
      this.prisma,
      tournament.storeId,
      userId,
      [StoreRole.STORE_OWNER, StoreRole.STORE_FINANCE],
    );
    return this.prisma.tournamentRegistration.findMany({
      where: {
        tournamentId,
        ...(registrationStatus ? { status: registrationStatus } : {}),
        ...(paymentStatus ? { payments: { some: { status: paymentStatus } } } : {}),
      },
      include: { player: { include: { user: true } }, payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async recordExport(
    tournamentId: string,
    userId: string,
    action: string,
    registrationStatus?: RegistrationStatus,
    paymentStatus?: PaymentStatus,
  ) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: { storeId: true },
    });
    if (!tournament) throw new NotFoundException('Torneio não encontrado.');
    await this.prisma.auditLog.create({
      data: {
        storeId: tournament.storeId,
        actorId: userId,
        action,
        entityType: 'TOURNAMENT',
        entityId: tournamentId,
        metadata: { registrationStatus: registrationStatus || null, paymentStatus: paymentStatus || null },
      },
    });
  }

  async csv(
    tournamentId: string,
    userId: string,
    registrationStatus?: RegistrationStatus,
    paymentStatus?: PaymentStatus,
  ) {
    const rows = await this.participants(tournamentId, userId, registrationStatus, paymentStatus);
    const header = ['Nome','Sobrenome','Ano de nascimento','Player ID','E-mail','Status','Status pagamento'];
    const data = rows.map(r => [r.firstNameSnapshot || r.player.firstName, r.lastNameSnapshot || r.player.lastName, r.birthYearSnapshot || r.player.birthYear, r.playIdSnapshot || r.player.playId || '', r.player.user.email, r.status, r.payments[0]?.status || 'PENDING']);
    const safeCsvValue = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [header, ...data].map(row => row.map(safeCsvValue).join(',')).join('\n');
    await this.recordExport(tournamentId, userId, 'PARTICIPANTS_CSV', registrationStatus, paymentStatus);
    return '\ufeff' + csv;
  }

  async tomCsv(tournamentId: string, userId: string) {
    const rows = await this.participants(tournamentId, userId);
    await this.recordExport(tournamentId, userId, 'PARTICIPANTS_TOM_CSV');
    const header = ['Nome','Sobrenome','Ano de nascimento','Player ID','E-mail','Status','Status pagamento'];
    const data = rows
      .filter(row => row.status === RegistrationStatus.CONFIRMED)
      .map(row => [
        row.firstNameSnapshot || row.player.firstName,
        row.lastNameSnapshot || row.player.lastName,
        row.birthYearSnapshot || row.player.birthYear,
        row.playIdSnapshot || row.player.playId || '',
        row.player.user.email,
        'CONFIRMADO',
        'APROVADO',
      ]);
    const safeCsvValue = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    return '\ufeff' + [header, ...data].map(row => row.map(safeCsvValue).join(',')).join('\n');
  }

  async xlsx(
    tournamentId: string,
    userId: string,
    registrationStatus?: RegistrationStatus,
    paymentStatus?: PaymentStatus,
  ) {
    const rows = await this.participants(tournamentId, userId, registrationStatus, paymentStatus);
    const data = rows.map(r => ({
      Nome: this.safeSpreadsheetText(r.firstNameSnapshot || r.player.firstName),
      Sobrenome: this.safeSpreadsheetText(r.lastNameSnapshot || r.player.lastName),
      'Ano de nascimento': r.birthYearSnapshot || r.player.birthYear,
      'Player ID': r.playIdSnapshot || r.player.playId || '',
      'E-mail': r.player.user.email,
      Status: r.status,
      'Status pagamento': r.payments[0]?.status || 'PENDING',
    }));
    const sheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Participantes');
    const output = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    await this.recordExport(tournamentId, userId, 'PARTICIPANTS_XLSX', registrationStatus, paymentStatus);
    return output;
  }

  private safeSpreadsheetText(value: string) {
    return /^[=+\-@]/.test(value) ? `'${value}` : value;
  }

  async deckZip(tournamentId: string, userId: string) {
    const tournament = await this.prisma.tournament.findUnique({ where: { id: tournamentId } });
    if (!tournament) throw new NotFoundException('Torneio não encontrado.');
    await this.auth.assertMembershipRole(this.prisma, tournament.storeId, userId, [StoreRole.STORE_OWNER, StoreRole.STORE_ORGANIZER, StoreRole.STORE_JUDGE]);
    await this.prisma.auditLog.create({
      data: {
        storeId: tournament.storeId,
        actorId: userId,
        action: 'DECK_LISTS_ZIP_EXPORTED',
        entityType: 'TOURNAMENT',
        entityId: tournamentId,
      },
    });
    const deckLists = await this.prisma.deckList.findMany({ where: { registration: { tournamentId } }, include: { registration: { include: { player: true } } } });
    const stream = new PassThrough();
    interface ZipArchive {
      pipe(destination: PassThrough): void;
      append(source: Readable, options: { name: string }): void;
      finalize(): Promise<void>;
      on(event: 'error', handler: (error: Error) => void): this;
    }
    const createArchive = (await import('archiver')).default as unknown as (
      format: 'zip',
      options: { zlib: { level: number } },
    ) => ZipArchive;
    const archive = createArchive('zip', { zlib: { level: 9 } });
    archive.on('error', error => stream.destroy(error));
    archive.pipe(stream);
    for (const deck of deckLists) {
      const buffer = await this.storage.read(deck.fileKey);
      const safeName = `${deck.registration.player.firstName}-${deck.registration.player.lastName}-${deck.registrationId}-${deck.originalName}`.replace(/[^a-zA-Z0-9_.-]/g,'_');
      archive.append(Readable.from(buffer), { name: safeName });
    }
    void archive.finalize();
    return stream;
  }
}
