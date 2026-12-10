import { ServiceOrderItemType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class CreateServiceOrderItemDto {
  @IsEnum(ServiceOrderItemType)
  type!: ServiceOrderItemType;

  @ValidateIf((item: CreateServiceOrderItemDto) => item.type === ServiceOrderItemType.SERVICE)
  @IsUUID()
  serviceId?: string;

  @ValidateIf((item: CreateServiceOrderItemDto) => item.type === ServiceOrderItemType.PRODUCT)
  @IsUUID()
  productId?: string;

  @ValidateIf((item: CreateServiceOrderItemDto) => item.type === ServiceOrderItemType.OTHER)
  @IsString()
  @Length(2, 180)
  description?: string;

  @ValidateIf((item: CreateServiceOrderItemDto) => item.type === ServiceOrderItemType.OTHER)
  @IsInt()
  @Min(0)
  @Max(100000000)
  unitPriceCents?: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(100000)
  quantity = 1;

  @IsOptional()
  @IsInt()
  @Min(0)
  discountCents = 0;

  @IsOptional()
  @IsUUID()
  mechanicId?: string;
}

export class CreateServiceOrderDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  vehicleId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  entryKm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  customerReport?: string;

  @IsOptional()
  @IsDateString()
  estimatedDeliveryAt?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateServiceOrderItemDto)
  items!: CreateServiceOrderItemDto[];
}
