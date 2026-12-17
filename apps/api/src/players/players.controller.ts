import { Body, Controller, Delete, Get, Patch, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { PlayersService } from './players.service';

@Controller('players/me')
@UseGuards(JwtAuthGuard)
export class PlayersController {
  constructor(private players: PlayersService) {}

  @Get()
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.players.me(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthenticatedUser, @Body() dto: { firstName?: string; lastName?: string; birthYear?: number; playId?: string }) {
    return this.players.update(user.id, dto);
  }

  @Get('registrations')
  registrations(@CurrentUser() user: AuthenticatedUser) {
    return this.players.registrations(user.id);
  }

  @Get('export')
  async exportData(
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ) {
    const data = await this.players.exportData(user.id);
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Content-Disposition', 'attachment; filename="pokeleague-dados.json"');
    return response.send(data);
  }

  @Delete()
  deleteAccount(@CurrentUser() user: AuthenticatedUser) {
    return this.players.deleteAccount(user.id);
  }
}
