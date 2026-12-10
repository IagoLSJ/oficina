import { BusinessType } from '@prisma/client';
import {
  IsByteLength,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsString()
  @Length(2, 120)
  businessName!: string;

  @IsOptional()
  @IsEnum(BusinessType)
  businessType?: BusinessType;

  @IsEmail()
  @MaxLength(180)
  email!: string;

  @IsString()
  @IsByteLength(10, 72, { message: 'A senha deve ter de 10 a 72 bytes.' })
  @Matches(/^(?=.*\p{L})(?=.*\d).+$/u, {
    message: 'A senha precisa ter pelo menos uma letra e um número.',
  })
  password!: string;
}
