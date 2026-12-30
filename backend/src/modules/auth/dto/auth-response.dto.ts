import { ApiProperty } from '@nestjs/swagger';

export class AuthUserDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: 'Meena Stores' })
  name!: string;

  @ApiProperty({ example: 'owner@meenastores.in' })
  email!: string;

  @ApiProperty({ example: 'OWNER' })
  role!: string;
}

export class AuthResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}
