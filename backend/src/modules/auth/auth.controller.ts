import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiErrorResponse } from '../../common/decorators/api-error-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { AuthService } from './auth.service';
import { AuthResponseDto, MeResponseDto } from './dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SwitchOrganizationDto } from './dto/switch-organization.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Register a business account',
    description:
      'Creates the user, a new organization they own and a Free subscription, and returns an access token so the user is signed in immediately.',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiErrorResponse(400, 'Invalid input')
  @ApiErrorResponse(409, 'An account with this email address already exists')
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Sign in with email and password',
    description:
      'Returns an access token to send as `Authorization: Bearer <token>`.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrorResponse(401, 'Invalid email or password')
  @ApiErrorResponse(403, 'The account is not active or has no organization')
  login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'The signed-in user, the current organization and all memberships',
  })
  @ApiOkResponse({ type: MeResponseDto })
  @ApiErrorResponse(401, 'Not signed in')
  me(@CurrentUser() user: AuthenticatedUser): Promise<MeResponseDto> {
    return this.authService.me(user.id, user.organizationId);
  }

  @Post('switch-organization')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get a token for another organization you belong to',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrorResponse(403, 'Not a member of that organization')
  switchOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SwitchOrganizationDto,
  ): Promise<AuthResponseDto> {
    return this.authService.switchOrganization(user.id, dto.organizationId);
  }

  @Post('change-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the password',
    description: 'Signs every other session out and returns a fresh token.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrorResponse(401, 'The current password is incorrect')
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<AuthResponseDto> {
    return this.authService.changePassword(user.id, user.organizationId, dto);
  }
}
