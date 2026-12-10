import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { PaymentsController } from './payments.controller';

@Module({ controllers: [FinanceController, PaymentsController], providers: [FinanceService] })
export class FinanceModule {}
