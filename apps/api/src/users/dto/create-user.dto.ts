import { UserRole } from '@prisma/client';
import {
  IsByteLength,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';

const allowedRoles = [UserRole.ADMIN, UserRole.RECEPTION, UserRole.MECHANIC, UserRole.STOCK_CLERK];

export class CreateUserDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsEmail()
  @MaxLength(180)
  email!: string;

  @IsString()
  @IsByteLength(10, 72, { message: 'A senha deve ter de 10 a 72 bytes.' })
  @Matches(/^(?=.*\p{L})(?=.*\d).+$/u, {
    message: 'A senha precisa ter pelo menos uma letra e um número.',
  })
  password!: string;

  @IsIn(allowedRoles, { message: 'Escolha um perfil de funcionário válido.' })
  role!: UserRole;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(100)
  commissionRate?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000000)
  commissionFixedCents?: number;
}
