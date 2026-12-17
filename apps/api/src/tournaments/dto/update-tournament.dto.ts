import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  IsBoolean,
  IsEnum,
} from 'class-validator';
import { EventType } from '../../generated/prisma/enums.js';

export class UpdateTournamentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  startsAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  maxParticipants?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  entryFeeCents?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(80)
  format?: string;

  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  registrationStartsAt?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  registrationEndsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  requiresDeckList?: boolean;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  deckListDeadline?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  paymentDeadlineHours?: number;
}
