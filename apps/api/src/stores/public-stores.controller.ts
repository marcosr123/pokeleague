import { Controller, Get, Param, Query, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StoreStatus } from '../generated/prisma/enums.js';

@Controller('public/stores')
export class PublicStoresController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  findAll(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const size = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 20));
    return this.prisma.store.findMany({
      where: { status: StoreStatus.ACTIVE },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        logoUrl: true,
        city: true,
        state: true,
      },
      orderBy: { name: 'asc' },
      skip: (currentPage - 1) * size,
      take: size,
    });
  }

  @Get(':slug')
  async findBySlug(@Param('slug') slug: string) {
    const store = await this.prisma.store.findFirst({
      where: { slug, status: StoreStatus.ACTIVE },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        logoUrl: true,
        address: true,
        city: true,
        state: true,
        tournaments: {
          where: { status: { in: ['PUBLISHED', 'IN_PROGRESS'] } },
          select: {
            id: true,
            name: true,
            slug: true,
            startsAt: true,
            entryFeeCents: true,
            format: true,
            status: true,
          },
          orderBy: { startsAt: 'asc' },
        },
      },
    });
    if (!store) throw new NotFoundException('Loja não encontrada.');
    return store;
  }
}
