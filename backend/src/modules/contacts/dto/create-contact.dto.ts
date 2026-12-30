import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';
import {
  contactLanguages,
  contactStatuses,
  maxTagsPerContact,
  type ContactLanguage,
  type ContactStatus,
} from '../contact-rules';

export class CreateContactDto {
  @ApiProperty({ example: 'kavya@example.com', maxLength: 254 })
  @Transform(trimString)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ example: 'Kavya R', maxLength: 150 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(/^\+[1-9][0-9]{6,14}$/, {
    message: 'phone must be an international number such as +919876543210',
  })
  phone?: string;

  @ApiPropertyOptional({ example: 'Madurai', maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ enum: contactLanguages, default: 'ta' })
  @IsOptional()
  @IsIn(contactLanguages)
  language?: ContactLanguage;

  @ApiPropertyOptional({ enum: contactStatuses, default: 'SUBSCRIBED' })
  @IsOptional()
  @IsIn(contactStatuses)
  status?: ContactStatus;

  @ApiPropertyOptional({
    type: [String],
    example: ['diwali-2026', 'wholesale'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(maxTagsPerContact)
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  tags?: string[];
}
