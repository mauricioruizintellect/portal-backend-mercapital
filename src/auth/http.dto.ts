import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Client } from '../sessions/sessions';

export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export class EmailDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
export class LoginDto extends EmailDto {
  @IsString() @Length(1, 128) password!: string;
  @IsIn(['web', 'android']) client!: Client;
}
export class ChallengeDto {
  @Matches(tokenPattern) challenge!: string;
}
export class VerifyDto extends ChallengeDto {
  @Matches(/^\d{6}$/) code!: string;
}
export class RedeemDto {
  @Matches(tokenPattern) token!: string;
  @IsString() @Length(12, 128) password!: string;
}
export class ChangeDto {
  @IsString() @Length(1, 128) currentPassword!: string;
  @IsString() @Length(12, 128) password!: string;
}
export class RefreshDto {
  @ValidateIf((_o, v) => v !== undefined) @Matches(tokenPattern) refreshToken?: string;
}
