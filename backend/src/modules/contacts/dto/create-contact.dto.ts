import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';
import {
  contactStatuses,
  maxTagsPerContact,
  type ContactStatus,
} from '../contact-rules';

export class CreateContactDto {
  @ApiProperty({ example: 'kavya@example.com', maxLength: 254 })
  @Transform(trimString)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ example: 'Kavya', maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Rajan', maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(/^\+[1-9][0-9]{6,14}$/, {
    message:
      'phoneNumber must be an international number such as +919876543210',
  })
  phoneNumber?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  companyName?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(150)
  jobTitle?: string;

  @ApiPropertyOptional({ example: 'India', maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({ enum: contactStatuses, default: 'subscribed' })
  @IsOptional()
  @IsIn(contactStatuses)
  contactStatus?: ContactStatus;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { city: 'Madurai' },
  })
  @IsOptional()
  @IsObject()
  customFields?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    example: ['diwali-2026', 'wholesale'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(maxTagsPerContact)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  tags?: string[];
}
