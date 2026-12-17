import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  IsBoolean,
  IsEnum,
} from 'class-validator';
import { EventType } from '../../generated/prisma/enums.js';

export class CreateTournamentDto {
  @IsUUID()
  storeId!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  startsAt!: string;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  maxParticipants!: number;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  entryFeeCents!: number;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(80)
  format!: string;

  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  registrationStartsAt?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  registrationEndsAt?: string;

  @IsOptional()
  @IsBoolean()
  requiresDeckList?: boolean;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  deckListDeadline?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  paymentDeadlineHours?: number;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(100)
  slug?: string;
}
