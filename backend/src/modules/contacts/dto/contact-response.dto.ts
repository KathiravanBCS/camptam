import { ApiProperty } from '@nestjs/swagger';

export class ContactResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty({ example: 'CONT0001' }) uniqueCode!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true, type: String }) firstName!: string | null;
  @ApiProperty({ nullable: true, type: String }) lastName!: string | null;
  @ApiProperty({ nullable: true, type: String }) phoneNumber!: string | null;
  @ApiProperty({ nullable: true, type: String }) companyName!: string | null;
  @ApiProperty({ nullable: true, type: String }) jobTitle!: string | null;
  @ApiProperty({ nullable: true, type: String }) country!: string | null;
  @ApiProperty() contactStatus!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  customFields!: unknown;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ nullable: true, type: Date }) updatedAt!: Date | null;
}

export class ContactListResponseDto {
  @ApiProperty({ type: [ContactResponseDto] }) items!: ContactResponseDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}
