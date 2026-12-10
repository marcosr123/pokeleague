import { IsEnum } from 'class-validator';
import { TournamentStatus } from '../../generated/prisma/enums.js';

export class UpdateTournamentStatusDto {
  @IsEnum(TournamentStatus)
  status!: TournamentStatus;
}
