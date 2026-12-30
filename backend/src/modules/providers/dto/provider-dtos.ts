import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';

export class CreateConnectionDto {
  @ApiPropertyOptional({ enum: ['brevo'], default: 'brevo' })
  @IsOptional()
  @IsIn(['brevo'])
  providerCode = 'brevo' as const;

  @ApiProperty({ example: 'Brevo (main account)', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  connectionName!: string;

  @ApiProperty({
    description:
      'The provider API key. It is checked with the provider, stored encrypted and never shown again.',
  })
  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  apiKey!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateConnectionDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  connectionName?: string;

  @ApiPropertyOptional({
    description: 'A new API key replaces the stored one after it is checked.',
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  apiKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class ConnectionResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty() connectionName!: string;
  @ApiProperty({ example: 'brevo' }) providerCode!: string;
  @ApiProperty({ enum: ['pending', 'verified', 'failed', 'disabled'] })
  connectionStatus!: string;
  @ApiProperty() isDefault!: boolean;
  @ApiProperty({ nullable: true, type: String }) accountName!: string | null;
  @ApiProperty() webhookRegistered!: boolean;
  @ApiProperty({
    description: 'The URL the provider must call with delivery events.',
  })
  webhookUrl!: string;
  @ApiProperty({ nullable: true, type: Date }) verifiedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class WebhookSecretResponseDto {
  @ApiProperty() webhookUrl!: string;
  @ApiProperty({ example: 'x-camptam-webhook-secret' }) headerName!: string;
  @ApiProperty({
    description:
      'Shown only now. Send it in the header (or as a Bearer token).',
  })
  secret!: string;
}

export class CreateSenderDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  connectionId!: number;

  @ApiProperty({ example: 'Kavya from Shop', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  senderName!: string;

  @ApiProperty({ example: 'hello@shop.in' })
  @Transform(trimString)
  @IsEmail()
  @MaxLength(254)
  senderEmail!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail()
  @MaxLength(254)
  replyToEmail?: string;
}

export class ValidateSenderDto {
  @ApiProperty({
    example: '123456',
    description: 'The code the provider emailed to the sender address.',
  })
  @Transform(trimString)
  @Matches(/^\d{4,8}$/, {
    message: 'otp must be the numeric code from the email',
  })
  otp!: string;
}

export class SenderResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty() connectionId!: number;
  @ApiProperty() senderName!: string;
  @ApiProperty() senderEmail!: string;
  @ApiProperty({ nullable: true, type: String }) replyToEmail!: string | null;
  @ApiProperty({ nullable: true, type: String }) domain!: string | null;
  @ApiProperty({ enum: ['unverified', 'pending', 'verified', 'failed'] })
  verificationStatus!: string;
  @ApiProperty() isDefault!: boolean;
}
