import { ApiProperty } from '@nestjs/swagger';

export class TemplateSummaryDto {
  @ApiProperty() id!: number;
  @ApiProperty({ example: 'TEMP0001' }) uniqueCode!: string;
  @ApiProperty() templateName!: string;
  @ApiProperty({ nullable: true, type: String }) subject!: string | null;
  @ApiProperty() category!: string;
  @ApiProperty() status!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ nullable: true, type: Date }) updatedAt!: Date | null;
}

export class TemplateResponseDto extends TemplateSummaryDto {
  @ApiProperty() htmlContent!: string;
  @ApiProperty({ nullable: true, type: String }) plainTextContent!:
    string | null;
  @ApiProperty({ description: 'Number of saved versions of the content.' })
  versionCount!: number;
}

export class TemplateListResponseDto {
  @ApiProperty({ type: [TemplateSummaryDto] }) items!: TemplateSummaryDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
