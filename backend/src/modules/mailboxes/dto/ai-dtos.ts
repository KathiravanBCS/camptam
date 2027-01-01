import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class AiConsentStatusDto {
  @ApiProperty({ description: 'False when the server has no AI key.' })
  availableOnServer!: boolean;
  @ApiProperty({
    description: 'An administrator must switch AI on for the organization.',
  })
  enabledForOrganization!: boolean;
  @ApiProperty({ enum: ['none', 'granted', 'withdrawn'] }) status!: string;
  @ApiProperty() consentVersion!: string;
  @ApiProperty() consentText!: string;
  @ApiProperty({
    description: 'Send back on grant to prove this exact text was shown.',
  })
  consentTextHash!: string;
  @ApiProperty() providerName!: string;
}

export class GrantAiConsentDto {
  @ApiProperty() @IsString() @MaxLength(20) consentVersion!: string;
  @ApiProperty() @IsString() @MaxLength(64) consentTextHash!: string;
}

export class WithdrawAiConsentDto {
  @ApiPropertyOptional({
    description: 'Also delete the stored AI results for this mailbox.',
  })
  @IsOptional()
  @IsBoolean()
  deleteInsights?: boolean;
}

export class SetOrganizationAiDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty({
    description:
      'The administrator confirms they have read the AI provider’s terms on data retention and training.',
  })
  @IsBoolean()
  providerTermsReviewed!: boolean;
}

export class ReplyDraftRequestDto {
  @ApiPropertyOptional({
    description: 'What the reply should say or do, in your words.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instruction?: string;
}

export class TaskDto {
  @ApiProperty() title!: string;
  @ApiPropertyOptional({
    nullable: true,
    description: 'YYYY-MM-DD, only when the email states it.',
  })
  dueDate!: string | null;
}

export class AnalysisDto {
  @ApiProperty() summary!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ enum: ['critical', 'high', 'normal', 'low'] })
  priority!: string;
  @ApiProperty() priorityReason!: string;
  @ApiProperty({ enum: ['positive', 'neutral', 'negative'] })
  sentiment!: string;
  @ApiProperty() needsAttention!: boolean;
  @ApiProperty({ type: [TaskDto] }) tasks!: TaskDto[];
  @ApiProperty({
    description:
      'True when this came from the saved result, not a new AI call.',
  })
  cached!: boolean;
}

export class ReplyDraftDto {
  @ApiProperty({
    description:
      'The draft saved in your Outlook Drafts folder. Nothing was sent.',
  })
  draftId!: string;
  @ApiProperty() replyText!: string;
  @ApiPropertyOptional({ nullable: true }) webLink!: string | null;
}
