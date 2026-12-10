import { IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';

export class CreateServiceDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsInt()
  @Min(0)
  @Max(100000000)
  defaultPriceCents!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  estimatedMinutes?: number;
}
