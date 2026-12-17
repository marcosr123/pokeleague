import { PrismaService } from '../prisma/prisma.service';
import { PublicTournamentsController } from './public-tournaments.controller';

describe('PublicTournamentsController', () => {
  it('does not select PIX settings for a public tournament detail response', async () => {
    const prisma = {
      tournament: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'tournament-id',
          store: { id: 'store-id', name: 'League Store', slug: 'league-store' },
        }),
      },
      tournamentRegistration: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };
    const controller = new PublicTournamentsController(prisma as never);

    const result = await controller.findOne('tournament-id');
    const selection = prisma.tournament.findFirst.mock.calls[0][0].include.store
      .select;

    expect(result).toMatchObject({
      store: { id: 'store-id', name: 'League Store', slug: 'league-store' },
    });
    expect(selection).not.toHaveProperty('pixKey');
    expect(selection).not.toHaveProperty('pixInstructions');
  });

  it('does not select PIX settings for a public tournament slug response', async () => {
    const prisma = {
      tournament: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'tournament-id',
          store: { id: 'store-id', name: 'League Store', slug: 'league-store' },
        }),
      },
      tournamentRegistration: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };
    const controller = new PublicTournamentsController(prisma as never);

    await controller.findBySlug('league-challenge');
    const selection = prisma.tournament.findFirst.mock.calls[0][0].include.store
      .select;

    expect(selection).not.toHaveProperty('pixKey');
    expect(selection).not.toHaveProperty('pixInstructions');
  });

  it('keeps the public tournament list limited to non-financial store fields', async () => {
    const prisma = {
      tournament: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      tournamentRegistration: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };
    const controller = new PublicTournamentsController(
      prisma as unknown as PrismaService,
    );

    await controller.findAll();
    const storeSelection =
      prisma.tournament.findMany.mock.calls[0][0].include.store.select;

    expect(storeSelection).toEqual({ id: true, name: true, slug: true });
  });
});
