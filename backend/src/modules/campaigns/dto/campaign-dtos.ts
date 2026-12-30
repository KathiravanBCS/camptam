import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SearchPaginationQueryDto } from '../../../common/dto/search-pagination-query.dto';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';
import {
  campaignSortFields,
  campaignStatuses,
  recipientStatuses,
  type CampaignSortField,
  type CampaignStatus,
} from '../campaign-rules';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreateCampaignDto {
  @ApiProperty({ example: 'Diwali offer', maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  campaignName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  emailTemplateId?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  providerConnectionId?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  senderIdentityId?: number;

  @ApiPropertyOptional({
    maxLength: 998,
    description:
      'Placeholders such as {{first_name}} are filled per recipient.',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(998)
  subject?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  previewText?: string;
}

export class UpdateCampaignDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  campaignName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  emailTemplateId?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  providerConnectionId?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  senderIdentityId?: number;

  @ApiPropertyOptional({ maxLength: 998 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(998)
  subject?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  previewText?: string;
}

export class SendCampaignDto {
  @ApiPropertyOptional({
    description: 'Send to the members of this contact list.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  listId?: number;

  @ApiPropertyOptional({ description: 'Or send to every subscribed contact.' })
  @IsOptional()
  @IsBoolean()
  allSubscribed?: boolean;

  @ApiPropertyOptional({
    description: 'Leave out to send now. At least a minute ahead.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  scheduledAt?: Date;
}

export class ListCampaignsQueryDto extends SearchPaginationQueryDto {
  @ApiPropertyOptional({ enum: campaignStatuses })
  @IsOptional()
  @IsIn(campaignStatuses)
  status?: CampaignStatus;

  @ApiPropertyOptional({ enum: campaignSortFields, default: 'createdDate' })
  @IsOptional()
  @IsIn(campaignSortFields)
  sort: CampaignSortField = 'createdDate';
}

export class ListRecipientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: recipientStatuses })
  @IsOptional()
  @IsIn(recipientStatuses)
  status?: (typeof recipientStatuses)[number];
}

export class CampaignStatsDto {
  @ApiProperty() recipients!: number;
  @ApiProperty() sent!: number;
  @ApiProperty() delivered!: number;
  @ApiProperty() opened!: number;
  @ApiProperty() clicked!: number;
  @ApiProperty() bounced!: number;
  @ApiProperty() complained!: number;
  @ApiProperty() unsubscribed!: number;
  @ApiProperty() failed!: number;
  @ApiProperty({ description: 'Left out because the address was suppressed.' })
  suppressed!: number;
}

export class CampaignResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty() campaignName!: string;
  @ApiProperty({ enum: campaignStatuses }) campaignStatus!: string;
  @ApiProperty({ nullable: true, type: Number }) emailTemplateId!:
    number | null;
  @ApiProperty({ nullable: true, type: Number }) providerConnectionId!:
    number | null;
  @ApiProperty({ nullable: true, type: Number }) senderIdentityId!:
    number | null;
  @ApiProperty({ nullable: true, type: String }) subject!: string | null;
  @ApiProperty({ nullable: true, type: String }) previewText!: string | null;
  @ApiProperty({ nullable: true, type: Date }) scheduledAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) startedAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) completedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: CampaignStatsDto }) stats!: CampaignStatsDto;
}

export class CampaignListResponseDto {
  @ApiProperty({ type: [CampaignResponseDto] }) items!: CampaignResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class RecipientResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() contactId!: number;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: recipientStatuses }) status!: string;
  @ApiProperty({ nullable: true, type: Date }) sentAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) deliveredAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) openedAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) clickedAt!: Date | null;
  @ApiProperty({ nullable: true, type: Date }) bouncedAt!: Date | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Why the provider did not take this email (failed recipients).',
  })
  failureReason!: string | null;
}

export class RecipientListResponseDto {
  @ApiProperty({ type: [RecipientResponseDto] }) items!: RecipientResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class SendResultDto {
  @ApiProperty({ type: CampaignResponseDto }) campaign!: CampaignResponseDto;
  @ApiProperty() eligible!: number;
  @ApiProperty() suppressed!: number;
  @ApiProperty({
    description:
      'Contacts that are not subscribed (unsubscribed, bounced, pending...).',
  })
  notSubscribed!: number;
}
