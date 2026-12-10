import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { RespondQuoteDto } from './dto/respond-quote.dto';
import { ServiceOrdersService } from './service-orders.service';

@Public()
@Controller('public/quotes')
export class PublicQuotesController {
  constructor(private readonly serviceOrders: ServiceOrdersService) {}

  @Get(':token')
  getQuote(@Param('token') token: string) {
    return this.serviceOrders.getPublicQuote(token);
  }

  @Post(':token/respond')
  respond(@Param('token') token: string, @Body() dto: RespondQuoteDto, @Req() request: Request) {
    return this.serviceOrders.respondToPublicQuote(
      token,
      dto.approved,
      dto.note,
      request.ip ?? '',
      request.get('user-agent') ?? '',
    );
  }
}
