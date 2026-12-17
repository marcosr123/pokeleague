import { Controller, Get, Param, ParseUUIDPipe, Query, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  RegistrationStatus,
  TournamentStatus,
} from '../generated/prisma/client.js';

@Controller('public')
export class PublicTournamentsController {
  constructor(private prisma: PrismaService) {}

  @Get('tournaments')
  async findAll(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const size = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 20));
    const tournaments = await this.prisma.tournament.findMany({
      where: { status: { in: [TournamentStatus.PUBLISHED, TournamentStatus.IN_PROGRESS] } },
      include: { store: { select: { id: true, name: true, slug: true } } },
      orderBy: { startsAt: 'asc' },
      skip: (currentPage - 1) * size,
      take: size,
    });
    return this.withOccupiedParticipants(tournaments);
  }

  @Get('tournaments/:id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: { id, status: { not: TournamentStatus.DRAFT } },
      include: { store: { select: { id: true, name: true, slug: true } } },
    });
    if (!tournament) return null;
    return (await this.withOccupiedParticipants([tournament]))[0];
  }

  @Get('slug/:slug')
  async findBySlug(@Param('slug') slug: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: { slug, status: { not: TournamentStatus.DRAFT } },
      include: { store: { select: { id: true, name: true, slug: true } } },
    });
    if (!tournament) throw new NotFoundException('Torneio não encontrado.');
    return (await this.withOccupiedParticipants([tournament]))[0];
  }

  private async withOccupiedParticipants<T extends { id: string }>(
    tournaments: T[],
  ) {
    if (tournaments.length === 0) return [];
    const now = new Date();
    const counts = await this.prisma.tournamentRegistration.groupBy({
      by: ['tournamentId'],
      where: {
        tournamentId: { in: tournaments.map(({ id }) => id) },
        OR: [
          { status: RegistrationStatus.CONFIRMED },
          {
            status: RegistrationStatus.PENDING_PAYMENT,
            reservationExpiresAt: { gt: now },
            paymentDeadline: { gt: now },
          },
        ],
      },
      _count: { _all: true },
    });
    const occupiedByTournament = new Map<string, number>();
    for (const { tournamentId, _count } of counts) {
      occupiedByTournament.set(tournamentId, _count._all);
    }
    return tournaments.map((tournament) => ({
      ...tournament,
      occupiedParticipants: occupiedByTournament.get(tournament.id) ?? 0,
    }));
  }
}
