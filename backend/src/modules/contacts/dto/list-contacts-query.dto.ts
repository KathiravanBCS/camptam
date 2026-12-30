import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { SearchPaginationQueryDto } from '../../../common/dto/search-pagination-query.dto';
import {
  contactSortFields,
  contactStatuses,
  type ContactSortField,
  type ContactStatus,
} from '../contact-rules';

export class ListContactsQueryDto extends SearchPaginationQueryDto {
  @ApiPropertyOptional({ enum: contactStatuses })
  @IsOptional()
  @IsIn(contactStatuses)
  contactStatus?: ContactStatus;

  @ApiPropertyOptional({ enum: contactSortFields, default: 'createdDate' })
  @IsOptional()
  @IsIn(contactSortFields)
  sort: ContactSortField = 'createdDate';
}
