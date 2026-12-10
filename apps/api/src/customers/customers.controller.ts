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
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { ListCustomersDto } from './dto/list-customers.dto';
import { CustomersService } from './customers.service';

const officeRoles = [UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION];

@Controller('customers')
@Roles(...officeRoles)
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListCustomersDto) {
    return this.customers.listCustomers(user, query);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCustomerDto) {
    return this.customers.createCustomer(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customers.updateCustomer(user, id, dto);
  }

  @Delete(':id')
  delete(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.deleteCustomer(user, id);
  }

  @Get('vehicles')
  listVehicles(@CurrentUser() user: AuthenticatedUser, @Query('customerId') customerId?: string) {
    return this.customers.listVehicles(user, customerId);
  }

  @Post('vehicles')
  createVehicle(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateVehicleDto) {
    return this.customers.createVehicle(user, dto);
  }

  @Patch('vehicles/:id/owner/:customerId')
  changeVehicleOwner(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) vehicleId: string,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.customers.changeVehicleOwner(user, vehicleId, customerId);
  }
}
