import { IsByteLength, IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @Length(2, 80)
  tenantSlug!: string;

  @IsEmail()
  @MaxLength(180)
  email!: string;

  @IsString()
  @IsByteLength(1, 72, { message: 'A senha deve ter até 72 bytes.' })
  password!: string;
}
