import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trimToUndefined } from '../../../common/utils/transforms';

export const mailFolders = ['inbox', 'sentitems', 'drafts'] as const;
export type MailFolder = (typeof mailFolders)[number];

export class ListMessagesQueryDto {
  @ApiPropertyOptional({ enum: mailFolders, default: 'inbox' })
  @IsOptional()
  @IsIn(mailFolders)
  folder?: MailFolder;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 25 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(50)
  top?: number;

  @ApiPropertyOptional({
    description: 'Opaque value from the previous page’s nextCursor.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Search words (Microsoft searches subject, sender and body).',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ description: 'Only unread messages.' })
  @IsOptional()
  @IsBooleanString()
  unread?: string;
}

export class MailAddressDto {
  @ApiPropertyOptional({ nullable: true }) name!: string | null;
  @ApiProperty() email!: string;
}

export class MessageSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() conversationId!: string;
  @ApiProperty() subject!: string;
  @ApiPropertyOptional({ type: MailAddressDto, nullable: true })
  from!: MailAddressDto | null;
  @ApiProperty({ type: [MailAddressDto] }) to!: MailAddressDto[];
  @ApiPropertyOptional({ nullable: true }) receivedAt!: string | null;
  @ApiPropertyOptional({ nullable: true }) sentAt!: string | null;
  @ApiProperty() isRead!: boolean;
  @ApiProperty() isDraft!: boolean;
  @ApiProperty() hasAttachments!: boolean;
  @ApiProperty({ enum: ['low', 'normal', 'high'] }) importance!: string;
  @ApiProperty() preview!: string;
}

export class MessagePageDto {
  @ApiProperty({ type: [MessageSummaryDto] }) items!: MessageSummaryDto[];
  @ApiPropertyOptional({
    nullable: true,
    description: 'Pass as ?cursor= for the next page; null on the last page.',
  })
  nextCursor!: string | null;
}

export class AttachmentInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() contentType!: string;
  @ApiProperty() size!: number;
  @ApiProperty() isInline!: boolean;
}

export class MessageDetailDto extends MessageSummaryDto {
  @ApiProperty({ type: [MailAddressDto] }) cc!: MailAddressDto[];
  @ApiProperty({
    description:
      'The message body, sanitized: safe to show. Remote images are removed.',
  })
  bodyHtml!: string;
  @ApiProperty() remoteImagesBlocked!: number;
  @ApiProperty({ type: [AttachmentInfoDto] }) attachments!: AttachmentInfoDto[];
}
