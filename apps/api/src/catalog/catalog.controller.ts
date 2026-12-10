import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { StockMovementType, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('services')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION, UserRole.MECHANIC)
  listServices(@CurrentUser() user: AuthenticatedUser) {
    return this.catalog.listServices(user);
  }

  @Post('services')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  createService(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateServiceDto) {
    return this.catalog.createService(user, dto);
  }

  @Patch('services/:id')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
  updateService(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.catalog.updateService(user, id, dto);
  }

  @Get('products')
  @Roles(
    UserRole.OWNER,
    UserRole.ADMIN,
    UserRole.RECEPTION,
    UserRole.MECHANIC,
    UserRole.STOCK_CLERK,
  )
  listProducts(@CurrentUser() user: AuthenticatedUser, @Query('search') search?: string) {
    return this.catalog.listProducts(user, search);
  }

  @Post('products')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  createProduct(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.catalog.createProduct(user, dto);
  }

  @Post('products/:id/stock')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.STOCK_CLERK)
  adjustStock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustStockDto,
  ) {
    return this.catalog.adjustStock(user, id, dto);
  }
}
