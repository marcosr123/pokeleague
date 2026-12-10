import {
  IsByteLength,
  IsDateString,
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @IsByteLength(1, 72)
  password!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  name!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  pokemonPlayerId!: string;
}
