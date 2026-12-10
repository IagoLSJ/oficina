import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { FinanceService } from './finance.service';

@Controller('service-orders/:serviceOrderId/payments')
@Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
export class PaymentsController {
  constructor(private readonly finance: FinanceService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('serviceOrderId', ParseUUIDPipe) serviceOrderId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.finance.createPayment(user, serviceOrderId, dto);
  }
}
