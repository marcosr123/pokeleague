import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { UpdateTournamentStatusDto } from './dto/update-tournament-status.dto';
import { UpdateTournamentDto } from './dto/update-tournament.dto';
import { RegistrationsService } from './registrations.service';
import { TournamentsService } from './tournaments.service';

@Controller('tournaments')
@UseGuards(JwtAuthGuard)
export class TournamentsController {
  constructor(
    private readonly tournamentsService: TournamentsService,
    private readonly registrationsService: RegistrationsService,
  ) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTournamentDto,
  ) {
    return this.tournamentsService.create(dto, user.id);
  }

  @Get()
  findAll() {
    return this.tournamentsService.findAll();
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) tournamentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tournamentsService.findOne(tournamentId, user.id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) tournamentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateTournamentDto,
  ) {
    return this.tournamentsService.update(tournamentId, user.id, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) tournamentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateTournamentStatusDto,
  ) {
    return this.tournamentsService.updateStatus(tournamentId, user.id, dto);
  }

  @Post(':id/registrations')
  register(
    @Param('id', ParseUUIDPipe) tournamentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.registrationsService.register(tournamentId, user.id);
  }
}
