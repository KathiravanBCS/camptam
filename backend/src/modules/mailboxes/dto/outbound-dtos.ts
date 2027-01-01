import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SendMailDto {
  @ApiProperty({
    type: [String],
    description: 'One to 50 recipients (To and Cc together).',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  to!: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  cc?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(998)
  subject!: string;

  @ApiProperty({
    description: 'HTML; it is cleaned on the server before sending.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200_000)
  bodyHtml!: string;

  @ApiPropertyOptional({
    description:
      'Repeating a request with the same key never sends twice. Generated when left out.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey?: string;

  @ApiPropertyOptional({
    description: 'Microsoft id of the message being answered (a reply).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  replyToMessageId?: string;

  @ApiPropertyOptional({
    description: 'Send later. A cancel works until sending starts.',
  })
  @IsOptional()
  @IsDateString()
  scheduledFor?: string;
}

export const outboundStates = [
  'queued',
  'submitting',
  'accepted',
  'unknown',
  'failed',
  'cancelled',
] as const;

export class OutboundMessageDto {
  @ApiProperty() id!: number;
  @ApiProperty({ enum: ['new', 'reply', 'automation'] }) kind!: string;
  @ApiProperty({
    enum: outboundStates,
    description:
      '`accepted` means Microsoft took it for sending from the mailbox, not that the recipient got it. `unknown` means we could not tell and are checking; do not resend.',
  })
  state!: string;
  @ApiProperty({ type: [String] }) to!: string[];
  @ApiProperty() subject!: string;
  @ApiProperty() scheduledFor!: string;
  @ApiPropertyOptional({ nullable: true }) submittedAt!: string | null;
  @ApiPropertyOptional({ nullable: true }) errorCode!: string | null;
  @ApiProperty() createdAt!: string;
}
