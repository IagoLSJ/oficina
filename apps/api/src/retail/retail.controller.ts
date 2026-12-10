import { Body, Controller, Get, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { CreateSaleDto } from './dto/create-sale.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { RetailService } from './retail.service';

@Controller('retail')
export class RetailController {
  constructor(private readonly retail: RetailService) {}

  @Get('sales')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION, UserRole.STOCK_CLERK)
  listSales(@CurrentUser() user: AuthenticatedUser) {
    return this.retail.listSales(user);
  }

  @Post('sales')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION, UserRole.STOCK_CLERK)
  createSale(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSaleDto) {
    return this.retail.createSale(user, dto);
  }

  @Get('purchases')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  listPurchases(@CurrentUser() user: AuthenticatedUser) {
    return this.retail.listPurchases(user);
  }

  @Post('purchases')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  createPurchase(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePurchaseDto) {
    return this.retail.createPurchase(user, dto);
  }

  @Get('suppliers')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  listSuppliers(@CurrentUser() user: AuthenticatedUser) {
    return this.retail.listSuppliers(user);
  }

  @Post('suppliers')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  createSupplier(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSupplierDto) {
    return this.retail.createSupplier(user, dto);
  }
}
