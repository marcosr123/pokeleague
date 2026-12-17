import { Controller, Get, Param, ParseUUIDPipe, ParseEnumPipe, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ExportsService } from './exports.service';
import { PaymentStatus, RegistrationStatus } from '../generated/prisma/enums.js';

@Controller('tournaments')
@UseGuards(JwtAuthGuard)
export class ExportsController {
  constructor(private exports: ExportsService) {}

  @Get(':id/participants/export')
  async participants(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: 'csv' | 'xlsx' | 'tom',
    @Query('status', new ParseEnumPipe(RegistrationStatus, { optional: true })) status: RegistrationStatus | undefined,
    @Query('paymentStatus', new ParseEnumPipe(PaymentStatus, { optional: true })) paymentStatus: PaymentStatus | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    if (format === 'tom') {
      const csv = await this.exports.tomCsv(id, user.id);
      response.setHeader('Content-Type','text/csv; charset=utf-8');
      response.setHeader('Content-Disposition','attachment; filename="participantes-tom.csv"');
      return response.send(csv);
    }
    if ((format || 'xlsx') === 'csv') {
      const csv = await this.exports.csv(id, user.id, status, paymentStatus);
      response.setHeader('Content-Type','text/csv; charset=utf-8');
      response.setHeader('Content-Disposition','attachment; filename="participantes.csv"');
      return response.send(csv);
    }
    const buffer = await this.exports.xlsx(id, user.id, status, paymentStatus);
    response.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition','attachment; filename="participantes.xlsx"');
    return response.send(buffer);
  }

  @Get(':id/deck-lists/export')
  async deckZip(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser, @Res() response: Response) {
    response.setHeader('Content-Type','application/zip');
    response.setHeader('Content-Disposition','attachment; filename="deck-lists.zip"');
    const stream = await this.exports.deckZip(id, user.id);
    stream.pipe(response);
  }
}
