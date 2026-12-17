import { IsEmail } from 'class-validator';

export class FindStoreMemberCandidateDto {
  @IsEmail()
  email!: string;
}
