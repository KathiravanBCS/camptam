import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAutomationDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @ApiProperty() @IsInt() mailboxId!: number;
  @ApiProperty({ enum: ['manual', 'schedule'] })
  @IsIn(['manual', 'schedule'])
  triggerType!: 'manual' | 'schedule';

  @ApiPropertyOptional({
    description:
      '{ type: "daily" | "weekly", time: "HH:mm", weekday?: 0-6 } in the time zone below.',
  })
  @IsOptional()
  @IsObject()
  schedule?: Record<string, unknown>;

  @ApiPropertyOptional({ default: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  timeZone?: string;

  @ApiProperty({
    description:
      'An existing email template. {{first_name}}, {{last_name}}, {{full_name}}, {{email}} and {{company_name}} are filled in.',
  })
  @IsInt()
  templateId!: number;

  @ApiProperty({
    type: [String],
    description: 'One to 20 addresses. Each gets its own one-to-one email.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(320, { each: true })
  recipients!: string[];

  @ApiPropertyOptional({
    default: true,
    description: 'A person approves each run before anything is sent.',
  })
  @IsOptional()
  @IsBoolean()
  requiresApproval?: boolean;

  @ApiProperty({
    description:
      'You confirm you allow this automation to send from your mailbox.',
  })
  @IsBoolean()
  authorizationConfirmed!: boolean;
}

export class SetAutomationEnabledDto {
  @ApiProperty() @IsBoolean() enabled!: boolean;
}

export class AutomationDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty() name!: string;
  @ApiProperty() mailboxId!: number;
  @ApiProperty() triggerType!: string;
  @ApiPropertyOptional({ nullable: true }) schedule!: unknown;
  @ApiProperty() timeZone!: string;
  @ApiProperty() templateId!: number;
  @ApiProperty({ type: [String] }) recipients!: string[];
  @ApiProperty() enabled!: boolean;
  @ApiProperty() requiresApproval!: boolean;
  @ApiPropertyOptional({ nullable: true }) nextRunAt!: string | null;
}

export class AutomationRunDto {
  @ApiProperty() id!: number;
  @ApiProperty() automationId!: number;
  @ApiProperty() scheduledFor!: string;
  @ApiProperty({ enum: ['awaiting_approval', 'queued', 'rejected', 'failed'] })
  status!: string;
  @ApiProperty() recipientCount!: number;
  @ApiProperty() skippedCount!: number;
  @ApiPropertyOptional({ nullable: true }) error!: string | null;
}
