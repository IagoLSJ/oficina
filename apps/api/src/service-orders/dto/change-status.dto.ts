import { ServiceOrderStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class ChangeServiceOrderStatusDto {
  @IsEnum(ServiceOrderStatus)
  status!: ServiceOrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
