import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ServiceOrderStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ChangeServiceOrderStatusDto } from './dto/change-status.dto';
import { CreateServiceOrderDto } from './dto/create-service-order.dto';
import { ListServiceOrdersDto } from './dto/list-service-orders.dto';
import { ServiceOrdersService } from './service-orders.service';

@Controller('service-orders')
@Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION, UserRole.MECHANIC)
export class ServiceOrdersController {
  constructor(private readonly serviceOrders: ServiceOrdersService) {}

  @Post()
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateServiceOrderDto) {
    return this.serviceOrders.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListServiceOrdersDto) {
    return this.serviceOrders.list(user, query);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.serviceOrders.findOne(user, id);
  }

  @Patch(':id/status')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION, UserRole.MECHANIC)
  changeStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeServiceOrderStatusDto,
  ) {
    return this.serviceOrders.changeStatus(user, id, dto.status as ServiceOrderStatus, dto.note);
  }

  @Post(':id/approval-link')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  createApprovalLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.serviceOrders.createApprovalLink(user, id);
  }

  @Post(':id/tracking-link')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  createTrackingLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.serviceOrders.createTrackingLink(user, id);
  }

  @Post(':id/whatsapp-link')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  createWhatsAppLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.serviceOrders.createWhatsAppLink(user, id);
  }
}
