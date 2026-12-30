import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEmail,
  MaxLength,
} from 'class-validator';
import {
  OrganizationRole,
  organizationRoles,
} from '../../../common/constants/organization-roles';
import { trimString, trimToUndefined } from '../../../common/utils/transforms';

export class OrganizationDto {
  @ApiProperty() id!: number;
  @ApiProperty({ example: 'ORG0001' }) uniqueCode!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true, type: String }) industry!: string | null;
  @ApiProperty({ nullable: true, type: String }) website!: string | null;
  @ApiProperty({ nullable: true, type: String }) country!: string | null;
  @ApiProperty() timezone!: string;
  @ApiProperty() status!: string;
}

export class UpdateOrganizationDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  industry?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(500)
  website?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', maxLength: 64 })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class MemberDto {
  @ApiProperty() id!: number;
  @ApiProperty({ example: 'MEM0001' }) uniqueCode!: string;
  @ApiProperty() userId!: number;
  @ApiProperty() email!: string;
  @ApiProperty() firstName!: string;
  @ApiProperty({ nullable: true, type: String }) lastName!: string | null;
  @ApiProperty({ enum: organizationRoles }) role!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true, type: Date }) joinedAt!: Date | null;
}

export class AddMemberDto {
  @ApiProperty({
    description:
      'Email of an existing account (invitations for new users come later).',
  })
  @Transform(trimString)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: organizationRoles, default: OrganizationRole.Member })
  @IsIn(organizationRoles)
  role: string = OrganizationRole.Member;
}

export class UpdateMemberDto {
  @ApiPropertyOptional({ enum: organizationRoles })
  @IsOptional()
  @IsIn(organizationRoles)
  role?: string;

  @ApiPropertyOptional({ enum: ['active', 'suspended'] })
  @IsOptional()
  @IsIn(['active', 'suspended'])
  status?: string;
}
