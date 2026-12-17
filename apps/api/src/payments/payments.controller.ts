import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Post, UploadedFile, UseGuards, UseInterceptors, Body, Res } from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PaymentsService } from './payments.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(private payments: PaymentsService) {}

  @Get('stores/:storeId/payments')
  storeQueue(@Param('storeId', ParseUUIDPipe) storeId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.storeQueue(storeId, user.id);
  }

  @Get('registrations/:id/payment')
  instructions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.instructions(id, user.id);
  }

  @Post('registrations/:id/payment-proof')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }))
  upload(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.uploadProof(id, user.id, file);
  }

  @Post('payments/:id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.review(id, user.id, true);
  }

  @Post('payments/:id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @CurrentUser() user: AuthenticatedUser) {
    if (!body.reason?.trim()) throw new BadRequestException('Informe o motivo da rejeição.');
    return this.payments.review(id, user.id, false, body.reason.trim());
  }

  @Get('payments/:id/reviews')
  reviews(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.reviews(id, user.id);
  }

  @Get('payments/:id/proof')
  async proof(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const content = await this.payments.proofContent(id, user.id);
    response.setHeader('Content-Type', content.mime);
    response.setHeader('Content-Disposition', `inline; filename="${content.name.replace(/["\r\n]/g, '_')}"`);
    return response.send(content.buffer);
  }

  @Get('registrations/:id/payments')
  history(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.payments.history(id, user.id);
  }
}
