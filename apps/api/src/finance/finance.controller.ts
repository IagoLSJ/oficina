import { Body, Controller, Get, Post } from '@nestjs/common';
import { CashMovementType, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CashMovementDto } from './dto/cash-movement.dto';
import { CloseCashDto } from './dto/close-cash.dto';
import { OpenCashDto } from './dto/open-cash.dto';
import { FinanceService } from './finance.service';

@Controller('cash-register')
@Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.RECEPTION)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('current')
  current(@CurrentUser() user: AuthenticatedUser) {
    return this.finance.currentCash(user);
  }

  @Post('open')
  open(@CurrentUser() user: AuthenticatedUser, @Body() dto: OpenCashDto) {
    return this.finance.openCash(user, dto);
  }

  @Post('supply')
  supply(@CurrentUser() user: AuthenticatedUser, @Body() dto: CashMovementDto) {
    return this.finance.moveCash(user, CashMovementType.SUPPLY, dto);
  }

  @Post('withdrawal')
  withdrawal(@CurrentUser() user: AuthenticatedUser, @Body() dto: CashMovementDto) {
    return this.finance.moveCash(user, CashMovementType.WITHDRAWAL, dto);
  }

  @Post('close')
  close(@CurrentUser() user: AuthenticatedUser, @Body() dto: CloseCashDto) {
    return this.finance.closeCash(user, dto);
  }
}
