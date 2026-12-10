import { IsInt, Max, Min } from 'class-validator';

export class CloseCashDto {
  @IsInt()
  @Min(0)
  @Max(1000000000)
  closingCents!: number;
}
