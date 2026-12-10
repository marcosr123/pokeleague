import { IsEnum, IsUUID } from 'class-validator';
import { StoreRole } from '../../generated/prisma/enums.js';

export class CreateStoreMemberDto {
  @IsUUID()
  userId!: string;

  @IsEnum(StoreRole)
  role!: StoreRole;
}
