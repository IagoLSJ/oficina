import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { ServiceOrdersService } from './service-orders.service';

@Public()
@Controller('public/tracking')
export class PublicTrackingController {
  constructor(private readonly serviceOrders: ServiceOrdersService) {}

  @Get(':token')
  getTracking(@Param('token') token: string) {
    return this.serviceOrders.getPublicTracking(token);
  }
}
