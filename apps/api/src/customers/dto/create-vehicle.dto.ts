import { FuelType } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateVehicleDto {
  @IsUUID()
  customerId!: string;

  @IsString()
  @Matches(/^(?:[A-Za-z]{3}\d{4}|[A-Za-z]{3}\d[A-Za-z]\d{2})$/, {
    message: 'Informe uma placa válida, nos padrões antigo ou Mercosul.',
  })
  plate!: string;

  @IsOptional()
  @IsString()
  @Length(1, 80)
  make?: string;

  @IsString()
  @Length(1, 100)
  model!: string;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  modelYear?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  chassis?: string;

  @IsOptional()
  @IsEnum(FuelType)
  fuelType?: FuelType;

  @IsOptional()
  @IsInt()
  @Min(0)
  currentKm?: number;
}
