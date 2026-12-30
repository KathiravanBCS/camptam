import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';
import {
  maxTemplateHtmlLength,
  templateCategories,
  templateStatuses,
  type TemplateCategory,
  type TemplateStatus,
} from '../template-rules';

export class CreateTemplateDto {
  @ApiProperty({ example: 'Diwali offer', maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  templateName!: string;

  @ApiPropertyOptional({ maxLength: 998 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(998)
  subject?: string;

  @ApiPropertyOptional({
    description: 'The email body as HTML, as produced by the rich text editor.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(maxTemplateHtmlLength)
  htmlContent?: string;

  @ApiPropertyOptional({ description: 'Text-only alternative of the body.' })
  @IsOptional()
  @IsString()
  @MaxLength(maxTemplateHtmlLength)
  plainTextContent?: string;

  @ApiPropertyOptional({ enum: templateCategories, default: 'marketing' })
  @IsOptional()
  @IsIn(templateCategories)
  category?: TemplateCategory;

  @ApiPropertyOptional({ enum: templateStatuses, default: 'draft' })
  @IsOptional()
  @IsIn(templateStatuses)
  status?: TemplateStatus;
}
