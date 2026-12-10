import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateProductDto {
  @IsString()
  @Length(1, 60)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  barcode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  oemCode?: string;

  @IsString()
  @Length(2, 180)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  unit?: string;

  @IsInt()
  @Min(0)
  @Max(100000000)
  costCents!: number;

  @IsInt()
  @Min(0)
  @Max(100000000)
  salePriceCents!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(100000000)
  initialStock = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  minimumStock = 0;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  shelfLocation?: string;
}
