import { IsByteLength, IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  @IsByteLength(1, 72)
  password!: string;
}
