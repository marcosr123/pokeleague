import { Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, UploadedFile, UseGuards, UseInterceptors, Res } from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { DeckListsService } from './deck-lists.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class DeckListsController {
  constructor(private deckLists: DeckListsService) {}

  @Post('registrations/:id/deck-list')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } }))
  upload(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthenticatedUser) {
    return this.deckLists.upload(id, user.id, file);
  }

  @Get('registrations/:id/deck-list')
  getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.deckLists.getForRegistration(id, user.id);
  }

  @Get('tournaments/:id/deck-lists')
  list(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.deckLists.downloadForTournament(id, user.id);
  }

  @Get('registrations/:id/deck-list/file')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const content = await this.deckLists.content(id, user.id);
    response.setHeader('Content-Type', content.mime);
    response.setHeader('Content-Disposition', `attachment; filename="${content.name.replace(/["\r\n]/g, '_')}"`);
    return response.send(content.buffer);
  }

  @Get('registrations/:id/deck-list/versions/:version/file')
  async downloadVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const content = await this.deckLists.versionContent(id, user.id, version);
    response.setHeader('Content-Type', content.mime);
    response.setHeader('Content-Disposition', `attachment; filename="${content.name.replace(/["\r\n]/g, '_')}"`);
    return response.send(content.buffer);
  }
}
