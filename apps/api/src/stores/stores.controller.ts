import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateStoreMemberDto } from './dto/create-store-member.dto';
import { CreateStoreDto } from './dto/create-store.dto';
import { FindStoreMemberCandidateDto } from './dto/find-store-member-candidate.dto';
import { UpdateStoreMemberDto } from './dto/update-store-member.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { StoresService } from './stores.service';

@Controller('stores')
@UseGuards(JwtAuthGuard)
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStoreDto,
  ) {
    return this.storesService.create(dto, user.id);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.storesService.findAll(user.id);
  }

  @Get(':storeId')
  findOne(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.storesService.findOne(storeId, user.id);
  }

  @Get(':storeId/dashboard')
  dashboard(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.storesService.dashboard(storeId, user.id);
  }

  @Patch(':storeId')
  update(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStoreDto,
  ) {
    return this.storesService.update(storeId, user.id, dto);
  }

  @Get(':storeId/members')
  findMembers(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.storesService.findMembers(storeId, user.id);
  }

  @Get(':storeId/members/candidate')
  findMemberCandidate(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: FindStoreMemberCandidateDto,
  ) {
    return this.storesService.findMemberCandidate(
      storeId,
      user.id,
      query.email,
    );
  }

  @Post(':storeId/members')
  addMember(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStoreMemberDto,
  ) {
    return this.storesService.addMember(storeId, user.id, dto);
  }

  @Patch(':storeId/members/:memberId')
  updateMember(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStoreMemberDto,
  ) {
    return this.storesService.updateMember(
      storeId,
      memberId,
      user.id,
      dto,
    );
  }

  @Delete(':storeId/members/:memberId')
  removeMember(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.storesService.removeMember(storeId, memberId, user.id);
  }

  @Get(':storeId/audit')
  findAuditLogs(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.storesService.findAuditLogs(storeId, user.id);
  }
}
