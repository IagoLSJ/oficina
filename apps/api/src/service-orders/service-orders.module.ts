import { Module } from '@nestjs/common';
import { ServiceOrdersController } from './service-orders.controller';
import { PublicQuotesController } from './public-quotes.controller';
import { PublicTrackingController } from './public-tracking.controller';
import { ServiceOrdersService } from './service-orders.service';

@Module({
  controllers: [ServiceOrdersController, PublicQuotesController, PublicTrackingController],
  providers: [ServiceOrdersService],
})
export class ServiceOrdersModule {}
