import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class RespondQuoteDto {
  @IsBoolean()
  approved!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
