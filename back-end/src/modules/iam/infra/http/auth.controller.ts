import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUserId, Public } from './auth.decorators.js';
import { LoginUseCase } from '#modules/iam/application/login.use-case.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: LoginUseCase) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() body: { email?: string; password?: string }) {
    return this.auth.login(body?.email ?? '', body?.password ?? '');
  }

  @Get('me')
  me(@CurrentUserId() userId: string) {
    return this.auth.me(userId);
  }
}
