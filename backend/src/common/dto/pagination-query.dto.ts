import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const sortOrders = ['asc', 'desc'] as const;

export type SortOrder = (typeof sortOrders)[number];

export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  @ApiPropertyOptional({ enum: sortOrders, default: 'desc' })
  @IsOptional()
  @IsIn(sortOrders)
  order: SortOrder = 'desc';
}

export function toSkipTake({
  page,
  pageSize,
}: Pick<PaginationQueryDto, 'page' | 'pageSize'>) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
