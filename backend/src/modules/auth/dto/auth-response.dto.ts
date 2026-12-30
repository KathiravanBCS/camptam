import { ApiProperty } from '@nestjs/swagger';

export class AuthUserDto {
  @ApiProperty({ example: 1 }) id!: number;
  @ApiProperty({ example: 'USER0001' }) uniqueCode!: string;
  @ApiProperty({ example: 'Meena' }) firstName!: string;
  @ApiProperty({ nullable: true, type: String }) lastName!: string | null;
  @ApiProperty({ example: 'owner@meenastores.in' }) email!: string;
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty({ nullable: true, type: String }) profileImage!: string | null;
}

export class AuthOrganizationDto {
  @ApiProperty({ example: 1 }) id!: number;
  @ApiProperty({ example: 'ORG0001' }) uniqueCode!: string;
  @ApiProperty({ example: 'Meena Stores' }) name!: string;
  @ApiProperty({ example: 'meena-stores' }) slug!: string;
  @ApiProperty({
    example: 'owner',
    description: 'The user’s role in this organization.',
  })
  role!: string;
}

export class AuthResponseDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ type: AuthUserDto }) user!: AuthUserDto;
  @ApiProperty({
    type: AuthOrganizationDto,
    description: 'The organization this token acts in.',
  })
  organization!: AuthOrganizationDto;
}

export class MeResponseDto {
  @ApiProperty({ type: AuthUserDto }) user!: AuthUserDto;
  @ApiProperty({ type: AuthOrganizationDto })
  organization!: AuthOrganizationDto;
  @ApiProperty({
    type: [AuthOrganizationDto],
    description: 'Every organization the user belongs to.',
  })
  organizations!: AuthOrganizationDto[];
}
