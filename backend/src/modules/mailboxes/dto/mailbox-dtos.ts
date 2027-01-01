import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsOptional } from 'class-validator';

export class StartConnectResponseDto {
  @ApiProperty({
    description:
      'Send the browser here: it is the official Microsoft sign-in page.',
  })
  authorizationUrl!: string;
}

export class MailboxResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty({ enum: ['microsoft'] }) provider!: string;
  @ApiProperty({ enum: ['work', 'personal'] }) accountKind!: string;
  @ApiProperty() emailAddress!: string;
  @ApiPropertyOptional({ nullable: true }) displayName!: string | null;
  @ApiProperty({ enum: ['connected', 'needs_reauth', 'disconnected', 'error'] })
  status!: string;
  @ApiProperty({ type: [String] }) grantedScopes!: string[];
  @ApiProperty() connectedAt!: string;
  @ApiProperty() syncEnabled!: boolean;
  @ApiPropertyOptional({ nullable: true }) syncStartDate!: string | null;
  @ApiPropertyOptional({ nullable: true }) lastSyncAt!: string | null;
  @ApiProperty({
    description:
      'False when an administrator is looking at a colleague’s mailbox: status only.',
  })
  isOwner!: boolean;
}

export class MailboxConfigResponseDto {
  @ApiProperty({
    description:
      'False until the Microsoft app registration is configured on the server.',
  })
  microsoftEnabled!: boolean;
  @ApiProperty() allowPersonalAccounts!: boolean;
  @ApiProperty({ type: [String] }) scopes!: string[];
}

export class UpdateSyncDto {
  @ApiProperty({
    description:
      'Turns mailbox synchronization on or off. Nothing is read from Microsoft until it is on.',
  })
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({
    description:
      'Only messages received on or after this date are synchronized (default: 30 days ago).',
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;
}
