import { IsEnum } from 'class-validator';
import { StoreRole } from '../../generated/prisma/enums.js';

export class UpdateStoreMemberDto {
  @IsEnum(StoreRole)
  role!: StoreRole;
}
