import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CreateTemplateDto } from './create-template.dto';

export class UpdateTemplateDto extends PartialType(CreateTemplateDto) {
  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Note stored with the new version when the body changes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeDescription?: string;
}
