import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CashMovementDto {
  @IsInt()
  @Min(1)
  @Max(1000000000)
  amountCents!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
