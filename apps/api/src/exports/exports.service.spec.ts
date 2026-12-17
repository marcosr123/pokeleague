import { ExportsService } from './exports.service';
import { ForbiddenException } from '@nestjs/common';
import { PaymentStatus, RegistrationStatus, StoreRole } from '../generated/prisma/client.js';
import { StoreAuthorizationService } from '../stores/store-authorization.service';
import * as XLSX from 'xlsx';

describe('ExportsService', () => {
  it('preserves participant columns, Unicode, numeric years and text identifiers in CSV and XLSX', async () => {
    const prisma = {
      tournament: { findUnique: jest.fn().mockResolvedValue({ storeId: 'store-id' }) },
      tournamentRegistration: { findMany: jest.fn().mockResolvedValue([{
        firstNameSnapshot: 'Ána, "Luz"', lastNameSnapshot: '=Teste', birthYearSnapshot: 1997,
        playIdSnapshot: '001234', status: RegistrationStatus.CONFIRMED,
        player: { firstName: 'Outro', lastName: 'Nome', birthYear: 2000, playId: null, user: { email: 'ana@example.test' } },
        payments: [{ status: PaymentStatus.APPROVED }],
      }]) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new ExportsService(prisma as never, { assertMembershipRole: jest.fn() } as never, {} as never);
    const csv = await service.csv('tournament-id', 'user-id');
    expect(csv).toContain('"Ána, ""Luz"""');
    expect(csv).toContain('"\'=Teste"');
    expect(csv).toContain('"001234"');

    const workbook = XLSX.read(await service.xlsx('tournament-id', 'user-id'), { type: 'buffer' });
    expect(workbook.SheetNames).toEqual(['Participantes']);
    const sheet = workbook.Sheets['Participantes'];
    expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })).toEqual([
      ['Nome', 'Sobrenome', 'Ano de nascimento', 'Player ID', 'E-mail', 'Status', 'Status pagamento'],
      ['Ána, "Luz"', "'=Teste", 1997, '001234', 'ana@example.test', 'CONFIRMED', 'APPROVED'],
    ]);
    expect(sheet['C2'].t).toBe('n');
    expect(sheet['D2'].t).toBe('s');
    expect(sheet['B2'].f).toBeUndefined();
  });

  it.each([
    ['csv', 'PARTICIPANTS_CSV'],
    ['xlsx', 'PARTICIPANTS_XLSX'],
  ] as const)('records only the %s export event with its context', async (format, action) => {
    const prisma = {
      tournament: { findUnique: jest.fn().mockResolvedValue({ storeId: 'store-id' }) },
      tournamentRegistration: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const auth = { assertMembershipRole: jest.fn().mockResolvedValue(undefined) };
    const service = new ExportsService(prisma as never, auth as never, {} as never);

    await service[format]('tournament-id', 'user-id', RegistrationStatus.CONFIRMED, PaymentStatus.APPROVED);

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        storeId: 'store-id',
        actorId: 'user-id',
        action,
        entityType: 'TOURNAMENT',
        entityId: 'tournament-id',
        metadata: { registrationStatus: RegistrationStatus.CONFIRMED, paymentStatus: PaymentStatus.APPROVED },
      },
    });
  });

  it('fails the export if the tournament disappears before its audit record', async () => {
    const prisma = {
      tournament: {
        findUnique: jest.fn().mockResolvedValueOnce({ storeId: 'store-id' }).mockResolvedValueOnce(null),
      },
      tournamentRegistration: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn() },
    };
    const service = new ExportsService(
      prisma as never,
      { assertMembershipRole: jest.fn().mockResolvedValue(undefined) } as never,
      {} as never,
    );

    await expect(service.csv('tournament-id', 'user-id')).rejects.toThrow('Torneio não encontrado.');
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('protects TOM spreadsheet fields against spreadsheet formulas', () => {
    const service = new ExportsService({} as any, {} as any, {} as any);
    expect((service as any).safeSpreadsheetText('=HYPERLINK("bad")')).toBe(
      "'=HYPERLINK(\"bad\")",
    );
  });

  it('leaves ordinary TOM fields unchanged', () => {
    const service = new ExportsService({} as any, {} as any, {} as any);
    expect((service as any).safeSpreadsheetText('Ash Ketchum')).toBe('Ash Ketchum');
  });

  it('does not allow a store judge to export payment details', async () => {
    const prisma = {
      tournament: {
        findUnique: jest.fn().mockResolvedValue({ storeId: 'store-id' }),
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
      tournamentRegistration: {
        findMany: jest.fn(),
      },
    };
    const service = new ExportsService(
      prisma as never,
      new StoreAuthorizationService(),
      {} as never,
    );

    await expect(
      service.csv('tournament-id', 'judge-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.tournamentRegistration.findMany).not.toHaveBeenCalled();
  });
});
