import { IsInt, Max, Min } from 'class-validator';

export class OpenCashDto {
  @IsInt()
  @Min(0)
  @Max(1000000000)
  openingCents!: number;
}
