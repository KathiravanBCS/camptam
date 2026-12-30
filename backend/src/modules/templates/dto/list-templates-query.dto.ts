import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { SearchPaginationQueryDto } from '../../../common/dto/search-pagination-query.dto';
import {
  templateCategories,
  templateSortFields,
  templateStatuses,
  type TemplateCategory,
  type TemplateSortField,
  type TemplateStatus,
} from '../template-rules';

export class ListTemplatesQueryDto extends SearchPaginationQueryDto {
  @ApiPropertyOptional({ enum: templateStatuses })
  @IsOptional()
  @IsIn(templateStatuses)
  status?: TemplateStatus;

  @ApiPropertyOptional({ enum: templateCategories })
  @IsOptional()
  @IsIn(templateCategories)
  category?: TemplateCategory;

  @ApiPropertyOptional({ enum: templateSortFields, default: 'createdDate' })
  @IsOptional()
  @IsIn(templateSortFields)
  sort: TemplateSortField = 'createdDate';
}
